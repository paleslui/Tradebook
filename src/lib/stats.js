import { parseISO, WEEKDAYS } from './dates.js';

/** Net P&L of a single trade, after fees. multiplier = $ per point (1 for stocks, e.g. 50 for ES). */
export const pnl = (t) =>
  (t.exit - t.entry) * t.qty * (t.multiplier || 1) * (t.side === 'short' ? -1 : 1) - (t.fees || 0);

export const byDateDesc = (a, b) =>
  (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''));

export const byDateAsc = (a, b) => byDateDesc(b, a);

export function summarize(trades) {
  let net = 0, grossWin = 0, grossLoss = 0, wins = 0, losses = 0;
  let largestWin = 0, largestLoss = 0;
  for (const t of trades) {
    const p = pnl(t);
    net += p;
    if (p > 0) { wins++; grossWin += p; largestWin = Math.max(largestWin, p); }
    else if (p < 0) { losses++; grossLoss += -p; largestLoss = Math.min(largestLoss, p); }
  }
  const count = trades.length;
  const decided = wins + losses;
  return {
    count, wins, losses, net, grossWin, grossLoss, largestWin, largestLoss,
    winRate: decided ? wins / decided : 0,
    profitFactor: grossLoss ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
    avgWin: wins ? grossWin / wins : 0,
    avgLoss: losses ? -grossLoss / losses : 0,
    expectancy: count ? net / count : 0,
  };
}

/** Per-day totals, sorted oldest first: [{ date, pnl, count, wins, losses }] */
export function dailySeries(trades) {
  const map = new Map();
  for (const t of trades) {
    const d = map.get(t.date) || { date: t.date, pnl: 0, count: 0, wins: 0, losses: 0 };
    const p = pnl(t);
    d.pnl += p;
    d.count++;
    if (p > 0) d.wins++;
    else if (p < 0) d.losses++;
    map.set(t.date, d);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Group trades by a key and summarize each group, biggest net first. */
export function groupBy(trades, keyFn, order) {
  const map = new Map();
  for (const t of trades) {
    const k = keyFn(t) || '—';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  const rows = [...map.entries()].map(([key, list]) => ({ key, ...summarize(list) }));
  if (order) return rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return rows.sort((a, b) => b.net - a.net);
}

export const weekdayOf = (t) => WEEKDAYS[parseISO(t.date).getDay()];
export const hourOf = (t) => (t.time ? `${t.time.slice(0, 2)}:00` : '');

export const fmtMoney = (n, { sign = false } = {}) => {
  const s = `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (n < 0) return `-${s}`;
  return sign && n > 0 ? `+${s}` : s;
};

export const fmtPct = (n) => `${(n * 100).toFixed(1)}%`;

export const fmtRatio = (n) => (n === Infinity ? '∞' : n.toFixed(2));

export const tone = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
