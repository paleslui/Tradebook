/** Browser client for the market-data API (server/api.js). Sends the login token with every call. */
import { authHeader } from './supabase.js';

async function request(url, opts = {}) {
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), ...(await authHeader()) } });
  } catch {
    throw new Error('Could not reach the Tradebook server.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || `Request failed (${res.status})`);
    Object.assign(err, body, { status: res.status });
    throw err;
  }
  return body;
}

export const fetchProviders = () => request('/api/providers');

/** Throws an error with { needsConfirm, cost } when a paid download is above the cost limit. */
export function fetchCandles({ provider, symbol, start, end, confirm = false }) {
  const q = new URLSearchParams({ provider, symbol, start, end });
  if (confirm) q.set('confirm', '1');
  return request(`/api/candles?${q}`);
}

export const importCandles = (symbol, bars) =>
  request('/api/candles/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, bars }),
  });
