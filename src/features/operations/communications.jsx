import { useState } from 'react';
import { ReceiptActions } from '../documents.jsx';
import { Button, Icon, Modal, TabBar } from '../../components.jsx';
import { roles, walkRoles } from '../../../shared/operations.mjs';
import { dayLabel, kes } from '../../lib/format.mjs';
import { Amount, CommandForm, Field, leaseOptions, Note, Panel, Reveal, Select, Status, Timeline, unitOptions } from './forms.jsx';

export function Inbox({ model, send, busy, target, select, t = value => value }) {
  const [open, setOpen] = useState(false);
  const selected = target ? model.threads.find(thread => thread.id === target) : null;
  const people = model.people.filter(person => person.subject !== model.subject);
  return <Panel title={t('Team inbox')} subtitle={t('Start a conversation with a colleague or the property team.')}
    action={<Button icon="plus" disabled={!people.length} onClick={() => setOpen(true)}>{t('New message')}</Button>}>
    {people.length === 0 && <p className="muted">{t('Invite a team member to start a conversation.')}</p>}
    <div className={'ops-inbox' + (selected ? ' has-thread' : '')}>
      <div className="ops-thread-list" aria-label={t('Conversations')}>
        {model.threads.map(thread => <button className="ops-thread-button" key={thread.id} type="button" aria-pressed={selected?.id === thread.id}
          onClick={() => select(thread.id, thread.unread)}>
          <span><strong>{thread.title}</strong><small>{thread.messages.at(-1).by} · {dayLabel(thread.updated)}</small></span>
          {thread.unread && <span className="ops-unread" aria-label={t('Unread')} />}
        </button>)}
        {!model.threads.length && <p className="muted">{t('No conversations yet.')}</p>}
      </div>
      {selected && <div className="ops-thread stack" id={selected.id} tabIndex={-1}>
        <div className="ops-thread-heading"><Button className="ops-conversations" icon="left" tone="ghost" onClick={() => select(null)}>{t('Conversations')}</Button>
          <h3>{selected.title}</h3></div>
        <ol className="ops-thread-messages">{selected.messages.map(row => <li className={row.mine ? 'own' : ''} key={row.id}>
          <strong>{row.by}</strong><p>{row.body}</p><small>{dayLabel(row.at)}</small></li>)}</ol>
        <CommandForm key={selected.id} label={t('Reply')} busy={busy} run={input => send('thread-reply', { ...input, id: selected.id })}>
          <Note name="body" label={t('Your reply')} maxLength={1000} />
        </CommandForm>
      </div>}
      {!selected && model.threads.length > 0 && <p className="muted ops-thread-empty">{t('Choose a conversation to read and reply.')}</p>}
    </div>
    {open && <Modal title={t('New message')} icon="message" onClose={() => setOpen(false)}>
      <CommandForm label={t('Send message')} busy={busy} run={async input => {
        const result = await send('thread-create', input);
        if (result) { setOpen(false); select(result.target); }
        return result;
      }}>
        <Select name="to" label={t('To')} items={[[ 'team', t('Property team')], ...people.map(row => [row.subject, row.name])]} />
        <Field name="title" label={t('Subject')} maxLength={120} />
        <Note name="body" label={t('Message')} maxLength={1000} />
      </CommandForm>
    </Modal>}
  </Panel>;
}

