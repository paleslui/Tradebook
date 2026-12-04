import { CumulativeChart, DailyBars } from '../components/Charts.jsx';
import StatCard from '../components/StatCard.jsx';
import TradeTable from '../components/TradeTable.jsx';
import { byDateDesc, dailySeries, fmtMoney, fmtPct, fmtRatio, groupBy, summarize, tone } from '../lib/stats.js';

export default function Dashboard({ trades, onEdit, onOpenDay, onLoadSample, onAdd }) {
  if (!trades.length) {
    return (
      <div className="empty">
        <h1>Welcome to Tradebook</h1>
        <p className="muted">Log your first trade, import a CSV from the Trade log, or explore with demo data.</p>
        <div className="row center">
          <button className="btn primary" onClick={onAdd}>+ Add trade</button>
          <button className="btn" onClick={onLoadSample}>Load sample data</button>
        </div>
      </div>
    );
  }

  const s = summarize(trades);
  const days = dailySeries(trades);
  const greenDays = days.filter((d) => d.pnl > 0).length;
  const recent = [...trades].sort(byDateDesc).slice(0, 8);
  const symbols = groupBy(trades, (t) => t.symbol).slice(0, 6);

  return (
    <div className="page">
      <h1>Dashboard</h1>

      <div className="stats">
        <StatCard label="Net P&L" value={fmtMoney(s.net)} toneClass={tone(s.net)} sub={`${s.count} trades`} />
        <StatCard label="Trade win %" value={fmtPct(s.winRate)} sub={`${s.wins}W · ${s.losses}L`} />
        <StatCard label="Day win %" value={fmtPct(days.length ? greenDays / days.length : 0)} sub={`${greenDays} of ${days.length} days green`} />
        <StatCard label="Profit factor" value={fmtRatio(s.profitFactor)} toneClass={s.profitFactor >= 1 ? 'pos' : 'neg'} />
        <StatCard label="Avg win / loss" value={fmtRatio(s.avgLoss ? s.avgWin / -s.avgLoss : s.avgWin ? Infinity : 0)} sub={`${fmtMoney(s.avgWin)} / ${fmtMoney(s.avgLoss)}`} />
        <StatCard label="Expectancy" value={fmtMoney(s.expectancy)} toneClass={tone(s.expectancy)} sub="per trade" />
      </div>

      <div className="two-col">
        <section className="card">
          <h3>Cumulative P&amp;L</h3>
          <CumulativeChart days={days} />
        </section>
        <section className="card">
          <h3>Daily P&amp;L</h3>
          <DailyBars days={days.slice(-40)} onSelect={onOpenDay} />
        </section>
      </div>

      <div className="two-col wide-left">
        <section className="card">
          <h3>Recent trades</h3>
          <TradeTable trades={recent} onEdit={onEdit} />
        </section>
        <section className="card">
          <h3>Top symbols</h3>
          <table className="table">
            <tbody>
              {symbols.map((r) => (
                <tr key={r.key}>
                  <td><strong>{r.key}</strong></td>
                  <td className="muted">{r.count} trades</td>
                  <td className="muted">{fmtPct(r.winRate)}</td>
                  <td className={`num ${tone(r.net)}`}>{fmtMoney(r.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
