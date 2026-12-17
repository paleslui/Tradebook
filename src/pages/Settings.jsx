import { useState } from 'react';
import { supabase } from '../lib/supabase.js';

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
      <ChangePassword />
    </div>
  );
}

function ChangePassword() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }

  const tooShort = pw.length > 0 && pw.length < 8;
  const mismatch = pw2.length > 0 && pw !== pw2;
  const valid = pw.length >= 8 && pw === pw2;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      setMsg({ text: error.message });
    } else {
      setPw('');
      setPw2('');
      setMsg({ ok: true, text: 'Password changed. Use the new one next time you log in.' });
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h3>Change password</h3>
      <div className="grid-form tight">
        <label>New password
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        <label>Repeat new password
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </label>
      </div>
      {tooShort && <p className="small neg">At least 8 characters.</p>}
      {mismatch && <p className="small neg">The two passwords don't match.</p>}
      {msg && <p className={`small ${msg.ok ? 'pos' : 'neg'}`}>{msg.text}</p>}
      <button className="btn primary" disabled={!valid || busy}>{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}
