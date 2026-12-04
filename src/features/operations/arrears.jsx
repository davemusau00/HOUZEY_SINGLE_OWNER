import { useState } from 'react';
import { Button } from '../../components.jsx';
import { dayLabel, kes } from '../../lib/format.mjs';
import { moneyRoles, todayInKenya } from '../../../shared/operations.mjs';
import { Amount, CommandForm, Field, Note, Panel, Reveal, Select, Status, Table, Timeline } from './forms.jsx';

export function DisputeForm({ model, send, busy, t = value => value, onSuccess }) {
  const disputable = (model.arrears?.bills ?? []).filter(row => row.amount > row.disputed);
  if (!disputable.length) return <p className="muted">{t('No outstanding undisputed bills are available.')}</p>;
  return <CommandForm label={t('Send dispute')} busy={busy} amounts={['amount']} run={async input => {
    const result = await send('dispute-open', input);
    if (result) onSuccess?.(result);
    return result;
  }}>
    <Select name="bill" label={t('Outstanding bill')} items={disputable.map(row => [row.id, row.id + ' · ' + kes(row.amount - row.disputed)])} />
    <Amount label={t('Amount in dispute (KSh)')} />
    <Note label={t('Reason and evidence reference')} maxLength={320} />
  </CommandForm>;
}

export function ArrearsDesk({ model, send, busy, target, t = value => value, hideCreate = false }) {
  if (!model.arrears) return null;
  const { disputes, bills } = model.arrears;
  const tenant = model.role === 'tenant';
  const promises = model.arrears.promises ?? [];
  const disputable = bills.filter(row => row.amount > row.disputed);
  const assignees = (model.people ?? []).filter(row => ['operator', 'manager', 'finance', 'caretaker'].includes(row.role))
    .map(row => [row.subject, row.name + ' · ' + row.role]);
  return <div className="stack">
    <Panel title={t('Bill disputes')}>
      {tenant && disputable.length > 0 && !hideCreate && <Reveal label={t('Dispute a bill')} id="new-dispute">
        <DisputeForm model={model} send={send} busy={busy} t={t} />
      </Reveal>}
      {disputes.map(row => <details key={row.id} id={row.id} className="pilot-disclosure ops-record" open={target === row.id || undefined}>
        <summary><span>{row.bill} · {kes(row.amount)}</span><Status state={row.status === 'open' ? 'review' : row.status} label={t({ open: 'Awaiting review', resolved: 'Resolved', rejected: 'Rejected' }[row.status])} /></summary>
        <div className="stack-tight"><p className="wrap-anywhere">{row.note}</p><small>{dayLabel(row.at)}</small>
          {row.review && <p className="wrap-anywhere">{row.review.note}</p>}
          <Timeline rows={row.history ?? [{ status: 'open', at: row.at }, ...(row.review ? [{ status: row.status, at: row.review.at, note: row.review.note }] : [])]}
            translate={{ open: t('Awaiting review'), resolved: t('Resolved'), rejected: t('Rejected') }} />
          {!tenant && row.status === 'open' && <CommandForm label="Save dispute resolution" busy={busy} run={input => send('dispute-review', { ...input, id: row.id })}>
            <Select name="decision" label="Decision" items={[[ 'resolved', 'Resolved' ], [ 'rejected', 'Rejected' ]]} />
            <Note label="Resolution visible to the tenant" maxLength={320} />
          </CommandForm>}
        </div>
      </details>)}
      {!disputes.length && <p className="muted">{t('No bill disputes filed.')}</p>}
    </Panel>
    {!tenant && <Panel title="Overdue reminders" subtitle="Send a tenant portal notice after reviewing the verified balance and amount under dispute.">
      <Table title="Eligible overdue bills" labels={['Bill', 'Unit', 'Due date', 'Outstanding', 'Disputed amount', 'Portal reminder']}
        rows={bills.map(row => [row.id, row.id, row.unit, dayLabel(row.due), kes(row.amount), kes(row.disputed),
          row.reminded ? <Status state="delivered" label="Sent today" /> : row.amount > row.disputed ?
            <Reveal label={'Prepare ' + kes(row.amount - row.disputed) + ' reminder'}>
              <Button disabled={busy} onClick={() => send('arrears-remind', { bill: row.id, amount: row.amount - row.disputed })}>Send in-app reminder</Button>
            </Reveal> : <Status state="review" label="Paused by dispute" />])} />
    </Panel>}
    {tenant && promises.length > 0 && <Panel title={t('Payment promises')} subtitle={t('A promise is a follow-up record; it does not post a payment or change your verified balance.')}>
      {promises.map(row => <details key={row.id} id={row.id} className="pilot-disclosure ops-record" open={target === row.id || undefined}>
        <summary><span>{row.bill} · {kes(row.amount)} · {dayLabel(row.promisedDate)}</span><Status state={row.status} /></summary>
        <p>{t('Follow-up due')}: {dayLabel(row.followUpDue)}</p>
      </details>)}
    </Panel>}
    {!tenant && moneyRoles.includes(model.role) && <Panel title="Collection follow-ups" subtitle="Record promises against verified overdue balances. Promises and visits never post financial entries.">
      {bills.length > 0 && <Reveal label="Record a promise to pay" id="new-promise">
        <PromiseForm model={model} bills={bills} assignees={assignees} send={send} busy={busy} />
      </Reveal>}
      {!bills.length && <p className="muted">There are no overdue bills to attach a promise to.</p>}
      {promises.map(row => <details key={row.id} id={row.id} className="pilot-disclosure ops-record" open={target === row.id || undefined}>
        <summary><span>{model.tenancies.find(lease => lease.id === row.tenancy)?.name ?? 'Tenancy'} · {row.bill} · {kes(row.amount)}</span><Status state={row.status} /></summary>
        <div className="stack-tight"><p>Promised {dayLabel(row.promisedDate)} · follow-up {dayLabel(row.followUpDue)} · assigned to {assignees.find(([id]) => id === row.assignedTo)?.[1] ?? 'former team member'}</p>
          {row.note && <p>{row.note}</p>}
          {row.history?.length > 0 && <Timeline rows={row.history} />}
          {row.contacts?.length > 0 && <><h4>Contact and visit history</h4><Timeline rows={row.contacts.map(item => ({ ...item, status: item.kind, note: item.note }))} /></>}
          {['open', 'missed'].includes(row.status) && <CommandForm label="Record a call or visit" busy={busy} run={input => send('promise-contact', { ...input, id: row.id })}>
            <Select name="kind" label="Contact type" items={[[ 'call', 'Call'], ['visit', 'Visit'], ['message', 'Message']]} />
            <Note name="note" label="Contact outcome" maxLength={320} />
            <Field name="followUpDue" label="Next follow-up date (optional)" type="date" min={todayInKenya()} required={false} />
          </CommandForm>}
          {row.status === 'open' && <CommandForm label="Save promise revision" busy={busy} amounts={['amount']} run={input => send('promise-revise', { ...input, id: row.id })}>
            <div className="pilot-form-grid"><Amount label="Revised amount (KSh)" value={row.amount} /><Field name="promisedDate" label="Revised payment date" type="date" defaultValue={row.promisedDate} min={todayInKenya()} />
              <Field name="followUpDue" label="Follow-up due date" type="date" defaultValue={row.followUpDue} min={todayInKenya()} /></div>
            <Select name="assignedTo" label="Follow-up owner" defaultValue={row.assignedTo} items={assignees} />
            <Note name="note" label="Reason for revision" maxLength={320} />
          </CommandForm>}
          {row.status === 'open' && row.promisedDate < todayInKenya() && <CommandForm label="Mark promise missed" busy={busy} run={input => send('promise-mark-missed', { ...input, id: row.id })}>
            <Note name="note" label="Missed-promise note" maxLength={320} />
          </CommandForm>}
          {['open', 'missed'].includes(row.status) && <div className="stack-tight">
            <Button icon="check" disabled={busy} onClick={() => { if (window.confirm('Match this promise against current approved receipt allocations?')) void send('promise-fulfill', { id: row.id }); }}>Verify from approved receipts</Button>
            <CommandForm label="Cancel promise" busy={busy} run={input => send('promise-cancel', { ...input, id: row.id })}>
              <Note name="note" label="Cancellation reason" maxLength={320} />
            </CommandForm>
          </div>}
        </div>
      </details>)}
      {!promises.length && <p className="muted">No collection promises have been recorded.</p>}
    </Panel>}
  </div>;
}

