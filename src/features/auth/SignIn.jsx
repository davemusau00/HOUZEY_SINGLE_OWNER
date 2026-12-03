import { useEffect, useRef, useState } from 'react';
import { Brand, Button } from '../../components.jsx';
import { sendJSON } from '../../lib/api.mjs';
import { useOnline } from '../../lib/useResource.js';
import { kenyaPhone } from '../../../shared/phone.mjs';

const headings = {
  login: 'Sign in to HOUZEY',
  request: 'Request a password reset',
  activation: 'Set up your account',
  reset: 'Set a new password',
};

function PhoneField({ value, setValue, describedBy }) {
  return <label className="pilot-field"><span>Mobile phone number</span>
    <input type="tel" name="phone" autoComplete="username" inputMode="tel" maxLength={32} placeholder="07XX XXX XXX"
      value={value} onChange={event => setValue(event.target.value)} aria-describedby={describedBy} required />
  </label>;
}

export function PasswordField({ name = 'password', label = 'Password', purpose = 'current-password', visible = false }) {
  return <label className="pilot-field"><span>{label}</span>
    <input type={visible ? 'text' : 'password'} name={name} autoComplete={purpose} maxLength={256}
      minLength={purpose === 'new-password' ? 15 : undefined} required />
  </label>;
}

export default function SignIn({ mode, setup, error: connectionError, loading, retry, signedIn, sessionEnded, sessionMessage }) {
  const query = new URLSearchParams(location.search);
  const link = query.get('access');
  const linkKind = ['activation','reset'].includes(link) ? link : null;
  const [screen, setScreen] = useState(linkKind ?? 'login');
  const [phone, setPhone] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(sessionMessage || '');
  const online = useOnline();
  const titleRef = useRef(null);
  const inFlight = useRef(false);
  const settingPassword = ['reset','activation'].includes(screen);

  useEffect(() => { if (screen !== 'login') titleRef.current?.focus(); }, [screen]);
  useEffect(() => { if (sessionMessage) setNotice(sessionMessage); }, [sessionMessage]);

  function pick(next) {
    if (settingPassword && next !== screen) history.replaceState(null, '', '/');
    setScreen(next);
    setError('');
    setNotice('');
    setShow(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    if (!settingPassword && !kenyaPhone(input.phone)) { setError('Enter a Kenyan mobile number starting with 07, 01 or +254.'); return; }
    if (settingPassword && input.password !== input.confirmation) { setError('The passwords do not match.'); return; }
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (screen === 'request') {
        const response = await sendJSON('/auth/request-reset', { phone: input.phone });
        setNotice(response.message + ' Contact your property team through your usual number if you need to follow up.');
      } else if (settingPassword) {
        await sendJSON('/auth/redeem', { kind: screen, token: location.hash.slice(1), password: input.password, confirmation: input.confirmation });
        form.reset();
        pick('login');
        sessionEnded(screen === 'activation' ? 'Your account is ready. Sign in with your phone number and new password.' :
          'Password updated. Sign in with your new password.');
      } else {
        await sendJSON('/auth/login', { phone: input.phone, password: input.password, shared: input.shared === 'on' });
        form.reset();
        signedIn();
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <div className="pilot-app auth-shell">
    <header className="auth-brand"><a className="pilot-brand" href="/" aria-label="HOUZEY ERP home"><Brand /></a></header>
    <main className="card auth-card stack" aria-busy={loading || busy}>
      <h1 ref={titleRef} tabIndex={-1}>{headings[screen]}</h1>
      {loading ? <p className="muted" role="status">Checking your session…</p> : connectionError ? <>
        <p className="pilot-error" role="alert">{connectionError}</p><Button onClick={retry}>Try again</Button>
      </> : mode === 'platform' ? <a className="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Sign in to this private Site</a> : <>
        {!online && <p role="status" className="pilot-info">Reconnect to sign in or request a reset.</p>}
        {setup && !settingPassword && <p className="pilot-info">The workspace administrator must create the first owner account before anyone can sign in.</p>}
        {screen === 'request' && <p className="muted">Your owner or technical administrator reviews the request and shares a reset link after confirming your identity.</p>}
        {settingPassword && <p className="muted">Use at least 15 characters. A few unrelated words or a password manager work well.</p>}
        <form key={screen} className="stack" onSubmit={submit}>
          {!settingPassword && <PhoneField value={phone} setValue={setPhone} describedBy={error ? 'auth-error' : undefined} />}
          {screen !== 'request' && <>
            <PasswordField label={settingPassword ? 'New password' : 'Password'} purpose={settingPassword ? 'new-password' : 'current-password'} visible={show} />
            {settingPassword && <PasswordField name="confirmation" label="Confirm new password" purpose="new-password" visible={show} />}
            <label className="pilot-check"><input type="checkbox" checked={show} onChange={event => setShow(event.target.checked)} />Show password</label>
          </>}
          {screen === 'login' && <label className="pilot-check"><input type="checkbox" name="shared" />This is a shared device</label>}
          {error && <p className="pilot-error" id="auth-error" role="alert">{error}</p>}
          {notice && <p className="pilot-info" role="status">{notice}</p>}
          <Button type="submit" tone="primary" disabled={busy || !online}>{busy ? 'Please wait…' :
            screen === 'login' ? 'Sign in' : screen === 'request' ? 'Send reset request' : 'Save password'}</Button>
        </form>
        {screen === 'login' ? <button type="button" className="text-link auth-swap" disabled={busy} onClick={() => pick('request')}>Forgot password?</button>
          : <button type="button" className="text-link auth-swap" disabled={busy} onClick={() => pick('login')}>Back to sign in</button>}
      </>}
    </main>
  </div>;
}
