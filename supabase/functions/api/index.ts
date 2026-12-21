/**
 * Tradebook market-data API, running as a Supabase Edge Function (Deno).
 * Every route needs a logged-in user (Supabase access token as "Authorization: Bearer …").
 *
 *   GET  /api/providers
 *   GET  /api/candles?provider=databento&symbol=ES&start=2026-11-02&end=2026-11-06[&confirm=1]
 *   POST /api/candles/import   { symbol, bars: [{ time, open, high, low, close, volume }] }
 *
 * Candles are cached per UTC day in the private Storage bucket "candles":
 *   <provider>/<SYMBOL>/<YYYY-MM-DD>.json      shared (e.g. databento)
 *   csv/<user id>/<SYMBOL>/<YYYY-MM-DD>.json   private uploads
 *
 * Secrets (supabase secrets set …): OWNER_USER_IDS (comma-separated auth user ids), DATABENTO_API_KEY,
 * DATABENTO_MAX_COST, DATABENTO_MONTHLY_BUDGET (USD, default 20).
 *
 * Server access uses the project's new secret API key (SUPABASE_SECRET_KEYS, provided by Supabase).
 * The legacy service_role JWT is not used, so the legacy keys and the old JWT secret can stay revoked.
 *
 * Security: users with a verified authenticator must present a two-factor session (aal2) for every
 * route; paid data additionally requires two-factor login and stays under the monthly budget.
 * Demo data is generated in the browser and never reaches this function.
 */
import { createClient, type User } from 'npm:@supabase/supabase-js@2';

type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number; contract?: string };

const BUCKET = 'candles';
const MAX_DAYS = 62;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The project's secret API key (sb_secret_…). Never the legacy service_role JWT. */
function secretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
    if (typeof key === 'string' && key.startsWith('sb_secret_')) return key;
  } catch { /* fall through */ }
  throw new Error('SUPABASE_SECRET_KEYS has no default secret key');
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ---- helpers ------------------------------------------------------------------
/** Browsers may only call the API from these sites (the token is still what grants access). */
const ALLOWED_ORIGINS = [
  /^https:\/\/tradebook\.novus-opus\.ch$/,
  /^https:\/\/([a-z0-9-]+\.)?tradebook-beg\.pages\.dev$/,
  /^http:\/\/localhost:5173$/,
];
const corsFor = (origin: string | null) => ({
  ...(origin && ALLOWED_ORIGINS.some((re) => re.test(origin)) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9._-]{0,19}$/; // ES, MNQ, 6E, BTC-USD, BRK.B …
const MAX_IMPORT_BARS = 50_000; // per request (the browser sends big files in chunks)
const MAX_IMPORT_DAYS = 400; // per request
const MAX_BODY_BYTES = 8_000_000;

class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

const json = (status: number, body: unknown, cors: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

function parseSymbol(raw: unknown) {
  const symbol = String(raw || '').trim().toUpperCase();
  if (!SYMBOL_RE.test(symbol) || symbol.includes('..')) {
    throw new HttpError(400, 'Invalid symbol (letters, digits, . _ - only, max 20 characters)');
  }
  return symbol;
}

const nextDay = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

function daysBetween(start: string, end: string) {
  const out: string[] = [];
  for (let d = start; d <= end; d = nextDay(d)) out.push(d);
  return out;
}

const dayOf = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);

function contiguousRuns(days: string[]) {
  const runs: string[][] = [];
  for (const day of days) {
    const run = runs[runs.length - 1];
    if (run && nextDay(run[run.length - 1]) === day) run.push(day);
    else runs.push([day]);
  }
  return runs;
}

function groupByDay(bars: Bar[]) {
  const out = new Map<string, Bar[]>();
  for (const b of bars) {
    const d = dayOf(b.time);
    if (!out.has(d)) out.set(d, []);
    out.get(d)!.push(b);
  }
  return out;
}

/** A day is only cached once it is fully in the past, so partial days get re-fetched. */
const isComplete = (day: string) => Date.parse(`${nextDay(day)}T00:00:00Z`) <= Date.now() - 24 * 3600e3;

const pathFor = (cacheId: string, symbol: string, day: string) => `${cacheId}/${symbol}/${day}.json`; // symbol and day are validated

async function readDay(cacheId: string, symbol: string, day: string): Promise<Bar[] | null> {
  const { data, error } = await admin.storage.from(BUCKET).download(pathFor(cacheId, symbol, day));
  if (error || !data) return null;
  return JSON.parse(await data.text());
}

async function writeDay(cacheId: string, symbol: string, day: string, bars: Bar[]) {
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(pathFor(cacheId, symbol, day), JSON.stringify(bars), { upsert: true, contentType: 'application/json' });
  if (error) console.error('cache write failed', day, error.message);
}

// ---- auth ---------------------------------------------------------------------
type Caller = User & { aal: string };

/** Verifies the token with Supabase Auth, then reads the assurance level from the (now trusted) token. */
async function getUser(req: Request): Promise<Caller> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || token.length > 4096) throw new HttpError(401, 'Please log in.');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Your login has expired. Please log in again.');
  let aal = 'aal1';
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    aal = payload.aal || 'aal1';
  } catch { /* keep aal1 */ }
  const user = { ...data.user, aal };
  if (hasMfa(user) && aal !== 'aal2') throw new HttpError(401, 'Two-factor login required.');
  return user;
}