function Notices({ model, send, busy, target }) {
  const [locale, setLocale] = useState('en');
  const [template, setTemplate] = useState('none');
  const samples = {
    rent: { en: ['Rent reminder', 'Please check your latest bill and use the collection reference shown in your HOUZEY account.'],
      sw: ['Kumbusho la kodi', 'Tafadhali angalia bili yako ya karibuni na utumie kumbukumbu ya malipo iliyo kwenye akaunti yako ya HOUZEY.'] },
    inspection: { en: ['Inspection notice', 'Please contact the property team to confirm the date and time of the inspection.'],
      sw: ['Taarifa ya ukaguzi', 'Tafadhali wasiliana na timu ya jengo kuthibitisha tarehe na saa ya ukaguzi.'] },
  };
  const [title, body] = samples[template]?.[locale] ?? ['', ''];
  return <Panel title="Tenant notices" subtitle="Draft a notice and deliver it to the tenant’s HOUZEY account.">
    <Reveal label="Prepare a tenant notice" id="new-notice"><CommandForm label="Save notice draft" busy={busy} run={input => send('notice-draft', input)}>
      <Select name="tenancy" label="Tenant" items={leaseOptions(model.tenancies)} />
      <div className="pilot-form-grid">
        <Select name="locale" label="Language" items={[[ 'en', 'English'], ['sw', 'Kiswahili']]} placeholder={null} value={locale} onChange={event => setLocale(event.target.value)} />
        <Select label="Template" items={[[ 'none', 'Custom notice'], ['rent', 'Rent reminder'], ['inspection', 'Inspection']]} placeholder={null} value={template}
          onChange={event => setTemplate(event.target.value)} />
      </div>
      <Field key={'title-' + locale + template} name="title" label="Subject" maxLength={120} defaultValue={title} />
      <Note key={'body-' + locale + template} name="body" label="Message" maxLength={1000} defaultValue={body} />
    </CommandForm></Reveal>
    {[...model.deliveries].reverse().map(row => <details className="pilot-disclosure ops-record" id={row.id} key={row.id} open={target === row.id || undefined}>
      <summary><span><strong>{row.title}</strong> · {model.tenancies.find(lease => lease.id === row.tenancy)?.name}</span><Status state={row.status} /></summary>
      <div className="stack-tight"><p>{row.body}</p><p className="muted">{row.locale === 'sw' ? 'Kiswahili' : 'English'} · {dayLabel(row.at)}</p>
        {row.attempts.map((attempt, i) => <p className="muted" key={i}>{dayLabel(attempt.at)} · {attempt.result === 'delivered' ? 'Delivered in the portal' : 'No active tenant account'}</p>)}
        {['draft', 'failed'].includes(row.status) && <Button icon={row.status === 'failed' ? 'retry' : 'message'} tone="primary" disabled={busy}
          onClick={() => send('notice-send', { id: row.id })}>{row.status === 'failed' ? 'Retry delivery' : 'Deliver to tenant portal'}</Button>}
      </div>
    </details>)}
    {!model.deliveries.length && <p className="muted">No notices have been drafted.</p>}
  </Panel>;
}

export function Messages({ model, send, busy, target, go }) {
  const [tab, setTab] = useState(target && model.deliveries.some(notice => notice.id === target) ? 'Tenant notices' : 'Team inbox');
  const canDeliver = walkRoles.includes(model.role);
  return <div className="stack">
    {canDeliver && <TabBar items={['Team inbox', 'Tenant notices']} active={tab} onChange={setTab} label="Messages" />}
    {tab === 'Tenant notices' && canDeliver ? <Notices model={model} send={send} busy={busy} target={target} /> :
      <Inbox model={model} send={send} busy={busy} target={target} select={(id, unread) => {
        go({ view: 'messages', scope: model.id, target: id });
        if (unread) void send('thread-read', { id });
      }} />}
  </div>;
}

export function EnquiryForm({ model, send, busy, tenant, t = value => value, onSuccess }) {
  return <CommandForm label={t(tenant ? 'Send for review' : 'Record payment evidence')} busy={busy} amounts={['amount']}
    run={async input => {
      const result = await send(tenant ? 'payment-enquiry' : 'payment-evidence', input);
      if (result) onSuccess?.(result);
      return result;
    }}>
    {!tenant && <Select name="tenancy" label="Tenancy" items={leaseOptions(model.tenancies)} />}
    <div className="pilot-form-grid">
      <Field name="reference" label={t('Transaction reference')} maxLength={80} />
      <Field name="date" label={t('Value date')} type="date" />
      <Amount label={t('Amount (KSh)')} />
      <Select name="channel" label={t('Reported payment destination')} required={false} placeholder={t('Unknown or not listed')}
        items={[[ 'bank', t('Bank')], ...(model.collection?.activeChannels ?? []).map(channel => [channel.id, channel.label + ' · ' + channel.paybill]),
          ['external', t('Different or external recipient')]]} />
    </div>
    <Note name="detail" label={t('Evidence note')} required={false} maxLength={400} />
  </CommandForm>;
}

