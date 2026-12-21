import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const codeOk = (c) => /^\d{6}$/.test(c);

/** Shown after the password when the account has an authenticator: asks for the 6-digit code. */
export function MfaChallenge() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const mfa = supabase().auth.mfa;
    const { data } = await mfa.listFactors();
    const factor = data?.totp?.find((f) => f.status === 'verified');
    const { error } = factor
      ? await mfa.challengeAndVerify({ factorId: factor.id, code })
      : { error: new Error('No authenticator found for this account.') };
    setBusy(false);
    if (error) setMsg(error.message.includes('Invalid') ? 'Wrong code. Try the current one from your app.' : error.message);
  };

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <div className="brand login-brand"><span className="logo">T</span> Tradebook</div>
        <h2>Two-factor login</h2>
        <p className="small muted">Enter the 6-digit code from your authenticator app.</p>
        <label>Code
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </label>
        {msg && <p className="small neg">{msg}</p>}
        <button className="btn primary block" disabled={!codeOk(code) || busy}>{busy ? '…' : 'Verify'}</button>
        <button type="button" className="link" onClick={() => supabase().auth.signOut()}>Log out</button>
      </form>
    </div>
  );
}

/** Settings card: turn the authenticator on or off. */
export function TwoFactorSettings() {
  const [factors, setFactors] = useState(null);
  const [enroll, setEnroll] = useState(null); // { id, qr, secret }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = async () => {
    const { data } = await supabase().auth.mfa.listFactors();
    setFactors((data?.totp || []).filter((f) => f.status === 'verified'));
  };
  useEffect(() => { load(); }, []);

  const start = async () => {
    setBusy(true);
    setMsg(null);
    const mfa = supabase().auth.mfa;
    // Drop half-finished enrolments from earlier attempts.
    const { data: all } = await mfa.listFactors();
    for (const f of all?.all || []) if (f.status !== 'verified') await mfa.unenroll({ factorId: f.id });
    const { data, error } = await mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error) return setMsg({ text: error.message });
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };

  const confirmCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase().auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    setBusy(false);
    if (error) return setMsg({ text: 'Wrong code. Use the current one from your app.' });
    setEnroll(null);
    setCode('');
    setMsg({ ok: true, text: 'Two-factor login is on. You will need a code from your app every time you log in.' });
    load();
  };

  const turnOff = async (id) => {
    if (!confirm('Turn off two-factor login? Your account will then be protected by the password only.')) return;
    const { error } = await supabase().auth.mfa.unenroll({ factorId: id });
    if (error) return setMsg({ text: error.message });
    setMsg({ ok: true, text: 'Two-factor login is off.' });
    load();
  };

  return (
    <section className="card">
      <h3>Two-factor login</h3>
      {factors === null && <p className="muted small">Loading…</p>}
      {factors?.length > 0 && !enroll && (
        <>
          <p className="small"><span className="pos">On.</span> Logging in needs your password and a code from your authenticator app.</p>
          {factors.map((f) => (
            <div key={f.id} className="kv"><span>{f.friendly_name || 'Authenticator'}</span>
              <button className="link danger" onClick={() => turnOff(f.id)}>Turn off</button></div>
          ))}
        </>
      )}
      {factors?.length === 0 && !enroll && (
        <>
          <p className="small muted">Protects your account even if someone learns your password. Works with any authenticator app (e.g. Google Authenticator, 1Password, Aegis).</p>
          <button className="btn primary" onClick={start} disabled={busy}>Turn on two-factor login</button>
        </>
      )}
      {enroll && (
        <form onSubmit={confirmCode}>
          <p className="small">1. Scan this code with your authenticator app.</p>
          <img className="mfa-qr" src={enroll.qr} alt="QR code for your authenticator app" />
          <p className="small muted">Can't scan? Enter this key by hand: <code className="mfa-secret">{enroll.secret}</code></p>
          <div className="grid-form tight">
            <label className="span2">2. Enter the 6-digit code it shows
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
          <div className="row">
            <button className="btn primary" disabled={!codeOk(code) || busy}>Confirm</button>
            <button type="button" className="link" onClick={() => setEnroll(null)}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <p className={`small ${msg.ok ? 'pos' : 'neg'}`}>{msg.text}</p>}
    </section>
  );
}
