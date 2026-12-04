import { useMemo, useState } from 'react';
import { fmtMonth, toISO, todayISO, WEEKDAYS } from '../lib/dates.js';
import { dailySeries, fmtMoney, tone } from '../lib/stats.js';

export default function Calendar({ trades, notes, onOpenDay }) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const byDate = useMemo(() => Object.fromEntries(dailySeries(trades).map((d) => [d.date, d])), [trades]);

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const last = new Date(y, m + 1, 0);
  const weeks = [];
  for (let start = new Date(y, m, 1 - new Date(y, m, 1).getDay()); start <= last; start.setDate(start.getDate() + 7)) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      week.push(d);
    }
    weeks.push(week);
  }

  const monthDays = Object.values(byDate).filter((d) => d.date.startsWith(`${y}-${String(m + 1).padStart(2, '0')}`));
  const monthNet = monthDays.reduce((a, d) => a + d.pnl, 0);
  const today = todayISO();
  const shift = (n) => setCursor(new Date(y, m + n, 1));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Calendar</h1>
        <div className="row">
          <button className="btn" onClick={() => shift(-1)}>‹</button>
          <strong className="month-label">{fmtMonth(cursor)}</strong>
          <button className="btn" onClick={() => shift(1)}>›</button>
          <button className="btn ghost" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</button>
        </div>
      </div>

      <div className="card month-summary">
        <span>Monthly P&amp;L <strong className={tone(monthNet)}>{fmtMoney(monthNet)}</strong></span>
        <span className="muted">{monthDays.length} trading days</span>
      </div>

      <div className="calendar">
        {[...WEEKDAYS, 'Week'].map((w) => <div key={w} className="cal-head">{w}</div>)}
        {weeks.map((week, wi) => {
          const weekNet = week.reduce((a, d) => a + (byDate[toISO(d)]?.pnl || 0), 0);
          const weekDays = week.filter((d) => byDate[toISO(d)]).length;
          return [
            ...week.map((d) => {
              const iso = toISO(d);
              const day = byDate[iso];
              const cls = ['cal-cell', d.getMonth() !== m && 'out', day && (day.pnl >= 0 ? 'win' : 'loss'), iso === today && 'today'].filter(Boolean).join(' ');
              return (
                <button key={iso} className={cls} onClick={() => onOpenDay(iso)}>
                  <span className="cal-date">{d.getDate()}{notes[iso] ? <span className="dot" title="Has journal note" /> : null}</span>
                  {day && (
                    <>
                      <span className="cal-pnl">{fmtMoney(day.pnl)}</span>
                      <span className="cal-meta">{day.count} trade{day.count > 1 ? 's' : ''}</span>
                    </>
                  )}
                </button>
              );
            }),
            <div key={`w${wi}`} className="cal-week">
              <span className="muted">Week {wi + 1}</span>
              <strong className={tone(weekNet)}>{fmtMoney(weekNet)}</strong>
              <span className="muted">{weekDays} days</span>
            </div>,
          ];
        })}
      </div>
    </div>
  );
}