export function Enquiries({ model, send, busy, target, print, t = value => value, hideCreate = false }) {
  const tenant = model.role === 'tenant';
  const review = ['operator', 'finance'].includes(model.role);
  const [filter, setFilter] = useState('all');
  const [channel, setChannel] = useState('');
  const visible = model.enquiries.filter(row => row.id === target || (filter === 'all' || row.status === filter) &&
    (!channel || (row.channelVerified?.id ?? row.reported?.id) === channel));
  return <Panel title={t(tenant ? 'Payment enquiries' : 'Payment evidence and enquiries')}
    subtitle={tenant ? undefined : 'Link an approved receipt to evidence submitted by staff or tenants.'}>
    {!hideCreate && <Reveal label={t(tenant ? 'Report a missing payment' : 'Record payment evidence')} id="new-payment">
      <EnquiryForm model={model} send={send} busy={busy} tenant={tenant} t={t} />
    </Reveal>}
    {!tenant && <div className="pilot-form-grid">
      <Select label="Review status" placeholder={null} value={filter} onChange={event => setFilter(event.target.value)}
        items={[[ 'all', 'All enquiries'], ['new', 'Awaiting review'], ['verified', 'Verified'], ['unconfirmed', 'Unconfirmed']]} />
      {(model.collection?.channels ?? model.collection?.activeChannels ?? []).length > 0 && <Select label="Payment destination"
        required={false} value={channel} placeholder="All destinations" onChange={event => setChannel(event.target.value)}
        items={[[ 'bank', 'Direct bank payment'], ['external', 'Different or external recipient'],
          ...(model.collection.channels ?? model.collection.activeChannels).map(item => [item.id, item.label + ' · ' + item.paybill])]} />}
    </div>}
    {[...visible].reverse().map(row => <details className="pilot-disclosure ops-record" id={row.id} key={row.id} open={target === row.id || undefined}>
      <summary><span><strong>{row.reference}</strong> · {kes(row.amount)}{tenant ? '' : ' · ' + (model.tenancies.find(lease => lease.id === row.tenancy)?.name ?? 'Tenancy')}</span>
        <Status state={row.status} label={t(row.status === 'new' ? 'Awaiting review' : row.status === 'verified' ? 'Verified' : 'Unconfirmed')} /></summary>
      <div className="stack-tight">
        <p className="muted">{dayLabel(row.date)}{row.origin && ' · ' + (row.origin === 'staff' ? 'Staff evidence' : 'Tenant enquiry')}</p>
        {row.reported && <p>{t('Reported destination')} · {row.reported.label}{row.reported.paybill && ' · ' + row.reported.paybill}</p>}
        {row.channelVerified && <p>{t('Verified destination')} · {row.channelVerified.label} · {row.channelVerified.paybill}</p>}
        {review && row.channelVerified && <p className="muted">Account evidence · {row.channelVerified.source}</p>}
        {row.detail && <p>{row.detail}</p>}{row.reply && <p>{row.reply}</p>}
        {row.receipt && <span>{t('Verified receipt')} · {row.receipt.id}</span>}
        {row.receipt && print && <ReceiptActions propertyId={model.id} bookId={row.receipt.bookId} receiptId={row.receipt.id} print={print} t={t} />}
        <Timeline rows={row.history ?? [{ status: 'new', at: row.at }, ...(row.reviewed ? [{ status: row.status, at: row.reviewed, note: row.reply }] : [])]} />
        {review && row.status === 'new' && <>
          <Reveal label="Link verified receipt"><CommandForm label="Link receipt and respond" busy={busy} read={input => {
            const [book, receipt] = input.proof.split('|');
            return { id: row.id, decision: 'verified', book, receipt, reply: input.reply, verifiedChannel: input.verifiedChannel, channelEvidence: input.channelEvidence };
          }} run={input => send('payment-decision', input)}>
            <Select name="proof" label="Approved receipt" items={(model.receipts ?? []).filter(item =>
              item.tenancy === row.tenancy && item.key.toUpperCase() === row.reference && item.amount === row.amount && item.date === row.date)
              .map(item => [item.bookId + '|' + item.id, item.id + ' · ' + item.unit])} />
            {model.collection.channels.length > 0 && <>
              <Select name="verifiedChannel" label="Verified PayBill (if confirmed separately)" required={false}
                placeholder="Use the receipt’s payment method" items={model.collection.channels.map(item => [item.id, item.label + ' · ' + item.paybill])} />
              <Field name="channelEvidence" label="Independent PayBill evidence reference" maxLength={180} required={false} />
            </>}
            <Note name="reply" label="Reply visible to the tenant" />
          </CommandForm></Reveal>
          <Reveal label="Record as unconfirmed"><CommandForm label="Save review result" busy={busy}
            run={input => send('payment-decision', { ...input, id: row.id, decision: 'unconfirmed' })}>
            <Note name="reply" label="Reply visible to the tenant" />
          </CommandForm></Reveal>
        </>}
      </div>
    </details>)}
    {!visible.length && <p className="muted">{t('No payment enquiries in this view.')}</p>}
  </Panel>;
}

