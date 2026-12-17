import { useMemo, useState } from 'react';
import TradeForm from './components/TradeForm.jsx';
import { sampleTrades } from './lib/sample.js';
import { fmtMoney, summarize, tone } from './lib/stats.js';
import { isBacktest, useStore } from './lib/store.js';
import { supabase } from './lib/supabase.js';
import Backtest from './pages/Backtest.jsx';
import Calendar from './pages/Calendar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Journal from './pages/Journal.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';
import Trades from './pages/Trades.jsx';

const PAGES = [
  ['dashboard', 'Dashboard', '◧'],
  ['trades', 'Trade log', '☰'],
  ['calendar', 'Calendar', '▦'],
  ['journal', 'Journal', '✎'],
  ['reports', 'Reports', '◔'],
  ['backtest', 'Backtesting', '⏵'],
  ['settings', 'Settings', '⚙'],
];

const VIEWS = [['live', 'Live'], ['backtest', 'Backtest'], ['all', 'All']];

export default function App({ user }) {
  const store = useStore(user);
  const { notes } = store;
  const [page, setPage] = useState('dashboard');
  const [view, setView] = useState('live'); // which trades the analytics pages show
  const [editing, setEditing] = useState(null); // trade to edit, or {} / { date } for a new one
  const [journalDate, setJournalDate] = useState(null);

  const trades = useMemo(
    () => (view === 'all' ? store.trades : store.trades.filter((t) => isBacktest(t) === (view === 'backtest'))),
    [store.trades, view]
  );
  const setups = useMemo(() => [...new Set(store.trades.map((t) => t.setup).filter(Boolean))].sort(), [store.trades]);
  const net = summarize(trades).net;

  const openDay = (date) => {
    setJournalDate(date);
    setPage('journal');
  };
  const loadSample = () => store.addTrades(sampleTrades());
  const clearAll = () => confirm('Delete ALL trades, journal notes and backtest sessions? This cannot be undone.') && store.clearAll();
  const signOut = () => supabase().auth.signOut();
  const importLocal = async () => {
    const n = await store.importLocal();
    if (n) alert(`Imported ${n} trades from this browser into your account.`);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><span className="logo">T</span> Tradebook</div>
        <button className="btn primary block" onClick={() => setEditing({ source: view === 'backtest' ? 'backtest' : 'live' })}>+ Add trade</button>
        <nav>
          {PAGES.map(([id, label, icon]) => (
            <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}>
              <span className="nav-icon">{icon}</span>{label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="muted small">Showing trades</div>
          <div className="seg small-seg view-seg">
            {VIEWS.map(([id, label]) => (
              <button key={id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>{label}</button>
            ))}
          </div>
          <div className="muted small">All-time ({view})</div>
          <div className={`sidebar-net ${tone(net)}`}>{fmtMoney(net)}</div>
          <div className="row small">
            <button className="link" onClick={loadSample}>Add sample data</button>
            {store.trades.length > 0 && <button className="link danger" onClick={clearAll}>Clear all</button>}
          </div>
          <div className="account">
            <span className="muted small" title={user.email}>{user.email}</span>
            <button className="link" onClick={signOut}>Log out</button>
          </div>
        </div>
      </aside>

      <main className="main">
        {store.error && (
          <div className="banner neg-banner">
            <span>{store.error}</span>
            <div className="row">
              <button className="link" onClick={store.reload}>Reload</button>
              <button className="link" onClick={store.clearError}>Dismiss</button>
            </div>
          </div>
        )}
        {store.localPending && (
          <div className="banner">
            <span>This browser still has {store.localPending.trades.length} trades from the offline version of Tradebook.</span>
            <div className="row">
              <button className="btn primary" onClick={importLocal}>Import into my account</button>
              <button className="link" onClick={store.dismissLocal}>Not now</button>
            </div>
          </div>
        )}
        {store.loading && <p className="muted">Loading your data…</p>}
        {!store.loading && <>
        {page === 'dashboard' && (
          <Dashboard trades={trades} onEdit={setEditing} onOpenDay={openDay} onLoadSample={loadSample} onAdd={() => setEditing({})} />
        )}
        {page === 'trades' && (
          <Trades trades={trades} onEdit={setEditing} onAdd={() => setEditing({})} onImport={store.addTrades} />
        )}
        {page === 'calendar' && <Calendar trades={trades} notes={notes} onOpenDay={openDay} />}
        {page === 'journal' && (
          <Journal
            trades={trades}
            notes={notes}
            setNote={store.setNote}
            date={journalDate}
            setDate={setJournalDate}
            onEdit={setEditing}
            onAddForDay={(date) => setEditing({ date })}
          />
        )}
        {page === 'reports' && <Reports trades={trades} />}
        {page === 'backtest' && <Backtest store={store} onEdit={setEditing} />}
        {page === 'settings' && <Settings user={user} />}
        </>}
      </main>

      {editing && (
        <TradeForm
          trade={editing}
          setups={setups}
          onClose={() => setEditing(null)}
          onSave={(t) => { store.upsertTrade(t); setEditing(null); }}
          onDelete={(id) => { store.deleteTrade(id); setEditing(null); }}
        />
      )}
    </div>
  );
}
