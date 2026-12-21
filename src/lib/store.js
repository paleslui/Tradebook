import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase.js';

/**
 * App data, stored per user in Supabase (tables: trades, notes, sessions; see supabase/migrations).
 * Changes are applied to the screen immediately and saved in the background; save errors show in a banner.
 */

const LOCAL_KEY = 'tradebook:v1'; // where the old browser-only version kept its data
const EMPTY = { trades: [], notes: {}, sessions: [] };

// Random, unguessable ids (trades and sessions share one id space across all accounts).
export const newId = () => crypto.randomUUID();

/** Trades without a source are live trades. */
export const isBacktest = (t) => t.source === 'backtest';

// ---- Row mapping ------------------------------------------------------------
const tradeToRow = (t) => ({
  id: t.id,
  date: t.date,
  time: t.time || null,
  symbol: t.symbol,
  side: t.side,
  qty: t.qty,
  entry: t.entry,
  exit: t.exit,
  fees: t.fees || 0,
  multiplier: t.multiplier || 1,
  setup: t.setup || null,
  notes: t.notes || null,
  source: t.source === 'backtest' ? 'backtest' : 'live',
  session_id: t.sessionId ?? null,
  entry_time: t.entryTime ?? null,
  exit_time: t.exitTime ?? null,
});

const rowToTrade = (r) => ({
  id: r.id,
  date: r.date,
  time: r.time || '',
  symbol: r.symbol,
  side: r.side,
  qty: Number(r.qty),
  entry: Number(r.entry),
  exit: Number(r.exit),
  fees: Number(r.fees),
  multiplier: Number(r.multiplier),
  setup: r.setup || '',
  notes: r.notes || '',
  source: r.source,
  ...(r.session_id ? { sessionId: r.session_id } : {}),
  ...(r.entry_time != null ? { entryTime: Number(r.entry_time) } : {}),
  ...(r.exit_time != null ? { exitTime: Number(r.exit_time) } : {}),
});

const sessionToRow = ({ id, ...data }) => ({ id, data });
const rowToSession = (r) => ({ ...r.data, id: r.id });

const chunks = (list, n = 500) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

async function selectAll(table) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase().from(table).select('*').range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

// ---- Data from the old browser-only version -----------------------------------
export function readLocalData() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const d = { ...EMPTY, ...JSON.parse(raw) };
    const notes = Object.entries(d.notes || {}).filter(([, t]) => t?.trim());
    return d.trades.length || d.sessions.length || notes.length ? d : null;
  } catch {
    return null;
  }
}
const importedFlag = (userId) => `${LOCAL_KEY}:imported:${userId}`;

