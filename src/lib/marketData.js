/**
 * Browser client for market data. Demo data is generated locally; everything else comes from the
 * Supabase Edge Function "api" (supabase/functions/api), which needs the user's login token.
 */
import { API_URL, SUPABASE_PUBLISHABLE_KEY } from '../config.js';
import { DEMO_PROVIDER, demoCandles } from './demoData.js';
import { authHeader } from './supabase.js';

async function request(path, opts = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...opts,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, ...(opts.headers || {}), ...(await authHeader()) },
    });
  } catch {
    throw new Error('Could not reach the market-data service.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || `Request failed (${res.status})`);
    Object.assign(err, body, { status: res.status });
    throw err;
  }
  return body;
}

/** Demo data is always available; server providers are added when the service answers. */
export async function fetchProviders() {
  try {
    return [...(await request('/providers')), DEMO_PROVIDER];
  } catch (e) {
    console.warn('Market-data service unavailable:', e.message);
    return [DEMO_PROVIDER];
  }
}

/** Throws an error with { needsConfirm, cost } when a paid download is above the cost limit. */
export async function fetchCandles({ provider, symbol, start, end, confirm = false }) {
  if (provider === 'demo') return demoCandles({ symbol, start, end });
  const q = new URLSearchParams({ provider, symbol, start, end });
  if (confirm) q.set('confirm', '1');
  return request(`/candles?${q}`);
}

/** Uploads in chunks so large CSVs stay under the request size limit. */
export async function importCandles(symbol, bars) {
  const CHUNK = 20000;
  const total = { symbol: symbol.toUpperCase(), imported: 0, skipped: 0, days: 0, first: null, last: null };
  for (let i = 0; i < bars.length; i += CHUNK) {
    const r = await request('/candles/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol, bars: bars.slice(i, i + CHUNK) }),
    });
    total.imported += r.imported;
    total.skipped += r.skipped;
    total.days += r.days;
    if (r.first && (!total.first || r.first < total.first)) total.first = r.first;
    if (r.last && (!total.last || r.last > total.last)) total.last = r.last;
  }
  return total;
}
