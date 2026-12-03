import { useEffect, useRef, useState } from 'react';
import { Button, Tag } from '../../components.jsx';
import { sendJSON } from '../../lib/api.mjs';
import { useResource } from '../../lib/useResource.js';
import { CommandForm, Field, Note, Panel, Reveal, Select } from '../operations/forms.jsx';
import { PasswordField } from './SignIn.jsx';

const roleLabel = { owner: 'Workspace owner', tech: 'Technical administrator', member: 'Property member' };
const accountState = { active: 'Active', invited: 'Invited', suspended: 'Suspended' };
const dateTime = value => new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

const auditLabels = {
  'push-enabled': 'Message push enabled', 'push-disabled': 'Message push disabled',
  'account-invited': 'Account invited', 'activation-replaced': 'Activation link replaced', 'account-activated': 'Account activated',
  'reset-approved': 'Password reset approved', 'reset-declined': 'Password reset declined or cancelled', 'password-reset': 'Password reset completed',
  'password-changed': 'Password changed', 'sessions-revoked': 'All sessions signed out', 'change-phone': 'Phone number changed',
  suspend: 'Account suspended', restore: 'Account restored',
};

export function SessionList({ sessionEnded, onPending }) {
  const [busy, setBusy] = useState(false);
  const model = useResource('/auth/sessions');
  return <div className="stack-tight">
    {model.loading && <p className="muted" role="status">Reading sessions…</p>}
    {model.error && <p className="pilot-error" role="alert">{model.error.message}</p>}
    {model.value?.length > 0 && <ul className="pilot-audit">{model.value.map((row, index) => <li key={row.createdAt + '-' + index}>
      <div><strong>{row.current ? 'This session' : 'Other session'}</strong>
        <small>Signed in {dateTime(row.createdAt)} EAT · Expires {dateTime(row.expiresAt)} EAT</small></div>
    </li>)}</ul>}
    <CommandForm label="Sign out everywhere" busy={busy} run={async input => {
      setBusy(true); onPending?.(true);
      try { await sendJSON('/auth/logout-all', input); sessionEnded('You are signed out on all devices.'); return true; }
      finally { setBusy(false); onPending?.(false); }
    }}>
      <PasswordField name="currentPassword" label="Confirm your current password" />
    </CommandForm>
  </div>;
}

function CopyLink({ link, dismiss }) {
  const [copied, setCopied] = useState(false);
  const input = useRef(null);
  const url = new URL('/', location.origin);
  url.searchParams.set('access', link.kind);
  url.hash = link.token;
  return <section className="pilot-info account-link stack-tight" aria-label={link.kind === 'reset' ? 'Password reset link' : 'Account activation link'}>
    <p><strong>{link.kind === 'reset' ? 'Password reset link' : 'Account activation link'}</strong> · Expires {dateTime(link.expiresAt)} EAT</p>
    <Field label="One-time link" value={url.href} readOnly ref={input} onFocus={event => event.currentTarget.select()} />
    <p>Share it privately with the verified account holder.</p>
    <div className="inline">
      <Button icon="copy" onClick={async () => {
        try { await navigator.clipboard.writeText(url.href); setCopied(true); }
        catch { input.current?.select(); }
      }}>{copied ? 'Copied' : 'Copy link'}</Button>
      <Button tone="ghost" onClick={dismiss}>Hide link</Button>
    </div>
  </section>;
}

function ResetDecision({ row, target, run, busy }) {
  const [decision, setDecision] = useState(row.status === 'requested' ? 'approve' : 'decline');
  const canApprove = row.status === 'requested' && decision === 'approve';
  return <details id={'account-reset-' + row.id} tabIndex={-1} className="pilot-disclosure ops-record account-row" open={target === row.id || undefined}>
    <summary><span><strong>{row.name}</strong><small>{row.phone} · {roleLabel[row.role]}</small></span>
      <Tag tone={row.status === 'requested' ? 'amber' : 'blue'}>{row.status === 'requested' ? 'Awaiting review' : 'Reset link issued'}</Tag></summary>
    <div className="stack-tight">
      <p>Requested {dateTime(row.at)} EAT. {row.status === 'issued' ? 'Link expires ' : 'Request expires '}{dateTime(row.expiresAt)} EAT.</p>
      {row.note && <p className="muted">{row.note}</p>}
      <CommandForm label={canApprove ? 'Approve and create reset link' : row.status === 'issued' ? 'Cancel reset link' : 'Decline request'} busy={busy}
        run={input => run('/auth/admin/resets/' + row.id, { ...input, decision, confirmed: input.confirmed === 'on' }, canApprove ? 'reset' : null,
          canApprove ? 'Reset approved.' : 'Reset request closed.')}>
        {row.status === 'requested' && <Select label="Decision" value={decision} placeholder={null} items={[[ 'approve', 'Approve reset' ], [ 'decline', 'Decline request' ]]}
          onChange={event => setDecision(event.target.value)} />}
        <Note label={canApprove ? 'How did you verify the account holder?' : 'Reason'} maxLength={240} />
        {canApprove && <label className="pilot-check"><input type="checkbox" name="confirmed" required />I checked their identity using a contact already on file.</label>}
        <PasswordField name="currentPassword" label="Your current password" />
      </CommandForm>
    </div>
  </details>;
}

