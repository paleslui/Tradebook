import { useState } from 'react';
import { fmtDate } from '../lib/dates.js';
import { fmtMoney } from '../lib/stats.js';

const W = 600;
const H = 220;
const PAD = 10;

function scaleY(values) {
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  return (v) => PAD + (H - 2 * PAD) * (1 - (v - min) / span);
}

/** Cumulative net P&L over trading days, with a hover readout. */
export function CumulativeChart({ days }) {
  const [hover, setHover] = useState(null);
  let run = 0;
  const pts = days.map((d) => ({ date: d.date, value: (run += d.pnl) }));
  if (!pts.length) return <div className="chart-empty">No data yet</div>;

  const y = scaleY(pts.map((p) => p.value));
  const x = (i) => (pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * W);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ');
  const area = `${line} L${x(pts.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const up = pts[pts.length - 1].value >= 0;

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left) / rect.width) * (pts.length - 1));
    setHover(Math.max(0, Math.min(pts.length - 1, i)));
  };

  const h = hover != null ? pts[hover] : null;
  return (
    <div className="chart">
      <div className="chart-readout">
        {h ? (
          <>
            <span className="muted">{fmtDate(h.date)}</span>
            <strong className={h.value >= 0 ? 'pos' : 'neg'}>{fmtMoney(h.value)}</strong>
          </>
        ) : (
          <span className="muted">Hover to inspect</span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="cumFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={up ? 'var(--pos)' : 'var(--neg)'} stopOpacity="0.35" />
            <stop offset="100%" stopColor={up ? 'var(--pos)' : 'var(--neg)'} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" vectorEffect="non-scaling-stroke" />
        <path d={area} fill="url(#cumFill)" />
        <path d={line} fill="none" stroke={up ? 'var(--pos)' : 'var(--neg)'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {h && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="cursor" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="chart-axis">
        <span>{fmtDate(pts[0].date, { month: 'short', day: 'numeric' })}</span>
        <span>{fmtDate(pts[pts.length - 1].date, { month: 'short', day: 'numeric' })}</span>
      </div>
    </div>
  );
}

/** Net P&L per trading day as green/red bars. */
export function DailyBars({ days, onSelect, label, hint = 'Click a bar to open that day' }) {
  if (!days.length) return <div className="chart-empty">No data yet</div>;
  const y = scaleY(days.map((d) => d.pnl));
  const bw = W / days.length;
  const titleOf = label || ((d) => `${fmtDate(d.date)}: ${fmtMoney(d.pnl)} (${d.count} trades)`);
  return (
    <div className="chart">
      <div className="chart-readout"><span className="muted">{hint}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" vectorEffect="non-scaling-stroke" />
        {days.map((d, i) => {
          const top = Math.min(y(d.pnl), y(0));
          return (
            <rect
              key={d.key ?? d.date}
              x={i * bw + bw * 0.15}
              width={bw * 0.7}
              y={top}
              height={Math.max(1, Math.abs(y(d.pnl) - y(0)))}
              fill={d.pnl >= 0 ? 'var(--pos)' : 'var(--neg)'}
              className="bar"
              onClick={() => onSelect?.(d.date)}
            >
              <title>{titleOf(d)}</title>
            </rect>
          );
        })}
      </svg>
      {!label && <div className="chart-axis">
        <span>{fmtDate(days[0].date, { month: 'short', day: 'numeric' })}</span>
        <span>{fmtDate(days[days.length - 1].date, { month: 'short', day: 'numeric' })}</span>
      </div>}
    </div>
  );
}
