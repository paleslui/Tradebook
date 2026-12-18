import { newId } from './store.js';

export const FIELDS = ['date', 'time', 'symbol', 'side', 'qty', 'entry', 'exit', 'fees', 'multiplier', 'setup', 'notes', 'source'];
const NUMERIC = ['qty', 'entry', 'exit', 'fees', 'multiplier'];

const esc = (v) => {
  let s = v == null ? '' : String(v);
  // Stop spreadsheet formula injection: a cell starting with = + - @ (or tab/CR) would run as a formula in Excel.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(trades) {
  const lines = [FIELDS.join(',')];
  for (const t of trades) lines.push(FIELDS.map((f) => esc(t[f])).join(','));
  return lines.join('\n');
}

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Returns { trades, skipped } from CSV text with a header row using FIELDS names. */
export function fromCSV(text) {
  const [header, ...rows] = parseCSV(text);
  if (!header) return { trades: [], skipped: 0 };
  const cols = header.map((h) => h.trim().toLowerCase());
  const trades = [];
  let skipped = 0;
  for (const r of rows) {
    const t = { id: newId() };
    FIELDS.forEach((f) => {
      const i = cols.indexOf(f);
      const v = i >= 0 ? (r[i] ?? '').trim() : '';
      t[f] = NUMERIC.includes(f) ? Number(v || 0) : v;
    });
    t.symbol = t.symbol.toUpperCase();
    t.side = t.side.toLowerCase() === 'short' ? 'short' : 'long';
    t.multiplier = t.multiplier > 0 ? t.multiplier : 1;
    t.source = t.source === 'backtest' ? 'backtest' : 'live';
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.symbol && t.qty > 0 && t.entry > 0 && t.exit > 0;
    if (ok) trades.push(t);
    else skipped++;
  }
  return { trades, skipped };
}

export function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