function AccountRecord({ row, run, busy }) {
  const [action, setAction] = useState('change-phone');
  const endpoint = '/auth/admin/accounts/' + encodeURIComponent(row.id);
  const choices = [['change-phone', 'Change verified phone number']];
  if (row.authority !== 'owner' && row.status !== 'invited') choices.push(row.status === 'active' ? ['suspend','Suspend sign-in'] : ['restore','Restore sign-in']);
  return <details className="pilot-disclosure ops-record account-row">
    <summary><span><strong>{row.name}</strong><small>{row.phone} · {roleLabel[row.authority]}</small></span>
      <Tag tone={row.status === 'active' ? 'green' : 'amber'}>{accountState[row.status]}</Tag></summary>
    <div className="stack">
      {row.status === 'invited' && row.activationExpires && <p className="muted">Latest activation link expires {dateTime(row.activationExpires)} EAT.</p>}
      {row.canRecover && row.status === 'invited' && <Reveal label="Replace activation link">
        <CommandForm label="Create replacement link" busy={busy} run={input => run(endpoint + '/activation', input, 'activation', 'Activation link replaced.')}>
          <PasswordField name="currentPassword" label="Your current password" />
        </CommandForm>
      </Reveal>}
      {row.canRecover && <Reveal label="Manage account">
        <CommandForm label="Save account change" busy={busy}
          run={async input => {
            const ok = await run(endpoint + '/details', { ...input, action }, null, 'Account updated.');
            if (ok) setAction('change-phone');
            return ok;
          }}>
          <Select label="Account action" value={action} placeholder={null} items={choices} onChange={event => setAction(event.target.value)} />
          {action === 'change-phone' && <Field name="phone" label="New verified phone number" type="tel" inputMode="tel" autoComplete="off" maxLength={32} />}
          <Note label="Reason and verification reference" maxLength={240} />
          <PasswordField name="currentPassword" label="Your current password" />
        </CommandForm>
      </Reveal>}
    </div>
  </details>;
}

export default function Accounts({ account, target, updated, refreshAlerts, help }) {
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [link, setLink] = useState(null);
  const action = useRef(false);
  const { value, error, loading } = useResource('/auth/admin', revision + updated, { retain: true });
  const targetVisible = value?.requests.some(row => row.id === target);
  useEffect(() => {
    if (!targetVisible) return;
    const frame = requestAnimationFrame(() => {
      const selected = document.getElementById('account-reset-' + target);
      selected?.scrollIntoView({ block: 'nearest' });
      selected?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, targetVisible]);

  async function run(path, input, kind, message) {
    if (action.current) return false;
    action.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const reply = await sendJSON(path, input);
      setLink(kind ? { ...reply, kind } : null);
      setFeedback(message);
      setRevision(current => current + 1);
      refreshAlerts();
      return true;
    } finally { action.current = false; setBusy(false); }
  }

  const normalized = query.trim().toLowerCase();
  return <div className="stack">
    <header className="pilot-book-head"><div><h1>Login accounts</h1><p>Invite people, review password requests and manage sign-in access.</p></div></header>
    {error && <p className="pilot-error" role="alert">{error.message}</p>}
    {loading && !value && <p className="muted" role="status">Loading accounts…</p>}
    {feedback && <p className="pilot-info" role="status">{feedback}</p>}
    {link && <CopyLink key={link.token} link={link} dismiss={() => setLink(null)} />}
    {value && <>
      <Panel title="Password reset requests" id="pilot-password-recovery"
        action={<Button tone="ghost" icon="help" onClick={() => help('password-recovery', 'password-recovery')}>Recovery guide</Button>}>
        {target && !targetVisible && <p className="muted">This request has already been handled or has expired.</p>}
        {value.requests.length === 0 && <p className="muted">No open password reset requests.</p>}
        {value.requests.map(row => <ResetDecision key={row.id + row.status} row={row} target={target} run={run} busy={busy} />)}
      </Panel>
      <Panel title="People" subtitle="Assign staff, tenant and owner portal roles from the property’s Settings.">
        <Reveal label="Invite an account">
          <CommandForm label="Create activation link" busy={busy} run={input => run('/auth/admin/invite', input, 'activation', 'Account invitation created.')}>
            <div className="pilot-form-grid">
              <Field name="name" label="Full name" maxLength={90} autoComplete="off" />
              <Field name="phone" label="Verified mobile phone number" type="tel" inputMode="tel" autoComplete="off" maxLength={32} />
            </div>
            {account.authority === 'owner' && <Select name="authority" label="Login authority" placeholder={null}
              items={[[ 'member', roleLabel.member ], [ 'tech', roleLabel.tech ]]} />}
            {value.legacy.length > 0 && <Select name="legacySubject" label="Link an existing identity" placeholder="Create a new identity" required={false}
              items={value.legacy.map(row => [row.subject, row.name + (row.name === row.subject ? '' : ' · ' + row.subject)])} />}
            <PasswordField name="currentPassword" label="Your current password" />
          </CommandForm>
        </Reveal>
        <Field label="Find by name or phone" value={query} onChange={event => setQuery(event.target.value)} required={false} />
        {value.accounts.filter(row => (row.name + ' ' + row.phone).toLowerCase().includes(normalized)).map(row =>
          <AccountRecord key={row.id + ':' + row.status + ':' + row.phone} row={row} run={run} busy={busy} />)}
        {normalized && !value.accounts.some(row => (row.name + ' ' + row.phone).toLowerCase().includes(normalized)) &&
          <p className="muted">No accounts match this search.</p>}
      </Panel>
      {value.audit.length > 0 && <Panel title="Recent account activity">
        <ol className="pilot-audit">{value.audit.map(row => <li key={row.id}><div><strong>{auditLabels[row.action]} · {row.name}</strong>
          <small>{dateTime(row.at)} EAT{row.actor ? ' · ' + row.actor : ''}</small>{row.detail && <small>{row.detail}</small>}</div></li>)}</ol>
      </Panel>}
    </>}
  </div>;
}
