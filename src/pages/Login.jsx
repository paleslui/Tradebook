import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { passwordProblem } from './Settings.jsx';

/**
 * mode: 'signin' | 'signup' | 'reset' | 'newPassword'
 * 'newPassword' is shown after the user follows a password-reset link.
 */
export default function Login({ initialMode = 'signin', onDone }) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }

  const go = (m) => { setMode(m); setMsg(null); };
  const redirectTo = window.location.origin;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const auth = supabase().auth;
    try {
      if (mode === 'signin') {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if ((mode === 'signup' || mode === 'newPassword') && passwordProblem(password)) {
        throw new Error(passwordProblem(password));
      } else if (mode === 'signup') {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: 'Check your inbox and click the link to confirm your email, then log in.' });
      } else if (mode === 'reset') {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        setMsg({ ok: true, text: 'If that email has an account, a reset link is on its way.' });
      } else if (mode === 'newPassword') {
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        onDone?.();
      }
    } catch (err) {
      setMsg({ text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const titles = { signin: 'Log in', signup: 'Create account', reset: 'Reset password', newPassword: 'Choose a new password' };
  const buttons = { signin: 'Log in', signup: 'Create account', reset: 'Send reset link', newPassword: 'Save password' };

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <div className="brand login-brand"><span className="logo">T</span> Tradebook</div>
        <h2>{titles[mode]}</h2>

        {mode !== 'newPassword' && (
          <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        )}
        {mode !== 'reset' && (
          <label>{mode === 'newPassword' ? 'New password' : 'Password'}
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              minLength={mode === 'signin' ? undefined : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
        )}

        {(mode === 'signup' || mode === 'newPassword') && (
          <p className="small muted">At least 8 characters, with upper case, lower case and a digit.</p>
        )}
        {msg && <p className={`small ${msg.ok ? 'pos' : 'neg'}`}>{msg.text}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? '…' : buttons[mode]}</button>

        <div className="login-links small">
          {mode === 'signin' && (
            <>
              <span className="muted">New accounts are closed for now.</span>
              <button type="button" className="link" onClick={() => go('reset')}>Forgot password?</button>
            </>
          )}
          {(mode === 'signup' || mode === 'reset') && (
            <button type="button" className="link" onClick={() => go('signin')}>Back to log in</button>
          )}
        </div>

        {mode === 'signin' && (
          <a className="btn block demo-link" href="/demo">Try the demo, no account needed</a>
        )}
      </form>
    </div>
  );
}