export function AccessSettings({ model, send, busy, go }) {
  const [role, setRole] = useState('manager');
  const [scope, setScope] = useState('');
  const [invitation, setInvitation] = useState(null);
  const options = model.loginAccounts?.filter(row => !(model.grants ?? []).some(grant => !grant.revoked && grant.subject === row.id &&
    grant.role === role && (role !== 'tenant' || grant.scope === scope)));
  async function makeLink(row) {
    setInvitation(null);
    const token = [crypto.randomUUID(), crypto.randomUUID()].join('').replaceAll('-', '');
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
    const hash = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    if (await send('grant-link', { id: row.id, hash })) {
      const link = new URL('/', window.location.origin);
      link.search = new URLSearchParams({ view: 'invite', scope: model.id });
      link.hash = token;
      setInvitation({ id: row.id, link: link.href });
    }
  }
  return <div className="stack">
    <Panel title="Property access" subtitle="Review each account, role and scope before granting access."
      action={options && <Button icon="users" onClick={() => go({ view: 'accounts' })}>Manage login accounts</Button>}>
      <Reveal label="Draft staff or portal access" id="new-invite"><CommandForm label="Save access draft" busy={busy}
        read={(input, form) => ({ ...input, units: form.getAll('units') })} run={input => send('draft-grant', input)}
        submitDisabled={options?.length === 0}>
        <div className="pilot-form-grid">
          {options ? <Select name="subject" label="Login account" items={options.map(row => [row.id, row.name + ' · ' + row.phone])} />
            : <><Field name="name" label="Name" maxLength={90} /><Field name="subject" label="HOUZEY account ID" maxLength={180} /></>}
          <Select name="role" label="Property role" placeholder={null} value={role} onChange={event => setRole(event.target.value)}
            items={Object.entries(roles).filter(([key]) => key !== 'operator')} />
          {role === 'tenant' && <Select name="scope" label="Tenancy" value={scope} onChange={event => setScope(event.target.value)} items={leaseOptions(model.tenancies)} />}
          {role === 'caretaker' && <Select name="units" label="Assigned units (select one or more)" multiple required={false} placeholder={null}
            items={unitOptions(model.units)} defaultValue={[]} />}
        </div>
        {options?.length === 0 && <p className="muted">No login account is available for this role and tenancy. Create or activate another account, or choose a different tenancy.</p>}
      </CommandForm></Reveal>
      {(model.grants ?? []).map(row => <div className="ops-note stack-tight" key={row.id} id={row.id} tabIndex={-1}>
        <div className="pilot-between"><div><strong>{row.name}</strong><p>{roles[row.role]} · <code className="wrap-anywhere">{row.subject}</code></p></div>
          <Status state={row.active ? 'approved' : 'draft'} label={row.revoked ? 'Revoked' : row.active ? 'Active' : 'Draft'} /></div>
        {!row.revoked && row.role === 'caretaker' && <Reveal label="Change assigned units">
          <CommandForm label="Save unit assignments" busy={busy} read={(_input, form) => ({ id: row.id, units: form.getAll('units') })}
            run={input => send('grant-assign-units', input)} reset={false}>
            <Select name="units" label="Assigned units" items={unitOptions(model.units)} multiple placeholder={null} defaultValue={row.units} required={false} />
          </CommandForm>
        </Reveal>}
        {!row.revoked && <div className="inline">
          {!row.active && <>
            <Button icon="document" disabled={busy} onClick={() => makeLink(row)}>{row.inviteExpiresAt ? 'Replace invitation link' : 'Create invitation link'}</Button>
            <Button icon="check" disabled={busy} onClick={() => send('grant-activate', { id: row.id })}>Activate verified account</Button>
          </>}
          <Button tone="ghost" disabled={busy} onClick={() => send('grant-revoke', { id: row.id })}>{row.active ? 'Revoke access' : 'Cancel draft'}</Button>
        </div>}
        {!row.revoked && !row.active && invitation?.id === row.id && <div className="stack-tight">
          <Field label="Single-use invitation link" value={invitation.link} readOnly onFocus={event => event.target.select()} />
          <p className="muted">Copy this link for the named account. It expires in 24 hours and requires access to this Site.</p>
        </div>}
      </div>)}
      {!model.grants?.length && <p className="muted">No property invitations yet.</p>}
    </Panel>
    {!model.collection.channels.length && <Panel title="General payment instructions" subtitle="These instructions appear in the portal until a PayBill channel is approved.">
      <CommandForm label="Save instructions" busy={busy} run={input => send('settings-save', input)} reset={false}>
        <Note name="instructions" label="English instructions" defaultValue={model.settings.instructions} required={false} />
        <Note name="instructionsSw" label="Kiswahili instructions" defaultValue={model.settings.instructionsSw} required={false} />
      </CommandForm>
    </Panel>}
  </div>;
}

