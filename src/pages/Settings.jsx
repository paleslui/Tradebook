import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { TwoFactorSettings } from './TwoFactor.jsx';

export default function Settings({ user }) {
  return (
    <div className="page settings">
      <h1>Settings</h1>
      <section className="card">
        <h3>Account</h3>
        <div className="kv"><span>Email</span><strong>{user.email}</strong></div>
        <div className="kv"><span>Member since</span><strong>{new Date(user.created_at).toLocaleDateString('en-GB')}</strong></div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => supabase().auth.signOut()}>Log out</button>
        </div>
      </section>
      <TwoFactorSettings />
      <ChangePassword email={user.email} />
    </div>
  );
}

/** Same rule as the Supabase Auth setting: at least 8 characters with lower case, upper case and a digit. */
export const passwordProblem = (pw) =>
  pw.length < 8 ? 'At least 8 characters.'
    : !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw) ? 'Use upper case, lower case and at least one digit.'
      : null;

function ChangePassword({ email }) {
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }

  const problem = pw ? passwordProblem(pw) : null;
  const mismatch = pw2.length > 0 && pw !== pw2;
  const valid = current && pw && !passwordProblem(pw) && pw === pw2;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setMsg(null);
    // Re-check the current password first, so an open session alone can't change it.
    const check = await supabase().auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setBusy(false);
      setMsg({ text: 'Current password is wrong.' });
      return;
    }
    const { error } = await supabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      setMsg({ text: error.message });
    } else {
      setCurrent('');
      setPw('');
      setPw2('');
      setMsg({ ok: true, text: 'Password changed. Use the new one next time you log in.' });
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h3>Change password</h3>
      <div className="grid-form tight">
        <label className="span2">Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label>New password
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        <label>Repeat new password
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </label>
      </div>
      {problem && <p className="small neg">{problem}</p>}
      {mismatch && <p className="small neg">The two passwords don't match.</p>}
      {msg && <p className={`small ${msg.ok ? 'pos' : 'neg'}`}>{msg.text}</p>}
      <button className="btn primary" disabled={!valid || busy}>{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}
