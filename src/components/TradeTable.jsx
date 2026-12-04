import { fmtDate } from '../lib/dates.js';
import { fmtMoney, pnl, tone } from '../lib/stats.js';

export default function TradeTable({ trades, onEdit, compact = false }) {
  if (!trades.length) return <p className="muted pad">No trades.</p>;
  return (
    <table className="table">
      <thead>
        <tr>
          {!compact && <th>Date</th>}
          <th>Time</th>
          <th>Symbol</th>
          <th>Side</th>
          <th className="num">Qty</th>
          <th className="num">Entry</th>
          <th className="num">Exit</th>
          {!compact && <th>Setup</th>}
          <th className="num">Net P&amp;L</th>
        </tr>
      </thead>
      <tbody>
        {trades.map((t) => {
          const p = pnl(t);
          return (
            <tr key={t.id} onClick={() => onEdit(t)} className="clickable">
              {!compact && <td>{fmtDate(t.date, { month: 'short', day: 'numeric', year: '2-digit' })}</td>}
              <td className="muted">{t.time}</td>
              <td><strong>{t.symbol}</strong>{t.source === 'backtest' && <span className="pill bt" title="Backtest trade">BT</span>}</td>
              <td><span className={`pill ${t.side}`}>{t.side}</span></td>
              <td className="num">{t.qty}</td>
              <td className="num">{t.entry.toFixed(2)}</td>
              <td className="num">{t.exit.toFixed(2)}</td>
              {!compact && <td className="muted">{t.setup}</td>}
              <td className={`num ${tone(p)}`}>{fmtMoney(p)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