function PromiseForm({ model, bills, assignees, send, busy }) {
  const [billId, setBillId] = useState(bills[0]?.id ?? '');
  const bill = bills.find(row => row.id === billId);
  return <CommandForm label="Save payment promise" busy={busy} amounts={['amount']} run={input => send('promise-create', { ...input, tenancy: bill?.tenancy })}>
    <Select name="bill" label="Overdue bill" value={billId} onChange={event => setBillId(event.target.value)} items={bills.map(row =>
      [row.id, `${model.tenancies.find(lease => lease.id === row.tenancy)?.name ?? row.unit} · ${row.id} · ${kes(row.amount - row.disputed)}`])} />
    <div className="pilot-form-grid"><Amount label="Promised amount (KSh)" /><Field name="promisedDate" label="Promised payment date" type="date" min={todayInKenya()} />
      <Field name="followUpDue" label="Follow-up due date" type="date" min={todayInKenya()} /></div>
    <Select name="assignedTo" label="Follow-up owner" defaultValue={assignees[0]?.[0]} items={assignees} />
    <Note name="note" label="Collection note (staff only)" required={false} maxLength={320} />
  </CommandForm>;
}

export function FollowupVisits({ items = [], send, busy }) {
  return <Panel title="Assigned collection visits" subtitle="Record the contact outcome. A visit does not post or verify a payment.">
    {items.map(row => <details key={row.id} className="pilot-disclosure ops-record">
      <summary><span>{row.tenant} · {row.unit} · promised {dayLabel(row.promisedDate)}</span><Status state={row.status} /></summary>
      <div className="stack-tight"><p>Follow-up due {dayLabel(row.followUpDue)} · bill {row.bill}</p>
        {row.visits.map(item => <p className="muted" key={item.id}>{dayLabel(item.at)} · {item.kind}: {item.note}</p>)}
        <CommandForm label="Save contact or visit" busy={busy} run={input => send('promise-contact', { ...input, id: row.id })}>
          <Select name="kind" label="Contact type" items={[[ 'visit', 'Visit'], ['call', 'Call'], ['message', 'Message']]} />
          <Note name="note" label="Contact outcome" maxLength={320} />
          <Field name="followUpDue" label="Next follow-up date (optional)" type="date" required={false} min={todayInKenya()} />
        </CommandForm>
      </div>
    </details>)}
    {!items.length && <p className="muted">No collection follow-ups are assigned to you.</p>}
  </Panel>;
}