const hasMfa = (u: User) => (u.factors || []).some((f) => f.status === 'verified');

/**
 * Owners are identified by their auth user id, which never changes, rather than by e-mail address,
 * which can be changed or re-registered. Their address must also be confirmed.
 */
function isOwner(user: User) {
  const owners = (Deno.env.get('OWNER_USER_IDS') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return owners.includes(user.id.toLowerCase()) && Boolean(user.email_confirmed_at);
}

// ---- providers ----------------------------------------------------------------
type Range = { symbol: string; start: string; end: string };
type Provider = {
  id: string;
  name: string;
  assetClasses: string[];
  needsKey: boolean;
  ownerOnly?: boolean;
  configured: () => boolean;
  maxCost?: () => number;
  estimateCost?: (r: Range) => Promise<number>;
  fetchRange?: (r: Range) => Promise<Bar[]>;
};

/** Databento — CME Globex futures (GLBX.MDP3), continuous highest-volume contract, 1-minute bars. */
const databento: Provider = (() => {
  const BASE = 'https://hist.databento.com/v0';
  const key = () => {
    const k = Deno.env.get('DATABENTO_API_KEY');
    if (!k) throw new HttpError(400, 'Databento is not configured yet (DATABENTO_API_KEY secret missing).');
    return k;
  };
  async function call(endpoint: string, params: Record<string, string>, method: 'GET' | 'POST' = 'GET') {
    const headers = { Authorization: `Basic ${btoa(`${key()}:`)}` };
    const body = new URLSearchParams(params);
    const res = method === 'GET'
      ? await fetch(`${BASE}/${endpoint}?${body}`, { headers })
      : await fetch(`${BASE}/${endpoint}`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
    const text = await res.text();
    if (!res.ok) {
      let msg: unknown = text;
      try {
        const j = JSON.parse(text);
        msg = j.detail?.message ?? j.detail ?? j.message ?? text;
      } catch { /* not JSON */ }
      throw new HttpError(res.status === 401 || res.status === 403 ? 401 : 502, `Databento: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    }
    return text;
  }
  const clipEnd = (end: string) => {
    const now = new Date();
    now.setUTCSeconds(0, 0);
    return new Date(end) > now ? now.toISOString() : end;
  };
  const query = (r: Range) => ({
    dataset: 'GLBX.MDP3', symbols: `${r.symbol}.v.0`, stype_in: 'continuous', schema: 'ohlcv-1m', start: r.start, end: clipEnd(r.end),
  });
  const toSeconds = (ns: string | number) => (typeof ns === 'string' ? Number(BigInt(ns) / 1000000000n) : Math.floor(ns / 1e9));
  return {
    id: 'databento',
    name: 'Databento — CME futures',
    assetClasses: ['future'],
    needsKey: true,
    ownerOnly: true, // CME data may not be shown to other users without a distribution licence
    configured: () => Boolean(Deno.env.get('DATABENTO_API_KEY')),
    maxCost: () => Number(Deno.env.get('DATABENTO_MAX_COST') || 1),
    estimateCost: async (r) => Number(await call('metadata.get_cost', query(r))),
    fetchRange: async (r) => {
      const text = await call('timeseries.get_range', { ...query(r), encoding: 'json', pretty_px: 'true', map_symbols: 'true' }, 'POST');
      return text.split('\n').filter(Boolean).map((line) => {
        const x = JSON.parse(line);
        return {
          time: toSeconds(x.hd.ts_event), open: Number(x.open), high: Number(x.high), low: Number(x.low),
          close: Number(x.close), volume: Number(x.volume), contract: x.symbol,
        };
      });
    },
  };
})();

/** Bars the user uploaded themselves; nothing is fetched. */
const csv: Provider = {
  id: 'csv', name: 'My uploaded CSV data', assetClasses: ['future', 'stock', 'forex', 'crypto'], needsKey: false, configured: () => true,
};

const PROVIDERS = [databento, csv];

function getProvider(id: string) {
  const p = PROVIDERS.find((x) => x.id === id);
  if (!p) throw new HttpError(400, `Unknown data provider "${id}"`);
  return p;
}

// ---- spending ledger ------------------------------------------------------------
const month = () => new Date().toISOString().slice(0, 7);

async function monthSpend(provider: string) {
  const { data, error } = await admin.from('api_spend').select('usd').eq('provider', provider).eq('month', month()).maybeSingle();
  if (error) throw new Error(`spend lookup failed: ${error.message}`);
  return Number(data?.usd || 0);
}

/**
 * Checks the budget and books the cost in one locked database step (reserve_api_spend), so requests
 * running at the same time can't together go over the budget. Booked before downloading, so a failed
 * download can't be used to get data without it counting.
 */
async function reserveSpend(provider: string, usd: number, budget: number) {
  const { data, error } = await admin.rpc('reserve_api_spend', { p_provider: provider, p_month: month(), p_usd: usd, p_budget: budget });
  if (error) throw new Error(`spend booking failed: ${error.message}`);
  return data === true;
}

// ---- routes -------------------------------------------------------------------
const inFlight = new Map<string, Promise<unknown>>();

async function getCandles(q: URLSearchParams, user: Caller) {
  const provider = getProvider(q.get('provider') || '');
  if (provider.ownerOnly && !isOwner(user)) throw new HttpError(403, `${provider.name} is not available for your account.`);
  if (provider.estimateCost && (user as Caller).aal !== 'aal2') {
    throw new HttpError(403, 'Paid data needs two-factor login. Turn it on under Settings.');
  }
  const cacheId = provider.id === 'csv' ? `csv/${user.id}` : provider.id;
  const symbol = parseSymbol(q.get('symbol'));
  const start = q.get('start') || '';
  const end = q.get('end') || start;
  if (!DAY_RE.test(start) || !DAY_RE.test(end)) throw new HttpError(400, 'start and end must be YYYY-MM-DD');
  const days = daysBetween(start, end);
  if (!days.length) throw new HttpError(400, 'end is before start');
  if (days.length > MAX_DAYS) throw new HttpError(400, `At most ${MAX_DAYS} days per request`);

  const cached = await Promise.all(days.map((d) => readDay(cacheId, symbol, d)));
  const byDay = new Map<string, Bar[]>();
  const missing: string[] = [];
  days.forEach((d, i) => (cached[i] ? byDay.set(d, cached[i]!) : missing.push(d)));

  let cost = 0;
  if (missing.length && provider.fetchRange) {
    if (!provider.configured()) throw new HttpError(400, `${provider.name} is not configured yet.`);
    const runs = contiguousRuns(missing).map((run) => ({ symbol, start: run[0], end: nextDay(run[run.length - 1]), days: run }));
    if (provider.estimateCost) {
      for (const r of runs) cost += await provider.estimateCost(r);
      if (!Number.isFinite(cost) || cost < 0) throw new HttpError(502, 'Could not get a price for this range.');
      if (cost > provider.maxCost!() && q.get('confirm') !== '1') {
        throw new HttpError(402, `Downloading this range costs about $${cost.toFixed(2)}, above your limit of $${provider.maxCost!().toFixed(2)}.`, {
          cost, needsConfirm: true,
        });
      }
      const budget = Number(Deno.env.get('DATABENTO_MONTHLY_BUDGET') || 20);
      if (cost > 0 && !(await reserveSpend(provider.id, cost, budget))) {
        const spent = await monthSpend(provider.id);
        throw new HttpError(402, `Monthly data budget reached: $${spent.toFixed(2)} of $${budget.toFixed(2)} used, this download would cost about $${cost.toFixed(2)}.`);
      }
    }
    for (const r of runs) {
      const grouped = groupByDay(await provider.fetchRange(r));
      await Promise.all(r.days.map(async (day) => {
        const bars = grouped.get(day) || [];
        byDay.set(day, bars);
        if (isComplete(day)) await writeDay(cacheId, symbol, day, bars);
      }));
    }
  }

  const bars = days.flatMap((d) => byDay.get(d) || []).sort((a, b) => a.time - b.time);
  return { provider: provider.id, symbol, start, end, bars, fetchedDays: missing.length, cachedDays: days.length - missing.length, cost };
}

/** Identical requests already in flight share one result, so nothing is downloaded (or paid for) twice. */
function getCandlesOnce(q: URLSearchParams, user: Caller) {
  const key = [user.id, ...['provider', 'symbol', 'start', 'end', 'confirm'].map((k) => String(q.get(k) || '').toUpperCase())].join('|');
  if (!inFlight.has(key)) inFlight.set(key, getCandles(q, user).finally(() => inFlight.delete(key)));
  return inFlight.get(key)!;
}

async function importCandles(req: Request, user: User) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY_BYTES) throw new HttpError(413, 'Upload too large; send it in smaller parts.');
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'Upload too large; send it in smaller parts.');
  let body: { symbol?: string; bars?: Bar[] };
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
  const symbol = parseSymbol(body.symbol);
  if (!Array.isArray(body.bars) || !body.bars.length) throw new HttpError(400, 'bars must be a non-empty array');
  if (body.bars.length > MAX_IMPORT_BARS) throw new HttpError(413, `At most ${MAX_IMPORT_BARS} bars per request.`);
  const clean = body.bars
    .map((b) => ({
      time: Math.floor(Number(b.time)), open: Number(b.open), high: Number(b.high), low: Number(b.low),
      close: Number(b.close), volume: Number(b.volume) || 0,
    }))
    // plausible timestamps only: 1970 … 2100
    .filter((b) => b.time > 0 && b.time < 4102444800 && [b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite));

  const cacheId = `csv/${user.id}`;
  const groups = [...groupByDay(clean)];
  if (groups.length > MAX_IMPORT_DAYS) throw new HttpError(413, `At most ${MAX_IMPORT_DAYS} days per request.`);
  await Promise.all(groups.map(async ([day, list]) => {
    const existing = (await readDay(cacheId, symbol, day)) || [];
    const merged = new Map(existing.map((b) => [b.time, b]));
    list.forEach((b) => merged.set(b.time, b));
    await writeDay(cacheId, symbol, day, [...merged.values()].sort((a, b) => a.time - b.time));
  }));
  const times = clean.map((b) => b.time);
  return {
    symbol, imported: clean.length, skipped: body.bars.length - clean.length, days: groups.length,
    first: clean.length ? dayOf(Math.min(...times)) : null,
    last: clean.length ? dayOf(Math.max(...times)) : null,
  };
}

Deno.serve(async (req) => {
  const cors = corsFor(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const route = url.pathname.replace(/^.*\/api/, '') || '/';
  try {
    if (route === '/health') return json(200, { ok: true }, cors);
    const user = await getUser(req);
    if (req.method === 'GET' && route === '/providers') {
      const owner = isOwner(user);
      return json(200, PROVIDERS.filter((p) => owner || !p.ownerOnly).map((p) => ({
        id: p.id, name: p.name, assetClasses: p.assetClasses, needsKey: p.needsKey, configured: p.configured(),
      })), cors);
    }
    if (req.method === 'GET' && route === '/candles') return json(200, await getCandlesOnce(url.searchParams, user), cors);
    if (req.method === 'POST' && route === '/candles/import') return json(200, await importCandles(req, user), cors);
    return json(404, { error: 'Not found' }, cors);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message, ...e.extra }, cors);
    console.error(e);
    return json(500, { error: 'Server error' }, cors); // details stay in the function logs
  }
});
