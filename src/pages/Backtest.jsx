import { useEffect, useRef, useState } from 'react';
import { MARKET_TZ, parseCandleCSV, shiftDay } from '../lib/candles.js';
import { todayISO } from '../lib/dates.js';
import { FUTURES } from '../lib/instruments.js';
import { DEMO_PROVIDER } from '../lib/demoData.js';
import { fetchProviders, importCandles } from '../lib/marketData.js';
import { fmtMoney, fmtPct, summarize, tone } from '../lib/stats.js';
import { newId } from '../lib/store.js';
import ReplaySession from './ReplaySession.jsx';

export default function Backtest({ store, onEdit, demo = false }) {
  const [activeId, setActiveId] = useState(null);
  const active = store.sessions.find((s) => s.id === activeId);
  if (active) return <ReplaySession key={active.id} session={active} store={store} onEdit={onEdit} onExit={() => setActiveId(null)} />;
  return <SessionList store={store} onOpen={setActiveId} demo={demo} />;
}

function SessionList({ store, onOpen, demo }) {
  const [providers, setProviders] = useState([]);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    // The demo never calls the API: made-up candles only.
    if (demo) setProviders([DEMO_PROVIDER]);
    else fetchProviders().then(setProviders).catch((e) => setApiError(e.message));
  }, []);

  const sessions = [...store.sessions].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Backtesting</h1>
      </div>
      {apiError && <div className="card notice neg">{apiError}</div>}

      <div className="two-col wide-left">
        <section className="card">
          <h3>Sessions</h3>
          {!sessions.length && <p className="muted">No sessions yet. Create one to replay the market bar by bar and practise your setups.</p>}
          <div className="session-list">
            {sessions.map((s) => {
              const st = summarize(store.trades.filter((t) => t.sessionId === s.id));
              return (
                <div key={s.id} className="session-item">
                  <div className="session-main" onClick={() => onOpen(s.id)}>
                    <strong>{s.name}</strong>
                    <span className="muted small">
                      {s.symbol} · {s.start} → {s.end} · {providers.find((p) => p.id === s.provider)?.name || s.provider}
                    </span>
                  </div>
                  <div className="session-stats">
                    <span className="muted small">{st.count} trades · {fmtPct(st.winRate)}</span>
                    <strong className={tone(st.net)}>{fmtMoney(st.net)}</strong>
                  </div>
                  <div className="row">
                    <button className="btn primary" onClick={() => onOpen(s.id)}>{s.cursorTime ? 'Resume' : 'Start'}</button>
                    <button
                      className="btn ghost danger"
                      onClick={() => confirm(`Delete "${s.name}" and its ${st.count} backtest trades?`) && store.deleteSession(s.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div>
          <NewSession providers={providers} onCreate={(s) => { store.saveSession(s); onOpen(s.id); }} />
          {demo
            ? <section className="card"><h3>Your own data</h3><p className="muted small">With an account you can upload 1-minute candles from any vendor as CSV and replay them here. The demo only uses made-up prices.</p></section>
            : <CsvUpload />}
        </div>
      </div>
    </div>
  );
}

function NewSession({ providers, onCreate }) {
  const defaultStart = shiftDay(todayISO(), -14);
  const [f, setF] = useState({
    name: '', provider: '', symbol: 'ES', start: defaultStart, end: shiftDay(defaultStart, 4),
    balance: '50000', commission: '2.50', setup: '',
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Default to Databento when it's configured, otherwise demo data.
  useEffect(() => {
    if (!f.provider && providers.length) {
      setF((x) => ({ ...x, provider: providers.find((p) => p.id === 'databento' && p.configured) ? 'databento' : 'demo' }));
    }
  }, [providers, f.provider]);

  const provider = providers.find((p) => p.id === f.provider);
  const days = (Date.parse(f.end) - Date.parse(f.start)) / 864e5 + 1;
  const valid = f.symbol.trim() && f.provider && days >= 1 && days <= 31 && f.end <= todayISO();

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    const symbol = f.symbol.trim().toUpperCase();
    onCreate({
      id: newId(),
      createdAt: Date.now(),
      name: f.name.trim() || `${symbol} ${f.start}`,
      provider: f.provider,
      symbol,
      start: f.start,
      end: f.end,
      balance: Number(f.balance) || 0,
      commission: Number(f.commission) || 0,
      setup: f.setup.trim(),
      tf: 5,
      cursorTime: null,
      position: null,
    });
  };

  return (
    <form className="card" onSubmit={submit}>
      <h3>New session</h3>
      <div className="grid-form tight">
        <label className="span2">Name<input value={f.name} onChange={set('name')} placeholder="ES opening range, Nov week 2" /></label>
        <label className="span2">Data source
          <select value={f.provider} onChange={set('provider')}>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.needsKey && !p.configured ? ' — needs API key' : ''}</option>
            ))}
          </select>
        </label>
        {provider?.needsKey && !provider.configured && (
          <p className="span2 small neg">Add DATABENTO_API_KEY to the .env file (see .env.example) and restart <code>npm run dev</code>.</p>
        )}
        <label>Symbol
          <input value={f.symbol} onChange={set('symbol')} list="bt-symbols" required />
          <datalist id="bt-symbols">{Object.entries(FUTURES).map(([s, i]) => <option key={s} value={s}>{i.name}</option>)}</datalist>
        </label>
        <label>Setup tag<input value={f.setup} onChange={set('setup')} placeholder="Opening range" /></label>
        <label>Start date<input type="date" value={f.start} max={todayISO()} onChange={set('start')} /></label>
        <label>End date<input type="date" value={f.end} max={todayISO()} onChange={set('end')} /></label>
        <label>Starting balance ($)<input type="number" min="0" value={f.balance} onChange={set('balance')} /></label>
        <label>Commission / contract / side<input type="number" min="0" step="0.01" value={f.commission} onChange={set('commission')} /></label>
      </div>
      {days > 31 && <p className="small neg">Keep sessions to 31 days or less.</p>}
      <button className="btn primary block" disabled={!valid}>Create session</button>
    </form>
  );
}

function CsvUpload() {
  const [symbol, setSymbol] = useState('ES');
  const [tz, setTz] = useState(MARKET_TZ);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg({ text: 'Uploading…' });
    try {
      const { bars, skipped } = parseCandleCSV(await file.text(), tz);
      if (!bars.length) throw new Error('No valid rows found.');
      const r = await importCandles(symbol, bars);
      setMsg({ ok: true, text: `Imported ${r.imported.toLocaleString()} bars for ${r.symbol} (${r.first} → ${r.last})${skipped ? `, skipped ${skipped} rows` : ''}. Create a session with "My uploaded CSV data" to use them.` });
    } catch (err) {
      setMsg({ text: err.message });
    }
  };

  return (
    <section className="card">
      <h3>Upload candles (CSV)</h3>
      <p className="muted small">1-minute bars from any vendor: time, open, high, low, close, volume. Works for any market.</p>
      <div className="grid-form tight">
        <label>Symbol<input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} /></label>
        <label>Timestamps are in
          <select value={tz} onChange={(e) => setTz(e.target.value)}>
            <option value="America/New_York">New York time</option>
            <option value="America/Chicago">Chicago time</option>
            <option value="UTC">UTC</option>
          </select>
        </label>
      </div>
      <button className="btn block" disabled={!symbol.trim()} onClick={() => fileRef.current.click()}>Choose CSV file…</button>
      <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={upload} />
      {msg && <p className={`small ${msg.ok ? 'pos' : msg.text === 'Uploading…' ? 'muted' : 'neg'}`}>{msg.text}</p>}
    </section>
  );
}
