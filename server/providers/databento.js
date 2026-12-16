/**
 * Databento — CME Globex futures (dataset GLBX.MDP3), 1-minute OHLCV bars.
 * Uses the continuous "highest volume" contract, e.g. ES -> ES.v.0, so rolls happen automatically.
 * Prices are not back-adjusted, so there can be a jump on roll days.
 * Docs: https://databento.com/docs/api-historical/timeseries
 */
import { httpError } from '../errors.js';

const BASE = 'https://hist.databento.com/v0';
const DATASET = 'GLBX.MDP3';

function key() {
  const k = process.env.DATABENTO_API_KEY;
  if (!k) throw httpError(400, 'DATABENTO_API_KEY is not set. Add it to the .env file and restart `npm run dev`.');
  return k;
}

async function call(endpoint, params, method = 'GET') {
  const headers = { Authorization: `Basic ${Buffer.from(`${key()}:`).toString('base64')}` };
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
    let msg = text;
    try {
      const j = JSON.parse(text);
      msg = j.detail?.message ?? j.detail ?? j.message ?? text;
      if (typeof msg !== 'string') msg = JSON.stringify(msg);
    } catch { /* not JSON */ }
    throw httpError(res.status === 401 || res.status === 403 ? 401 : 502, `Databento: ${msg}`);
  }
  return text;
}

const query = (symbol, start, end) => ({
  dataset: DATASET,
  symbols: `${symbol}.v.0`,
  stype_in: 'continuous',
  schema: 'ohlcv-1m',
  start,
  end,
});

/** Databento wants an exclusive end that isn't in the future. */
const clipEnd = (end) => {
  const now = new Date();
  now.setUTCSeconds(0, 0);
  return new Date(end) > now ? now.toISOString() : end;
};

const toSeconds = (ns) => (typeof ns === 'string' ? Number(BigInt(ns) / 1000000000n) : Math.floor(ns / 1e9));

export default {
  id: 'databento',
  name: 'Databento — CME futures',
  assetClasses: ['future'],
  needsKey: true,
  ownerOnly: true, // CME data may not be shown to other users without a distribution licence
  configured: () => Boolean(process.env.DATABENTO_API_KEY),
  maxCost: () => Number(process.env.DATABENTO_MAX_COST || 1),

  /** Cost in USD of downloading [start, end). */
  async estimateCost({ symbol, start, end }) {
    return Number(await call('metadata.get_cost', query(symbol, start, clipEnd(end))));
  },

  async fetchRange({ symbol, start, end }) {
    const text = await call(
      'timeseries.get_range',
      { ...query(symbol, start, clipEnd(end)), encoding: 'json', pretty_px: 'true', map_symbols: 'true' },
      'POST'
    );
    return text
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const r = JSON.parse(line);
        return {
          time: toSeconds(r.hd.ts_event),
          open: Number(r.open),
          high: Number(r.high),
          low: Number(r.low),
          close: Number(r.close),
          volume: Number(r.volume),
          contract: r.symbol,
        };
      });
  },
};
