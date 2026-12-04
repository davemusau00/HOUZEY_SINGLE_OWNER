import { Button } from '../../components.jsx';
import { dayLabel, kes } from '../../lib/format.mjs';
import { Amount, CommandForm, Note, Panel, Reveal, Select, Status, Table, Timeline } from './forms.jsx';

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
  const disputable = bills.filter(row => row.amount > row.disputed);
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
  </div>;
}
