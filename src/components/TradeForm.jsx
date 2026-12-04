import { useEffect, useState } from 'react';
import { todayISO } from '../lib/dates.js';
import { FUTURES, instrumentFor } from '../lib/instruments.js';
import { fmtMoney, pnl, tone } from '../lib/stats.js';
import { newId } from '../lib/store.js';

const blank = (date) => ({
  date: date || todayISO(), time: '09:30', symbol: '', side: 'long',
  qty: '', entry: '', exit: '', fees: '0', multiplier: '1', setup: '', notes: '',
});

export default function TradeForm({ trade, setups, onSave, onDelete, onClose }) {
  const isNew = !trade.id;
  const [f, setF] = useState(() => (isNew ? { ...blank(trade.date), source: trade.source || 'live' } : { multiplier: 1, ...trade }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const parsed = {
    ...f,
    id: f.id || newId(),
    symbol: f.symbol.trim().toUpperCase(),
    setup: f.setup.trim(),
    qty: Number(f.qty),
    entry: Number(f.entry),
    exit: Number(f.exit),
    fees: Number(f.fees || 0),
    multiplier: Number(f.multiplier) > 0 ? Number(f.multiplier) : 1,
    source: f.source || 'live',
  };
  const valid = parsed.symbol && parsed.date && parsed.qty > 0 && parsed.entry > 0 && parsed.exit > 0 && parsed.fees >= 0;
  const preview = valid ? pnl(parsed) : null;

  const submit = (e) => {
    e.preventDefault();
    if (valid) onSave(parsed);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit}>
        <header className="modal-head">
          <h2>{isNew ? 'Add trade' : `Edit ${trade.symbol}`}</h2>
          <button type="button" className="btn ghost" onClick={onClose} aria-label="Close">✕</button>
        </header>

        <div className="grid-form">
          <label>Date<input type="date" value={f.date} onChange={set('date')} required /></label>
          <label>Time<input type="time" value={f.time} onChange={set('time')} /></label>
          <label>Symbol
            <input
              value={f.symbol}
              onChange={set('symbol')}
              onBlur={() => setF((x) => (FUTURES[x.symbol.trim().toUpperCase()] ? { ...x, multiplier: String(instrumentFor(x.symbol).pointValue) } : x))}
              placeholder="ES, AAPL…"
              list="symbols"
              required
              autoFocus
            />
          </label>
          <label>Side
            <div className="seg">
              {['long', 'short'].map((s) => (
                <button type="button" key={s} className={f.side === s ? `on ${s}` : ''} onClick={() => setF({ ...f, side: s })}>{s}</button>
              ))}
            </div>
          </label>
          <label>Quantity<input type="number" min="0" step="any" value={f.qty} onChange={set('qty')} required /></label>
          <label>Fees<input type="number" min="0" step="any" value={f.fees} onChange={set('fees')} /></label>
          <label title="Dollars per 1.0 price move: 1 for stocks, 50 for ES, 20 for NQ…">Point value ($)
            <input type="number" min="0" step="any" value={f.multiplier} onChange={set('multiplier')} />
          </label>
          <label>Entry price<input type="number" min="0" step="any" value={f.entry} onChange={set('entry')} required /></label>
          <label>Exit price<input type="number" min="0" step="any" value={f.exit} onChange={set('exit')} required /></label>
          <label>Source
            <select value={f.source || 'live'} onChange={set('source')}>
              <option value="live">Live trade</option>
              <option value="backtest">Backtest</option>
            </select>
          </label>
          <label className="span2">Setup / playbook
            <input value={f.setup} onChange={set('setup')} list="setups" placeholder="Breakout" />
            <datalist id="symbols">{Object.keys(FUTURES).map((s) => <option key={s} value={s}>{FUTURES[s].name}</option>)}</datalist>
            <datalist id="setups">{setups.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label className="span2">Notes<textarea rows="3" value={f.notes} onChange={set('notes')} placeholder="What did you see? What would you do differently?" /></label>
        </div>

        <footer className="modal-foot">
          <div>
            Net P&amp;L:{' '}
            <strong className={preview != null ? tone(preview) : 'muted'}>{preview != null ? fmtMoney(preview) : '—'}</strong>
          </div>
          <div className="row">
            {!isNew && (
              <button type="button" className="btn danger" onClick={() => confirm('Delete this trade?') && onDelete(trade.id)}>Delete</button>
            )}
            <button type="submit" className="btn primary" disabled={!valid}>{isNew ? 'Add trade' : 'Save'}</button>
          </div>
        </footer>
      </form>
    </div>
  );
}
