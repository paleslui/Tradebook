import { WEEKDAYS } from '../lib/dates.js';
import { fmtMoney, fmtPct, fmtRatio, groupBy, hourOf, summarize, tone, weekdayOf } from '../lib/stats.js';

function ReportTable({ title, rows }) {
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.net)));
  return (
    <section className="card">
      <h3>{title}</h3>
      <table className="table">
        <thead>
          <tr>
            <th></th>
            <th className="num">Trades</th>
            <th className="num">Win %</th>
            <th className="num">PF</th>
            <th className="num">Avg</th>
            <th className="num">Net</th>
            <th className="barcol"></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td><strong>{r.key}</strong></td>
              <td className="num">{r.count}</td>
              <td className="num">{fmtPct(r.winRate)}</td>
              <td className="num">{fmtRatio(r.profitFactor)}</td>
              <td className={`num ${tone(r.expectancy)}`}>{fmtMoney(r.expectancy)}</td>
              <td className={`num ${tone(r.net)}`}>{fmtMoney(r.net)}</td>
              <td className="barcol">
                <div className="hbar">
                  <div className={r.net >= 0 ? 'pos-bg' : 'neg-bg'} style={{ width: `${(Math.abs(r.net) / maxAbs) * 100}%` }} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function Reports({ trades }) {
  if (!trades.length) return <div className="page"><h1>Reports</h1><p className="muted">No trades yet.</p></div>;
  const s = summarize(trades);
  return (
    <div className="page">
      <h1>Reports</h1>
      <div className="card month-summary">
        <span>Largest win <strong className="pos">{fmtMoney(s.largestWin)}</strong></span>
        <span>Largest loss <strong className="neg">{fmtMoney(s.largestLoss)}</strong></span>
        <span>Gross P&amp;L <strong>{fmtMoney(s.grossWin)} / {fmtMoney(-s.grossLoss)}</strong></span>
      </div>
      <div className="two-col">
        <ReportTable title="By setup" rows={groupBy(trades, (t) => t.setup)} />
        <ReportTable title="By symbol" rows={groupBy(trades, (t) => t.symbol)} />
        <ReportTable title="By day of week" rows={groupBy(trades, weekdayOf, WEEKDAYS)} />
        <ReportTable title="By hour" rows={groupBy(trades, hourOf).sort((a, b) => a.key.localeCompare(b.key))} />
        <ReportTable title="By side" rows={groupBy(trades, (t) => t.side)} />
      </div>
    </div>
  );
}
