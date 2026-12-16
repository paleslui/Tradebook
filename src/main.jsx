import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initSupabase } from './lib/supabase.js';
import Login from './pages/Login.jsx';
import './styles.css';

/** Loads the Supabase config, then shows the login screen or the app. */
function Root() {
  const [state, setState] = useState({ status: 'loading' }); // loading | error | ready
  const [session, setSession] = useState(null);
  const [recovering, setRecovering] = useState(false);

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

  if (state.status === 'loading') return <div className="login-wrap muted">Loading…</div>;
  if (state.status === 'error') return <div className="login-wrap"><div className="card notice neg">{state.message}</div></div>;
  if (recovering) return <Login initialMode="newPassword" onDone={() => setRecovering(false)} />;
  if (!session) return <Login />;
  return <App user={session.user} />;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