// ---- Hook --------------------------------------------------------------------
export function useStore(user) {
  const [state, setState] = useState({ ...EMPTY, loading: true, error: null });
  const ref = useRef(state);
  ref.current = state;
  const noteTimers = useRef({});

  const fail = useCallback((err) => {
    console.error(err);
    setState((s) => ({ ...s, error: err?.message || String(err) }));
  }, []);

  /** Run a Supabase request in the background and surface any error. */
  const save = useCallback((promiseLike) => {
    Promise.resolve(promiseLike).then((r) => r?.error && fail(r.error)).catch(fail);
  }, [fail]);

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const [trades, notes, sessions] = await Promise.all([selectAll('trades'), selectAll('notes'), selectAll('sessions')]);
      setState({
        trades: trades.map(rowToTrade),
        notes: Object.fromEntries(notes.map((n) => [n.date, n.text])),
        sessions: sessions.map(rowToSession),
        loading: false,
        error: null,
      });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: `Could not load your data: ${e.message}` }));
    }
  }, []);

  useEffect(() => { reload(); }, [reload, user.id]);

  const upsertTrade = useCallback((trade) => {
    setState((s) => {
      const i = s.trades.findIndex((t) => t.id === trade.id);
      const trades = [...s.trades];
      if (i >= 0) trades[i] = trade;
      else trades.push(trade);
      return { ...s, trades };
    });
    save(supabase().from('trades').upsert(tradeToRow(trade)));
  }, [save]);

  const deleteTrade = useCallback((id) => {
    setState((s) => ({ ...s, trades: s.trades.filter((t) => t.id !== id) }));
    save(supabase().from('trades').delete().eq('id', id));
  }, [save]);

  const addTrades = useCallback((list) => {
    if (!list.length) return;
    setState((s) => ({ ...s, trades: [...s.trades, ...list] }));
    save((async () => {
      for (const part of chunks(list)) {
        const { error } = await supabase().from('trades').upsert(part.map(tradeToRow));
        if (error) throw error;
      }
    })());
  }, [save]);

  /** Journal notes are saved half a second after you stop typing. Empty notes are deleted. */
  const setNote = useCallback((date, text) => {
    setState((s) => ({ ...s, notes: { ...s.notes, [date]: text } }));
    clearTimeout(noteTimers.current[date]);
    noteTimers.current[date] = setTimeout(() => {
      save(text.trim()
        ? supabase().from('notes').upsert({ date, text })
        : supabase().from('notes').delete().eq('date', date));
    }, 500);
  }, [save]);

  /** Insert or patch a backtest session. */
  const saveSession = useCallback((patch) => {
    const existing = ref.current.sessions.find((x) => x.id === patch.id);
    const merged = existing ? { ...existing, ...patch } : patch;
    setState((s) => {
      const i = s.sessions.findIndex((x) => x.id === patch.id);
      const sessions = [...s.sessions];
      if (i >= 0) sessions[i] = merged;
      else sessions.push(merged);
      return { ...s, sessions };
    });
    save(supabase().from('sessions').upsert(sessionToRow(merged)));
  }, [save]);

  /** Delete a session and the backtest trades taken in it. */
  const deleteSession = useCallback((id) => {
    setState((s) => ({
      ...s,
      sessions: s.sessions.filter((x) => x.id !== id),
      trades: s.trades.filter((t) => t.sessionId !== id),
    }));
    save((async () => {
      const a = await supabase().from('trades').delete().eq('session_id', id);
      if (a.error) throw a.error;
      const b = await supabase().from('sessions').delete().eq('id', id);
      if (b.error) throw b.error;
    })());
  }, [save]);

  /** Delete everything this user has. */
  const clearAll = useCallback(() => {
    setState((s) => ({ ...s, ...EMPTY }));
    save((async () => {
      for (const [table, col] of [['trades', 'id'], ['notes', 'date'], ['sessions', 'id']]) {
        const { error } = await supabase().from(table).delete().not(col, 'is', null);
        if (error) throw error;
      }
    })());
  }, [save]);

  /** Copy data from the old browser-only version into this account. */
  const importLocal = useCallback(async () => {
    const local = readLocalData();
    if (!local) return 0;
    try {
      for (const part of chunks(local.trades)) {
        const { error } = await supabase().from('trades').upsert(part.map(tradeToRow));
        if (error) throw error;
      }
      const notes = Object.entries(local.notes).filter(([, t]) => t?.trim()).map(([date, text]) => ({ date, text }));
      if (notes.length) {
        const { error } = await supabase().from('notes').upsert(notes);
        if (error) throw error;
      }
      if (local.sessions.length) {
        const { error } = await supabase().from('sessions').upsert(local.sessions.map(sessionToRow));
        if (error) throw error;
      }
      localStorage.setItem(importedFlag(user.id), '1');
      await reload();
      return local.trades.length;
    } catch (e) {
      fail(e);
      return 0;
    }
  }, [user.id, reload, fail]);

  const localPending = !localStorage.getItem(importedFlag(user.id)) && readLocalData();
  const dismissLocal = useCallback(() => {
    localStorage.setItem(importedFlag(user.id), 'dismissed');
    setState((s) => ({ ...s }));
  }, [user.id]);
  const clearError = useCallback(() => setState((s) => ({ ...s, error: null })), []);

  return {
    ...state, localPending, importLocal, dismissLocal, clearError, reload,
    upsertTrade, deleteTrade, addTrades, setNote, saveSession, deleteSession, clearAll,
  };
}
