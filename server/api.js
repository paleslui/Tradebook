/**
 * Tradebook local API. Mounted inside the Vite dev/preview server (see vite.config.js)
 * and by server/index.js for a standalone production server.
 *
 * Every endpoint except /api/config needs a logged-in user (Supabase access token in the Authorization header).
 *
 *   GET  /api/config             public: Supabase URL + publishable key for the browser
 *   GET  /api/providers
 *   GET  /api/candles?provider=databento&symbol=ES&start=2026-11-02&end=2026-11-06[&confirm=1]
 *   POST /api/candles/import   { symbol, bars: [{time,open,high,low,close,volume}] }
 */
import { getUser, isOwner, supabaseConfig } from './auth.js';
import { contiguousRuns, dayOf, daysBetween, nextDay, readDay, writeDay } from './cache.js';
import { httpError } from './errors.js';
import { getProvider, listProviders } from './providers/index.js';

const MAX_DAYS = 62;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 50e6) throw httpError(413, 'Upload too large (max ~50 MB)');
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw httpError(400, 'Body must be JSON');
  }
}

function groupByDay(bars) {
  const out = new Map();
  for (const b of bars) {
    const d = dayOf(b.time);
    if (!out.has(d)) out.set(d, []);
    out.get(d).push(b);
  }
  return out;
}

/** A day is only cached once it is fully in the past, so partial days get re-fetched. */
const isComplete = (day) => Date.parse(`${nextDay(day)}T00:00:00Z`) <= Date.now() - 24 * 3600e3;

/** Identical requests already in flight share one result, so nothing is downloaded (or paid for) twice. */
const inFlight = new Map();
function getCandlesOnce(q, user) {
  const key = [user.id, ...['provider', 'symbol', 'start', 'end', 'confirm'].map((k) => String(q.get(k) || '').toUpperCase())].join('|');
  if (!inFlight.has(key)) inFlight.set(key, getCandles(q, user).finally(() => inFlight.delete(key)));
  return inFlight.get(key);
}

/** Uploaded CSV candles are private to each user; everything else is shared. */
const cacheIdFor = (provider, user) => (provider.id === 'csv' ? `csv/${user.id}` : provider.id);

async function getCandles(q, user) {
  const provider = getProvider(q.get('provider') || 'demo');
  if (provider.ownerOnly && !isOwner(user)) throw httpError(403, `${provider.name} is not available for your account.`);
  const cacheId = cacheIdFor(provider, user);
  const symbol = String(q.get('symbol') || '').trim().toUpperCase();
  const start = q.get('start');
  const end = q.get('end') || start;
  if (!symbol) throw httpError(400, 'symbol is required');
  if (!DAY_RE.test(start || '') || !DAY_RE.test(end)) throw httpError(400, 'start and end must be YYYY-MM-DD');
  const days = daysBetween(start, end);
  if (!days.length) throw httpError(400, 'end is before start');
  if (days.length > MAX_DAYS) throw httpError(400, `At most ${MAX_DAYS} days per request`);

  const useCache = provider.cache !== false;
  const byDay = new Map();
  const missing = [];
  for (const day of days) {
    const cached = useCache ? await readDay(cacheId, symbol, day) : null;
    if (cached) byDay.set(day, cached);
    else missing.push(day);
  }

  let fetchedDays = 0;
  let cost = 0;
  if (missing.length && provider.fetchRange) {
    if (!provider.configured()) {
      throw httpError(400, `${provider.name} is not configured. Add its API key to .env and restart \`npm run dev\`.`);
    }
    const runs = contiguousRuns(missing).map((run) => ({ symbol, start: run[0], end: nextDay(run[run.length - 1]), days: run }));

    if (provider.estimateCost) {
      for (const r of runs) cost += await provider.estimateCost(r);
      if (cost > provider.maxCost() && q.get('confirm') !== '1') {
        throw httpError(402, `Downloading this range costs about $${cost.toFixed(2)}, above your limit of $${provider.maxCost().toFixed(2)}.`, {
          cost,
          needsConfirm: true,
        });
      }
    }

    for (const r of runs) {
      const grouped = groupByDay(await provider.fetchRange(r));
      for (const day of r.days) {
        const bars = grouped.get(day) || [];
        byDay.set(day, bars);
        if (useCache && isComplete(day)) await writeDay(cacheId, symbol, day, bars);
      }
      fetchedDays += r.days.length;
    }
  }

  const bars = days.flatMap((d) => byDay.get(d) || []).sort((a, b) => a.time - b.time);
  return { provider: provider.id, symbol, start, end, bars, fetchedDays, cachedDays: days.length - missing.length, cost };
}

async function importCandles(req, user) {
  const cacheId = `csv/${user.id}`;
  const { symbol: rawSymbol, bars } = await readJson(req);
  const symbol = String(rawSymbol || '').trim().toUpperCase();
  if (!symbol) throw httpError(400, 'symbol is required');
  if (!Array.isArray(bars) || !bars.length) throw httpError(400, 'bars must be a non-empty array');
  const clean = bars
    .map((b) => ({
      time: Math.floor(Number(b.time)),
      open: Number(b.open),
      high: Number(b.high),
      low: Number(b.low),
      close: Number(b.close),
      volume: Number(b.volume) || 0,
    }))
    .filter((b) => b.time > 0 && [b.open, b.high, b.low, b.close].every(Number.isFinite));

  let days = 0;
  for (const [day, list] of groupByDay(clean)) {
    const existing = (await readDay(cacheId, symbol, day)) || [];
    const merged = new Map(existing.map((b) => [b.time, b]));
    list.forEach((b) => merged.set(b.time, b));
    await writeDay(cacheId, symbol, day, [...merged.values()].sort((a, b) => a.time - b.time));
    days++;
  }
  const times = clean.map((b) => b.time);
  return {
    symbol,
    imported: clean.length,
    skipped: bars.length - clean.length,
    days,
    first: clean.length ? dayOf(Math.min(...times)) : null,
    last: clean.length ? dayOf(Math.max(...times)) : null,
  };
}

export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/config') {
      const { url: supabaseUrl, key: supabaseKey } = supabaseConfig();
      return send(res, 200, { supabaseUrl, supabaseKey });
    }
    if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { ok: true });

    const user = await getUser(req);
    if (req.method === 'GET' && url.pathname === '/api/providers') return send(res, 200, listProviders(isOwner(user)));
    if (req.method === 'GET' && url.pathname === '/api/candles') return send(res, 200, await getCandlesOnce(url.searchParams, user));
    if (req.method === 'POST' && url.pathname === '/api/candles/import') return send(res, 200, await importCandles(req, user));
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    if (!e.status) console.error('[api]', e);
    return send(res, e.status || 500, { error: e.message, ...(e.extra || {}) });
  }
}

/** Connect-style middleware for Vite. */
export const apiMiddleware = (req, res, next) => (req.url.startsWith('/api/') ? handleApi(req, res) : next());
