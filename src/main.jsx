import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DemoApp, LiveApp } from './App.jsx';
import { initSupabase, supabase } from './lib/supabase.js';
import Login from './pages/Login.jsx';
import { MfaChallenge } from './pages/TwoFactor.jsx';
import './styles.css';

/** Loads the Supabase config, then shows the login screen or the app. */
function Root() {
  const [state, setState] = useState({ status: 'loading' }); // loading | error | ready
  const [session, setSession] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(null); // null = not checked yet

  useEffect(() => {
    let sub;
    initSupabase()
      .then(async (sb) => {
        const { data } = await sb.auth.getSession();
        setSession(data.session);
        sub = sb.auth.onAuthStateChange((event, s) => {
          setSession(s);
          if (event === 'PASSWORD_RECOVERY') setRecovering(true);
        }).data.subscription;
        setState({ status: 'ready' });
      })
      .catch((e) => setState({ status: 'error', message: e.message }));
    return () => sub?.unsubscribe();
  }, []);

  // Accounts with an authenticator must pass the second factor before the app (and the database) opens.
  useEffect(() => {
    if (!session) return setNeedsMfa(false);
    supabase().auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) =>
      setNeedsMfa(data?.nextLevel === 'aal2' && data?.currentLevel !== 'aal2'));
  }, [session]);

  if (state.status === 'loading') return <div className="login-wrap muted">Loading…</div>;
  if (state.status === 'error') return <div className="login-wrap"><div className="card notice neg">{state.message}</div></div>;
  if (recovering) return <Login initialMode="newPassword" onDone={() => setRecovering(false)} />;
  if (!session) return <Login />;
  if (needsMfa === null) return <div className="login-wrap muted">Loading…</div>;
  if (needsMfa) return <MfaChallenge />;
  return <LiveApp user={session.user} />;
}

/** /demo runs without login and without any backend; everything else needs an account. */
const isDemo = window.location.pathname.replace(/\/+$/, '') === '/demo';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isDemo ? <DemoApp /> : <Root />}
  </React.StrictMode>
);
