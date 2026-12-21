import { useCallback, useEffect, useState } from 'react';
import { shiftDay } from './candles.js';
import { parseISO, todayISO } from './dates.js';
import { sampleTrades } from './sample.js';
import { newId } from './store.js';

/**
 * Demo mode store: same interface as useStore(), but everything lives in this browser tab
 * (sessionStorage). It never talks to Supabase or the API. All data is generated and made up.
 */
const KEY = 'tradebook:demo';

export const DEMO_USER = { id: 'demo', email: 'Demo', created_at: new Date().toISOString() };

const DEMO_NOTES = [
  'Plan: only trade the opening range breakout, max. 3 trades. Stuck to it, stopped after two winners.',
  'Chased a move after the 10:00 news and got stopped out twice. Rule for tomorrow: no entries in the first 5 minutes after news.',
  'Slow, choppy day. Sat on my hands for most of it, one small loss. Fine.',
];

/** Last weekday on or before the given date. */
function weekdayOnOrBefore(iso) {
  let d = iso;
  while ([0, 6].includes(parseISO(d).getDay())) d = shiftDay(d, -1);
  return d;
}

function seed() {
  const trades = sampleTrades();
  const days = [...new Set(trades.map((t) => t.date))].sort().reverse();
  const notes = Object.fromEntries(DEMO_NOTES.map((text, i) => [days[i * 2], text]).filter(([d]) => d));
  const start = weekdayOnOrBefore(shiftDay(todayISO(), -9));
  const session = {
    id: 'demo-session',
    createdAt: Date.now(),
    name: 'ES opening range (demo)',
    provider: 'demo',
    symbol: 'ES',
    start,
    end: weekdayOnOrBefore(shiftDay(start, 4)),
    balance: 50000,
    commission: 2.5,
    setup: 'Opening range',
    tf: 5,
    cursorTime: null,
    position: null,
  };
  return { trades, notes, sessions: [session] };
}

function load() {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return seed();
}

export function useDemoStore() {
  const [state, setState] = useState(load);

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage full or blocked: demo still works for this page view */
    }
  }, [state]);

  const upsertTrade = useCallback((trade) => {
    setState((s) => {
      const i = s.trades.findIndex((t) => t.id === trade.id);
      const trades = [...s.trades];
      if (i >= 0) trades[i] = trade;
      else trades.push(trade);
      return { ...s, trades };
    });
  }, []);
  const deleteTrade = useCallback((id) => setState((s) => ({ ...s, trades: s.trades.filter((t) => t.id !== id) })), []);
  const addTrades = useCallback((list) => setState((s) => ({ ...s, trades: [...s.trades, ...list.map((t) => ({ ...t, id: t.id || newId() }))] })), []);
  const setNote = useCallback((date, text) => setState((s) => ({ ...s, notes: { ...s.notes, [date]: text } })), []);
  const saveSession = useCallback((patch) => {
    setState((s) => {
      const i = s.sessions.findIndex((x) => x.id === patch.id);
      const sessions = [...s.sessions];
      if (i >= 0) sessions[i] = { ...sessions[i], ...patch };
      else sessions.push(patch);
      return { ...s, sessions };
    });
  }, []);
  const deleteSession = useCallback((id) => setState((s) => ({
    ...s,
    sessions: s.sessions.filter((x) => x.id !== id),
    trades: s.trades.filter((t) => t.sessionId !== id),
  })), []);
  const clearAll = useCallback(() => setState({ trades: [], notes: {}, sessions: [] }), []);
  const reset = useCallback(() => setState(seed()), []);
  const noop = useCallback(() => {}, []);

  return {
    ...state,
    loading: false,
    error: null,
    localPending: null,
    importLocal: async () => 0,
    dismissLocal: noop,
    clearError: noop,
    reload: noop,
    upsertTrade, deleteTrade, addTrades, setNote, saveSession, deleteSession, clearAll, reset,
  };
}
