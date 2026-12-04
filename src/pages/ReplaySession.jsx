import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReplayChart from '../components/ReplayChart.jsx';
import StatCard from '../components/StatCard.jsx';
import TradeTable from '../components/TradeTable.jsx';
import { aggregate, bucketTime, indexAtOrAfter, marketDateTime, marketMidnight, shiftDay, TIMEFRAMES, zonedToUnix } from '../lib/candles.js';
import { instrumentFor, priceDecimals, roundToTick } from '../lib/instruments.js';
import { fetchCandles } from '../lib/marketData.js';
import { byDateDesc, fmtMoney, fmtPct, summarize, tone } from '../lib/stats.js';
import { newId } from '../lib/store.js';

const SPEEDS = [1, 2, 5, 10, 30, 60]; // 1-minute bars per second
const WARMUP_DAYS = 3; // history shown before the session start

export default function ReplaySession({ session, store, onEdit, onExit }) {
  const inst = instrumentFor(session.symbol);
  const dec = priceDecimals(inst.tickSize);
  const px = (p) => Number(roundToTick(p, inst.tickSize).toFixed(dec));

  const [load, setLoad] = useState({ status: 'loading' });
  const [bars, setBars] = useState([]);
  const [cursor, setCursor] = useState(-1);
  const [tf, setTf] = useState(session.tf || 5);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const [position, setPosition] = useState(session.position || null);
  const [order, setOrder] = useState({ qty: '1', stopPts: '', targetPts: '' });
  const [jump, setJump] = useState({ date: session.start, time: '09:30' });

  // ---- Load candles -------------------------------------------------------
  const loadData = useCallback(async (confirm = false) => {
    setLoad({ status: 'loading' });
    try {
      const res = await fetchCandles({
        provider: session.provider, symbol: session.symbol,
        start: shiftDay(session.start, -WARMUP_DAYS), end: session.end, confirm,
      });
      if (!res.bars.length) throw new Error(`No ${session.symbol} data between ${session.start} and ${session.end} from this source.`);
      const startIdx = indexAtOrAfter(res.bars, marketMidnight(session.start));
      if (startIdx >= res.bars.length) throw new Error(`Data ends before ${session.start}.`);
      const resume = session.cursorTime ? indexAtOrAfter(res.bars, session.cursorTime) : -1;
      setBars(res.bars);
      setCursor(resume >= 0 && resume < res.bars.length ? resume : Math.max(startIdx, 1));
      setLoad({ status: 'ready', info: res });
    } catch (e) {
      setLoad(e.needsConfirm ? { status: 'confirm', cost: e.cost, message: e.message } : { status: 'error', message: e.message });
    }
  }, [session.provider, session.symbol, session.start, session.end, session.cursorTime]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadData(); }, []);

  const bar = bars[cursor];
  const atEnd = bars.length > 0 && cursor >= bars.length - 1;

  // ---- Trades -------------------------------------------------------------
  const sessionTrades = useMemo(
    () => store.trades.filter((t) => t.sessionId === session.id).sort(byDateDesc),
    [store.trades, session.id]
  );
  const stats = summarize(sessionTrades);

  const closePosition = useCallback((pos, exitPrice, exitTime, reason) => {
    const dt = marketDateTime(pos.entryTime);
    store.upsertTrade({
      id: newId(),
      date: dt.date,
      time: dt.time,
      symbol: inst.symbol,
      side: pos.side,
      qty: pos.qty,
      entry: pos.entry,
      exit: px(exitPrice),
      fees: Number((session.commission * pos.qty * 2).toFixed(2)),
      multiplier: inst.pointValue,
      setup: session.setup || '',
      notes: reason,
      source: 'backtest',
      sessionId: session.id,
      entryTime: pos.entryTime,
      exitTime,
    });
    setPosition(null);
  }, [store, inst.symbol, inst.pointValue, session.commission, session.setup, session.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Did the new bar hit the stop or target? Stop is checked first (conservative). Gaps fill at the open. */
  const checkExits = (pos, b) => {
    if (!pos) return null;
    const long = pos.side === 'long';
    if (pos.stop != null && (long ? b.low <= pos.stop : b.high >= pos.stop)) {
      const gap = long ? b.open <= pos.stop : b.open >= pos.stop;
      return { price: gap ? b.open : pos.stop, reason: 'Stop loss' };
    }
    if (pos.target != null && (long ? b.high >= pos.target : b.low <= pos.target)) {
      const gap = long ? b.open >= pos.target : b.open <= pos.target;
      return { price: gap ? b.open : pos.target, reason: 'Target' };
    }
    return null;
  };

  // ---- Playback -----------------------------------------------------------
  const step = useCallback(() => {
    if (cursor >= bars.length - 1) { setPlaying(false); return; }
    const next = cursor + 1;
    const exit = checkExits(position, bars[next]);
    if (exit) closePosition(position, exit.price, bars[next].time, exit.reason);
    setCursor(next);
  }, [cursor, bars, position, closePosition]); // eslint-disable-line react-hooks/exhaustive-deps

  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => stepRef.current(), Math.max(16, 1000 / speed));
    return () => clearInterval(id);
  }, [playing, speed]);

  /** Advance until the next higher-timeframe candle closes. */
  const stepCandle = () => {
    let c = cursor, pos = position;
    const startBucket = bucketTime(bars[c].time, tf);
    while (c < bars.length - 1 && bucketTime(bars[c + 1].time, tf) === startBucket) {
      c++;
      const exit = checkExits(pos, bars[c]);
      if (exit) { closePosition(pos, exit.price, bars[c].time, exit.reason); pos = null; }
    }
    if (c === cursor && c < bars.length - 1) { step(); return; }
    setCursor(c);
  };

  // ---- Orders -------------------------------------------------------------
  const enter = (side) => {
    if (!bar) return;
    if (position) {
      if (position.side !== side) closePosition(position, bar.close, bar.time, 'Closed manually');
      return; // one position at a time: the opposite button flattens
    }
    const qty = Math.max(1, Math.floor(Number(order.qty) || 1));
    const dir = side === 'long' ? 1 : -1;
    const sp = Number(order.stopPts), tp = Number(order.targetPts);
    setPosition({
      side, qty, entry: px(bar.close), entryTime: bar.time,
      stop: sp > 0 ? px(bar.close - dir * sp) : null,
      target: tp > 0 ? px(bar.close + dir * tp) : null,
    });
  };
  const flatten = () => position && bar && closePosition(position, bar.close, bar.time, 'Closed manually');
  const setLevel = (k, v) => setPosition((p) => ({ ...p, [k]: v === '' ? null : Number(v) }));

  const openPnl = position && bar
    ? (bar.close - position.entry) * position.qty * inst.pointValue * (position.side === 'long' ? 1 : -1)
    : 0;

  // ---- Jump ---------------------------------------------------------------
  const goTo = () => {
    if (position) { alert('Close your position before jumping.'); return; }
    const [y, m, d] = jump.date.split('-').map(Number);
    const [h, mi] = (jump.time || '00:00').split(':').map(Number);
    const i = indexAtOrAfter(bars, zonedToUnix(y, m, d, h, mi));
    if (i >= bars.length) { alert('That is past the loaded data.'); return; }
    setPlaying(false);
    setCursor(Math.max(i, 1));
  };

  // ---- Keyboard shortcuts --------------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) || load.status !== 'ready') return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); setPlaying((p) => !p); }
      else if (k === 'arrowright') { e.preventDefault(); e.shiftKey ? stepCandle() : step(); }
      else if (k === 'b') enter('long');
      else if (k === 's') enter('short');
      else if (k === 'f') flatten();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- Persist progress (debounced, and on exit) ---------------------------
  const latest = useRef({});
  latest.current = { cursorTime: bar?.time ?? session.cursorTime, position, tf };
  useEffect(() => {
    if (load.status !== 'ready') return undefined;
    const id = setTimeout(() => store.saveSession({ id: session.id, ...latest.current }), 600);
    return () => clearTimeout(id);
  }, [cursor, position, tf, load.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => store.saveSession({ id: session.id, ...latest.current }), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Chart data ----------------------------------------------------------
  const visible = useMemo(() => (cursor >= 0 ? aggregate(bars.slice(0, cursor + 1), tf) : []), [bars, cursor, tf]);

  const markers = useMemo(() => {
    if (!bar) return [];
    const list = [];
    const add = (time, side, isEntry, text) => {
      if (time > bar.time) return;
      const up = (side === 'long') === isEntry;
      list.push({
        time: bucketTime(time, tf),
        position: up ? 'belowBar' : 'aboveBar',
        shape: isEntry ? (up ? 'arrowUp' : 'arrowDown') : 'circle',
        color: isEntry ? (side === 'long' ? '#22c58b' : '#f0506e') : '#9b84ff',
        text,
      });
    };
    for (const t of sessionTrades) {
      if (t.entryTime) add(t.entryTime, t.side, true, `${t.side === 'long' ? 'B' : 'S'} ${t.qty}`);
      if (t.exitTime) add(t.exitTime, t.side, false, '');
    }
    if (position) add(position.entryTime, position.side, true, `${position.side === 'long' ? 'B' : 'S'} ${position.qty}`);
    return list.sort((a, b) => a.time - b.time);
  }, [sessionTrades, position, tf, bar?.time]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = useMemo(() => (position ? [
    { price: position.entry, color: '#8a91a6', title: `${position.side === 'long' ? 'Long' : 'Short'} ${position.qty}` },
    { price: position.stop, color: '#f0506e', title: 'Stop', dashed: true },
    { price: position.target, color: '#22c58b', title: 'Target', dashed: true },
  ] : []), [position]);

  // ---- Render ---------------------------------------------------------------
  if (load.status !== 'ready') {
    return (
      <div className="page">
        <div className="page-head"><h1>{session.name}</h1><button className="btn" onClick={onExit}>← Sessions</button></div>
        <div className="card notice">
          {load.status === 'loading' && <p className="muted">Loading {session.symbol} candles…</p>}
          {load.status === 'error' && (<><p className="neg">{load.message}</p><button className="btn" onClick={() => loadData()}>Try again</button></>)}
          {load.status === 'confirm' && (
            <>
              <p>{load.message}</p>
              <p className="muted small">It's downloaded once and then saved on your computer, so replaying it again is free.</p>
              <div className="row">
                <button className="btn primary" onClick={() => loadData(true)}>Download for about ${load.cost.toFixed(2)}</button>
                <button className="btn" onClick={onExit}>Cancel</button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const now = marketDateTime(bar.time);
  const equity = session.balance + stats.net + openPnl;

  return (
    <div className="page replay">
      <div className="page-head">
        <div>
          <h1>{session.name}</h1>
          <div className="muted small">
            {inst.symbol}{bar.contract ? ` (${bar.contract})` : ''} · {inst.name} · ${inst.pointValue}/pt · {session.provider}
          </div>
        </div>
        <div className="row">
          <span className="clock">{now.date} <strong>{now.time}</strong> ET</span>
          <button className="btn" onClick={onExit}>← Sessions</button>
        </div>
      </div>

      <div className="replay-grid">
        <div className="card flush chart-card">
          <div className="toolbar">
            <div className="seg small-seg">
              {TIMEFRAMES.map((t) => (
                <button key={t.id} className={tf === t.id ? 'on' : ''} onClick={() => setTf(t.id)}>{t.label}</button>
              ))}
            </div>
            <div className="row">
              <button className="btn" onClick={() => setPlaying((p) => !p)} disabled={atEnd} title="Space">
                {playing ? '❚❚ Pause' : '▶ Play'}
              </button>
              <button className="btn" onClick={step} disabled={atEnd} title="→">+1m</button>
              <button className="btn" onClick={stepCandle} disabled={atEnd} title="Shift + →">Next candle</button>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} title="1-minute bars per second">
                {SPEEDS.map((s) => <option key={s} value={s}>{s}× </option>)}
              </select>
            </div>
            <div className="row">
              <input type="date" value={jump.date} onChange={(e) => setJump({ ...jump, date: e.target.value })} />
              <input type="time" value={jump.time} onChange={(e) => setJump({ ...jump, time: e.target.value })} />
              <button className="btn ghost" onClick={goTo}>Go</button>
            </div>
          </div>
          <ReplayChart bars={visible} lines={lines} markers={markers} precision={dec} minMove={inst.tickSize} />
          {atEnd && <div className="chart-note">End of loaded data ({session.end}). Create a new session to keep going.</div>}
        </div>

        <div className="side-panel">
          <section className="card">
            <h3>Order</h3>
            <div className="price-now">
              <span className="muted small">Last</span>
              <strong>{bar.close.toFixed(dec)}</strong>
            </div>
            <div className="grid-form tight">
              <label>Contracts<input type="number" min="1" step="1" value={order.qty} onChange={(e) => setOrder({ ...order, qty: e.target.value })} /></label>
              <span />
              <label>Stop (pts)<input type="number" min="0" step={inst.tickSize} value={order.stopPts} onChange={(e) => setOrder({ ...order, stopPts: e.target.value })} placeholder="none" /></label>
              <label>Target (pts)<input type="number" min="0" step={inst.tickSize} value={order.targetPts} onChange={(e) => setOrder({ ...order, targetPts: e.target.value })} placeholder="none" /></label>
            </div>
            <div className="order-buttons">
              <button className="btn buy" onClick={() => enter('long')} disabled={position?.side === 'long'} title="B">Buy mkt</button>
              <button className="btn sell" onClick={() => enter('short')} disabled={position?.side === 'short'} title="S">Sell mkt</button>
            </div>
            <p className="muted small hint">Fills at the last price. B / S / F = buy / sell / flatten · Space = play · → = step</p>
          </section>

          {position && (
            <section className="card">
              <h3>Position</h3>
              <div className="pos-head">
                <span className={`pill ${position.side}`}>{position.side} {position.qty}</span>
                <span className="muted">@ {position.entry.toFixed(dec)}</span>
                <strong className={tone(openPnl)}>{fmtMoney(openPnl, { sign: true })}</strong>
              </div>
              <div className="grid-form tight">
                <label>Stop price<input type="number" step={inst.tickSize} value={position.stop ?? ''} onChange={(e) => setLevel('stop', e.target.value)} placeholder="none" /></label>
                <label>Target price<input type="number" step={inst.tickSize} value={position.target ?? ''} onChange={(e) => setLevel('target', e.target.value)} placeholder="none" /></label>
              </div>
              <div className="row">
                <button className="btn" onClick={() => setLevel('stop', position.entry)}>Stop to breakeven</button>
                <button className="btn danger" onClick={flatten} title="F">Flatten</button>
              </div>
            </section>
          )}

          <section className="card">
            <h3>Session</h3>
            <div className="kv"><span>Balance</span><strong>{fmtMoney(equity)}</strong></div>
            <div className="kv"><span>Net P&amp;L</span><strong className={tone(stats.net)}>{fmtMoney(stats.net)}</strong></div>
            <div className="kv"><span>Trades</span><strong>{stats.count}</strong></div>
            <div className="kv"><span>Win %</span><strong>{fmtPct(stats.winRate)}</strong></div>
          </section>
        </div>
      </div>

      {sessionTrades.length > 0 && (
        <>
          <div className="stats">
            <StatCard label="Net P&L" value={fmtMoney(stats.net)} toneClass={tone(stats.net)} sub={`${stats.count} trades`} />
            <StatCard label="Win %" value={fmtPct(stats.winRate)} sub={`${stats.wins}W · ${stats.losses}L`} />
            <StatCard label="Avg win / loss" value={`${fmtMoney(stats.avgWin)}`} sub={fmtMoney(stats.avgLoss)} />
            <StatCard label="Largest loss" value={fmtMoney(stats.largestLoss)} toneClass="neg" />
          </div>
          <section className="card flush"><TradeTable trades={sessionTrades} onEdit={onEdit} /></section>
        </>
      )}
    </div>
  );
}
