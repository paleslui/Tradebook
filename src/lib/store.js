import { useCallback, useEffect, useState } from 'react';

const KEY = 'tradebook:v1';
const EMPTY = { trades: [], notes: {}, sessions: [] };

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Trades without a source are live trades. */
export const isBacktest = (t) => t.source === 'backtest';

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    /* ignore corrupt storage */
  }
  return EMPTY;
}

/** All app data lives in localStorage for now. Swap this hook for an API later. */
export function useStore() {
  const [state, setState] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage full or unavailable */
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

  const deleteTrade = useCallback((id) => {
    setState((s) => ({ ...s, trades: s.trades.filter((t) => t.id !== id) }));
  }, []);

  const addTrades = useCallback((list) => {
    setState((s) => ({ ...s, trades: [...s.trades, ...list] }));
  }, []);

  const setNote = useCallback((date, text) => {
    setState((s) => ({ ...s, notes: { ...s.notes, [date]: text } }));
  }, []);

  /** Insert or patch a backtest session. */
  const saveSession = useCallback((session) => {
    setState((s) => {
      const i = s.sessions.findIndex((x) => x.id === session.id);
      const sessions = [...s.sessions];
      if (i >= 0) sessions[i] = { ...sessions[i], ...session };
      else sessions.push(session);
      return { ...s, sessions };
    });
  }, []);

  /** Delete a session and the backtest trades taken in it. */
  const deleteSession = useCallback((id) => {
    setState((s) => ({
      ...s,
      sessions: s.sessions.filter((x) => x.id !== id),
      trades: s.trades.filter((t) => t.sessionId !== id),
    }));
  }, []);

  const clearAll = useCallback(() => setState(EMPTY), []);

  return { ...state, upsertTrade, deleteTrade, addTrades, setNote, saveSession, deleteSession, clearAll };
}
