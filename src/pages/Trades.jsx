import { useMemo, useRef, useState } from 'react';
import TradeTable from '../components/TradeTable.jsx';
import { download, fromCSV, toCSV } from '../lib/csv.js';
import { todayISO } from '../lib/dates.js';
import { byDateDesc, fmtMoney, pnl, summarize, tone } from '../lib/stats.js';

export default function Trades({ trades, onEdit, onAdd, onImport }) {
  const [q, setQ] = useState('');
  const [side, setSide] = useState('all');
  const [result, setResult] = useState('all');
  const fileRef = useRef(null);

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return trades
      .filter((t) => !needle || t.symbol.includes(needle) || (t.setup || '').toUpperCase().includes(needle))
      .filter((t) => side === 'all' || t.side === side)
      .filter((t) => result === 'all' || (result === 'win' ? pnl(t) > 0 : pnl(t) < 0))
      .sort(byDateDesc);
  }, [trades, q, side, result]);

  const s = summarize(rows);

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { trades: list, skipped } = fromCSV(await file.text());
    onImport(list);
    alert(`Imported ${list.length} trades${skipped ? `, skipped ${skipped} invalid rows` : ''}.`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Trade log</h1>
        <div className="row">
          <button className="btn" onClick={() => fileRef.current.click()}>Import CSV</button>
          <button className="btn" onClick={() => download(`trades-${todayISO()}.csv`, toCSV([...trades].sort(byDateDesc)))} disabled={!trades.length}>Export CSV</button>
          <button className="btn primary" onClick={onAdd}>+ Add trade</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={importFile} />
        </div>
      </div>

      <div className="card filters">
        <input placeholder="Search symbol or setup…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={side} onChange={(e) => setSide(e.target.value)}>
          <option value="all">All sides</option>
          <option value="long">Long</option>
          <option value="short">Short</option>
        </select>
        <select value={result} onChange={(e) => setResult(e.target.value)}>
          <option value="all">Wins &amp; losses</option>
          <option value="win">Winners</option>
          <option value="loss">Losers</option>
        </select>
        <div className="filters-summary">
          {rows.length} trades · <span className={tone(s.net)}>{fmtMoney(s.net)}</span>
        </div>
      </div>

      <section className="card flush">
        <TradeTable trades={rows} onEdit={onEdit} />
      </section>
    </div>
  );
}
