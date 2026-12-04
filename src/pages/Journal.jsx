import { useMemo } from 'react';
import { DailyBars } from '../components/Charts.jsx';
import StatCard from '../components/StatCard.jsx';
import TradeTable from '../components/TradeTable.jsx';
import { fmtDate, todayISO } from '../lib/dates.js';
import { byDateAsc, fmtMoney, fmtPct, summarize, tone } from '../lib/stats.js';

export default function Journal({ trades, notes, setNote, date, setDate, onEdit, onAddForDay }) {
  const days = useMemo(() => {
    const set = new Set(trades.map((t) => t.date));
    Object.entries(notes).forEach(([d, text]) => text?.trim() && set.add(d));
    return [...set].sort().reverse();
  }, [trades, notes]);

  const selected = date || days[0] || todayISO();
  const dayTrades = trades.filter((t) => t.date === selected).sort(byDateAsc);
  const s = summarize(dayTrades);
  const dayNet = (d) => trades.filter((t) => t.date === d).reduce((a, t) => a + summarize([t]).net, 0);

  // Intraday "curve": one bar per trade, in time order.
  const perTrade = dayTrades.map((t) => ({ key: t.id, date: selected, pnl: summarize([t]).net, count: 1, t }));

  return (
    <div className="page journal">
      <aside className="card day-list">
        <label className="jump">Go to date<input type="date" value={selected} onChange={(e) => setDate(e.target.value)} /></label>
        {days.map((d) => {
          const n = dayNet(d);
          return (
            <button key={d} className={`day-item ${d === selected ? 'active' : ''}`} onClick={() => setDate(d)}>
              <span>{fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              <span className={tone(n)}>{n ? fmtMoney(n) : notes[d] ? '📝' : ''}</span>
            </button>
          );
        })}
      </aside>

      <div className="day-detail">
        <div className="page-head">
          <h1>{fmtDate(selected, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h1>
          <button className="btn" onClick={() => onAddForDay(selected)}>+ Add trade on this day</button>
        </div>

        <div className="stats">
          <StatCard label="Net P&L" value={fmtMoney(s.net)} toneClass={tone(s.net)} />
          <StatCard label="Trades" value={s.count} sub={`${s.wins}W · ${s.losses}L`} />
          <StatCard label="Win %" value={fmtPct(s.winRate)} />
          <StatCard label="Gross win / loss" value={`${fmtMoney(s.grossWin)}`} sub={fmtMoney(-s.grossLoss)} />
        </div>

        {dayTrades.length > 0 && (
          <div className="two-col wide-left">
            <section className="card flush"><TradeTable trades={dayTrades} onEdit={onEdit} compact /></section>
            <section className="card">
              <h3>P&amp;L by trade</h3>
              <DailyBars
                days={perTrade}
                hint="One bar per trade, in time order"
                label={(d) => `${d.t.time} ${d.t.symbol} ${d.t.side}: ${fmtMoney(d.pnl)}`}
              />
            </section>
          </div>
        )}

        <section className="card">
          <h3>Journal</h3>
          <textarea
            className="note"
            rows="10"
            placeholder="Pre-market plan, how you felt, what went well, what to fix tomorrow…"
            value={notes[selected] || ''}
            onChange={(e) => setNote(selected, e.target.value)}
          />
        </section>
      </div>
    </div>
  );
}
