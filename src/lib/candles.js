/** Candle helpers: time zones, timeframe aggregation, CSV parsing. Bar time = unix seconds (UTC). */

export const MARKET_TZ = 'America/New_York';

const fmtCache = new Map();
function partsIn(tz, unixSeconds) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  const p = Object.fromEntries(fmtCache.get(tz).formatToParts(new Date(unixSeconds * 1000)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** { date: 'YYYY-MM-DD', time: 'HH:MM' } in the market time zone. */
export function marketDateTime(unixSeconds, tz = MARKET_TZ) {
  const p = partsIn(tz, unixSeconds);
  const pad = (n) => String(n).padStart(2, '0');
  return { date: `${p.y}-${pad(p.m)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` };
}

/** Convert a wall-clock time in a time zone to unix seconds. */
export function zonedToUnix(y, m, d, h = 0, mi = 0, s = 0, tz = MARKET_TZ) {
  if (tz === 'UTC') return Date.UTC(y, m - 1, d, h, mi, s) / 1000;
  let guess = Date.UTC(y, m - 1, d, h, mi, s) / 1000;
  for (let i = 0; i < 2; i++) {
    const p = partsIn(tz, guess);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) / 1000;
    guess += Date.UTC(y, m - 1, d, h, mi, s) / 1000 - asUtc;
  }
  return guess;
}

/** Midnight of a YYYY-MM-DD date in the market time zone, as unix seconds. */
export const marketMidnight = (iso, tz = MARKET_TZ) => {
  const [y, m, d] = iso.split('-').map(Number);
  return zonedToUnix(y, m, d, 0, 0, 0, tz);
};

export const shiftDay = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const TIMEFRAMES = [
  { id: 1, label: '1m' },
  { id: 5, label: '5m' },
  { id: 15, label: '15m' },
  { id: 60, label: '1h' },
];

/** Aggregate 1-minute bars into N-minute bars. The last bar may be partial (as in live trading). */
export function aggregate(bars, minutes) {
  if (minutes === 1) return bars;
  const size = minutes * 60;
  const out = [];
  for (const b of bars) {
    const t = Math.floor(b.time / size) * size;
    const last = out[out.length - 1];
    if (last && last.time === t) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume || 0;
    } else {
      out.push({ time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 });
    }
  }
  return out;
}

export const bucketTime = (time, minutes) => Math.floor(time / (minutes * 60)) * minutes * 60;

/** Index of the first bar at or after a unix time (binary search). */
export function indexAtOrAfter(bars, time) {
  let lo = 0, hi = bars.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Parse candle CSVs from most vendors. Accepts:
 *  - a header with time/timestamp/datetime/date (+ optional separate time column), open, high, low, close, volume
 *  - or no header: timestamp,open,high,low,close[,volume]   (e.g. FirstRate Data)
 * Timestamps may be unix seconds/ms/ns or "YYYY-MM-DD[ T]HH:MM[:SS]" in the given time zone.
 */
export function parseCandleCSV(text, tz = MARKET_TZ) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { bars: [], skipped: 0 };
  const split = (l) => l.split(/[,;\t]/).map((x) => x.trim().replace(/^"|"$/g, ''));
  const first = split(lines[0]).map((x) => x.toLowerCase());
  const hasHeader = first.some((x) => /^[a-z_ ]+$/.test(x) && x !== '');

  let idx;
  if (hasHeader) {
    const find = (...names) => first.findIndex((h) => names.includes(h));
    const dateCol = find('timestamp', 'datetime', 'date_time', 'ts_event', 'time', 'date', 'ts');
    const timeCol = first[dateCol] === 'date' ? find('time') : -1;
    idx = { date: dateCol, time: timeCol, o: find('open', 'o'), h: find('high', 'h'), l: find('low', 'l'), c: find('close', 'c'), v: find('volume', 'vol', 'v') };
  } else {
    idx = { date: 0, time: -1, o: 1, h: 2, l: 3, c: 4, v: 5 };
  }
  if ([idx.date, idx.o, idx.h, idx.l, idx.c].some((i) => i < 0)) {
    throw new Error('Could not find time/open/high/low/close columns in the CSV header.');
  }

  const toUnix = (raw) => {
    if (/^\d+(\.\d+)?$/.test(raw)) {
      const n = Number(raw);
      if (n > 1e17) return Math.floor(n / 1e9); // ns
      if (n > 1e11) return Math.floor(n / 1e3); // ms
      return Math.floor(n);
    }
    // YYYY-MM-DD or MM/DD/YYYY, optional HH:MM[:SS[.fff]], optional Z / ±HH:MM offset
    const m = raw.match(/^(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\/(\d{1,2})\/(\d{4}))(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/);
    if (!m) return NaN;
    const [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : [+m[6], +m[4], +m[5]];
    const [h, mi, s] = [+(m[7] || 0), +(m[8] || 0), +(m[9] || 0)];
    if (m[10]) {
      const off = m[10] === 'Z' ? 0 : (m[10][0] === '-' ? -1 : 1) * (+m[10].slice(1, 3) * 60 + +m[10].slice(-2));
      return Date.UTC(y, mo - 1, d, h, mi, s) / 1000 - off * 60;
    }
    return zonedToUnix(y, mo, d, h, mi, s, tz);
  };

  const bars = [];
  let skipped = 0;
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const r = split(line);
    const stamp = idx.time >= 0 ? `${r[idx.date]} ${r[idx.time]}` : r[idx.date];
    const bar = {
      time: toUnix(stamp || ''),
      open: Number(r[idx.o]), high: Number(r[idx.h]), low: Number(r[idx.l]), close: Number(r[idx.c]),
      volume: idx.v >= 0 ? Number(r[idx.v]) || 0 : 0,
    };
    if (Number.isFinite(bar.time) && [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite)) bars.push(bar);
    else skipped++;
  }
  bars.sort((a, b) => a.time - b.time);
  return { bars, skipped };
}
