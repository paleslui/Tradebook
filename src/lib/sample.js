import { pad, toISO } from './dates.js';
import { newId } from './store.js';

const round2 = (n) => Math.round(n * 100) / 100;

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** ~3 months of plausible-looking demo trades ending today. */
export function sampleTrades() {
  const r = rng(42);
  const symbols = [['AAPL', 190], ['TSLA', 240], ['NVDA', 120], ['SPY', 520], ['AMD', 150], ['MSFT', 420]];
  const setups = ['Breakout', 'Pullback', 'Reversal', 'Gap & Go', 'VWAP bounce'];
  const trades = [];
  const d = new Date();
  d.setDate(d.getDate() - 90);

  for (let i = 0; i < 90; i++) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow === 0 || dow === 6 || r() < 0.2) continue;
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const [symbol, base] = symbols[Math.floor(r() * symbols.length)];
      const entry = base * (0.9 + r() * 0.2);
      const side = r() < 0.7 ? 'long' : 'short';
      const win = r() < 0.56;
      const move = (win ? 1.25 : -1) * (0.002 + r() * 0.012) * (side === 'long' ? 1 : -1);
      const qty = Math.max(1, Math.round((2000 + r() * 8000) / entry));
      trades.push({
        id: newId() + k,
        date: toISO(d),
        time: `${pad(9 + Math.floor(r() * 6))}:${pad(Math.floor(r() * 60))}`,
        symbol,
        side,
        qty,
        entry: round2(entry),
        exit: round2(entry * (1 + move)),
        fees: round2(Math.max(1, qty * 0.01)),
        setup: setups[Math.floor(r() * setups.length)],
        notes: '',
      });
    }
  }
  return trades;
}