export function Notifications({ items, close, open, pushSettings, markAll }) {
  const [category, setCategory] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const categories = [
    ['all', 'All categories'], ['payments', 'Payments'], ['notices', 'Property notices'],
    ['support', 'Support'], ['operations', 'Operations'], ['access', 'Access'],
  ];
  const unread = items.filter(item => !item.read).length;
  const visible = items.filter(item => (!unreadOnly || !item.read) && (category === 'all' || item.category === category));
  const labels = Object.fromEntries(categories);
  return <Modal title="Notifications" icon="bell" drawer onClose={close}>
    {pushSettings && <div className="inline"><Button icon="settings" onClick={pushSettings}>Push notification settings</Button></div>}
    {items.length > 0 && <div className="ops-notification-tools">
      <TabBar items={[{ id: false, label: 'All' }, { id: true, label: 'Unread (' + unread + ')' }]}
        active={unreadOnly} onChange={setUnreadOnly} label="Notification read state" />
      <label className="pilot-field"><span>Category</span><select value={category} onChange={event => setCategory(event.target.value)}>
        {categories.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
      </select></label>
      <Button icon="check" disabled={!unread} onClick={() => markAll?.()}>{unread ? 'Mark all as read' : 'All notifications read'}</Button>
    </div>}
    {visible.length ? <div className="pilot-help-list">{visible.map(item => <button type="button" className="pilot-help-option" onClick={() => open(item)} key={item.id}>
      <Icon name={item.read ? 'check' : 'bell'} size={17} /><span><strong>{item.title}</strong><small>{labels[item.category] ?? 'Operations'} · {item.property} · {dayLabel(item.at)} · {item.read ? 'Read' : 'Unread'}</small></span>
      {!item.read && <span className="ops-unread" aria-label="Unread" />}
      <Icon name="chevronRight" size={15} />
    </button>)}</div> : <p className="muted" role="status">{items.length ? 'No notifications match these filters.' : 'You’re caught up.'}</p>}
  </Modal>;
}
