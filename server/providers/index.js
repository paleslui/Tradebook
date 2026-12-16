/**
 * Market data providers. To add a market (stocks via Alpaca, crypto via Binance, forex via OANDA…),
 * add a file exporting { id, name, assetClasses, needsKey, configured(), fetchRange({symbol,start,end}) }
 * returning 1-minute bars [{ time (unix seconds), open, high, low, close, volume }], and register it here.
 * Optional: estimateCost() + maxCost() for paid APIs, cache:false to skip the disk cache.
 */
import csv from './csv.js';
import databento from './databento.js';
import demo from './demo.js';
import { httpError } from '../errors.js';

const PROVIDERS = [databento, demo, csv];

export function getProvider(id) {
  const p = PROVIDERS.find((x) => x.id === id);
  if (!p) throw httpError(400, `Unknown data provider "${id}"`);
  return p;
}

/** Paid providers are only offered to owners (see OWNER_EMAILS). */
export const listProviders = (owner) =>
  PROVIDERS.filter((p) => owner || !p.ownerOnly).map((p) => ({
    id: p.id,
    name: p.name,
    assetClasses: p.assetClasses,
    needsKey: p.needsKey,
    configured: p.configured(),
  }));
