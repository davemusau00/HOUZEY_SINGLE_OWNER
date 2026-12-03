import { useState } from 'react';
import { Button, Tag } from '../../components.jsx';
import { dayLabel } from '../../lib/format.mjs';
import { CommandForm, Field, Note, Panel, Reveal, Select, Status, leaseOptions } from './forms.jsx';

function ChannelForm({ model, channel, busy, send }) {
  const accounts = model.collection.accounts;
  const [account, setAccount] = useState(accounts.length > 0 ? '' : 'new');
  const [referenceMode, setReferenceMode] = useState('lease');
  return <CommandForm label="Send PayBill change for review" busy={busy} reset={!channel} read={(input, form) => ({
    ...input, ...(channel && { id: channel.id, paybill: channel.paybill, account: channel.accountId,
      referenceMode: channel.referenceMode, fixedReference: channel.fixedReference }),
    change: 'publish', primary: form.has('primary'), tenancies: form.getAll('tenancies'),
  })} run={input => send('collection-propose', input)}>
    <div className="pilot-form-grid">
      <Field name="label" label="Channel name" maxLength={55} defaultValue={channel?.label} placeholder="e.g. Main property PayBill" />
      {!channel && <>
        <Field name="paybill" label="PayBill number" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10} />
        <Select name="account" label="Receiving account" value={account} onChange={event => setAccount(event.target.value)}
          items={[...accounts.map(row => [row.id, row.label + ' · ' + row.holder]), ['new', 'Add a receiving account']]} />
        <Select name="referenceMode" label="What the tenant enters as the account"
          value={referenceMode} onChange={event => setReferenceMode(event.target.value)} placeholder={null}
          items={[[ 'lease', 'Their lease collection reference'], ['fixed', 'A fixed account reference']]} />
        {referenceMode === 'fixed' && <Field name="fixedReference" label="Exact fixed account reference" maxLength={80} />}
        {account === 'new' && <>
          <Field name="accountLabel" label="Receiving account label" maxLength={65} />
          <Field name="holder" label="Legal account holder" maxLength={90} />
          <Field name="accountHint" label="Masked account reference for staff" maxLength={34} placeholder="e.g. Ends in 0042" />
        </>}
      </>}
    </div>
    <label className="pilot-check"><input name="primary" type="checkbox" defaultChecked={channel?.primary} /> Use as the default for unassigned tenancies</label>
    {model.tenancies.some(lease => !lease.movedOut) && <Select name="tenancies" label="Tenancy overrides (optional)" multiple
      required={false} placeholder={null} items={leaseOptions(model.tenancies.filter(lease => !lease.movedOut))}
      defaultValue={channel?.tenancies ?? []} />}
    <Note name="reason" label="Reason for the change" maxLength={350} />
  </CommandForm>;
}

export function CollectionSettings({ model, send, busy, target, help }) {
  const { channels, accounts, proposals } = model.collection;
  const accountById = new Map(accounts.map(row => [row.id, row]));
  const pending = proposals.filter(row => row.status === 'review');
  const previous = proposals.filter(row => row.status !== 'review').toReversed();
  return <div className="stack">
    <Panel title="PayBill channels" subtitle="Give each tenancy the confirmed payment instructions for its receiving account."
      action={<Tag tone="blue" dot={false}>Manual verification</Tag>}>
      <Button className="pilot-copy" tone="ghost" icon="help" onClick={() => help('configure-paybill', 'ops-settings')}>Help with PayBill setup</Button>
      <Reveal label="Add a PayBill channel" id="new-channel"><ChannelForm model={model} send={send} busy={busy} /></Reveal>
      {!channels.length && <p className="muted">No PayBill channels have been approved. An independent reviewer must confirm the destination before tenants see it.</p>}
      {channels.map(channel => {
        const account = accountById.get(channel.accountId);
        const awaitingReview = pending.some(row => row.channel.id === channel.id);
        return <details className="pilot-disclosure ops-record" key={channel.id} id={channel.id}>
          <summary><span><strong>{channel.label}</strong> · {channel.paybill}</span>
            <Status state={channel.active ? 'approved' : 'closed'} label={channel.active ? channel.primary ? 'Default channel' : 'Active' : 'Retired'} /></summary>
          <div className="stack-tight">
            <p>{account?.label} · {account?.holder} · {account?.hint}</p>
            <p>{channel.referenceMode === 'lease' ? 'Uses the tenancy collection reference.' : 'Fixed account field · ' + channel.fixedReference}</p>
            <p className="muted">{channel.tenancies.length} assigned tenancies · Updated {dayLabel(channel.changedAt)}</p>
            {awaitingReview && <p className="pilot-info">This channel has a change waiting for review.</p>}
            {channel.active && !awaitingReview && <>
              <Reveal label="Change channel label or assignment"><ChannelForm key={channel.changedAt}
                model={model} channel={channel} send={send} busy={busy} /></Reveal>
              <Reveal label="Propose retiring this channel"><CommandForm label="Send retirement for review" busy={busy}
                run={input => send('collection-propose', { ...input, change: 'retire', id: channel.id })}>
                <Note name="reason" label="Reason for retiring the channel" maxLength={350} />
              </CommandForm></Reveal>
            </>}
          </div>
        </details>;
      })}
    </Panel>
    <Panel title="Destination changes" subtitle="Review source instructions independently before approving any change.">
      {[...pending.toReversed(), ...previous].map(row => {
        const channel = row.channel;
        const account = channel.accountDraft ?? accountById.get(channel.accountId);
        return <details className="pilot-disclosure ops-record" key={row.id} id={row.id} open={target === row.id || undefined}>
          <summary><span><strong>{row.change === 'retire' ? 'Retire ' : 'Publish '}{channel.label}</strong> · {channel.paybill}</span>
            <Status state={row.status} label={{ review: 'Awaiting review', approved: 'Approved', rejected: 'Declined' }[row.status]} /></summary>
          <div className="stack-tight">
            <p>{row.reason}</p><p className="muted">{row.by} · {dayLabel(row.at)}</p>
            <p><strong>{account?.holder}</strong> · {account?.label} · {account?.hint}</p>
            <p>{channel.referenceMode === 'fixed' ? 'Fixed account field · ' + channel.fixedReference : 'Uses the tenancy collection reference.'}</p>
            <p>{channel.tenancies.length} assigned tenancies{channel.primary && ' · Property default'}</p>
            {row.result && <p>{row.result.by} · {row.result.note}</p>}
            {row.status === 'review' && !row.mine && <CommandForm label="Save PayBill decision" busy={busy}
              run={input => send('collection-review', { ...input, id: row.id })}>
              <Select name="decision" label="Decision" items={[[ 'approved', 'Approve proposed change'], ['rejected', 'Decline change']]} />
              <Note label="Review note and source reference" maxLength={450} />
            </CommandForm>}
            {row.status === 'review' && row.mine && <p className="muted">Awaiting a separate operator or finance reviewer.</p>}
          </div>
        </details>;
      })}
      {!proposals.length && <p className="muted">No destination changes yet.</p>}
    </Panel>
  </div>;
}
