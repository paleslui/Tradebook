/**
 * Demo market data: deterministic, made-up 1-minute bars for any symbol, generated in the browser,
 * so backtesting works without a data subscription. Mimics a futures session: Sunday–Friday,
 * daily break 21:00–22:00 UTC.
 */
import { instrumentFor, roundToTick } from './instruments.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const hash = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

function gauss(r) {
  return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
}

function dayBars(symbol, day) {
  const inst = instrumentFor(symbol);
  const start = Date.parse(`${day}T00:00:00Z`) / 1000;
  const dow = new Date(start * 1000).getUTCDay();
  if (dow === 6) return []; // Saturday closed

  const dayIndex = Math.floor(start / 86400);
  const r = rng(hash(symbol) ^ (dayIndex * 2654435761));
  // Slow drift so consecutive days roughly connect.
  const drift = Math.sin(dayIndex / 9 + hash(symbol)) * 0.04 + Math.sin(dayIndex / 2.3) * 0.01;
  let price = inst.demoPrice * (1 + drift);
  const vol = inst.demoPrice * 0.00035;
  const bars = [];

  for (let m = 0; m < 1440; m++) {
    const hour = Math.floor(m / 60);
    if (hour === 21) continue; // daily maintenance break
    if (dow === 0 && hour < 22) continue; // Sunday opens 22:00 UTC
    if (dow === 5 && hour >= 21) continue; // Friday closes 21:00 UTC
    const busy = hour >= 13 && hour < 20 ? 1.6 : 0.6; // US session is livelier
    const open = price;
    let high = open, low = open;
    for (let k = 0; k < 4; k++) {
      price += gauss(r) * vol * busy * 0.5;
      high = Math.max(high, price);
      low = Math.min(low, price);
    }
    const t = inst.tickSize;
    bars.push({
      time: start + m * 60,
      open: roundToTick(open, t),
      high: roundToTick(high + Math.abs(gauss(r)) * vol * 0.2, t),
      low: roundToTick(low - Math.abs(gauss(r)) * vol * 0.2, t),
      close: roundToTick(price, t),
      volume: Math.round((50 + r() * 400) * busy),
    });
  }
  return bars;
}

const nextDay = (day) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** All bars from start to end (inclusive UTC days), in the same shape the API returns. */
export function demoCandles({ symbol, start, end }) {
  const sym = String(symbol || '').trim().toUpperCase();
  const bars = [];
  for (let d = start; d <= end; d = nextDay(d)) bars.push(...dayBars(sym, d));
  return { provider: 'demo', symbol: sym, start, end, bars, fetchedDays: 0, cachedDays: 0, cost: 0 };
}

export const DEMO_PROVIDER = {
  id: 'demo',
  name: 'Demo data (made up)',
  assetClasses: ['future', 'stock', 'forex', 'crypto'],
  needsKey: false,
  configured: true,
};
