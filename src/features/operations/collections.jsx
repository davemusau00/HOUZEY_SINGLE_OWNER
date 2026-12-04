import { useMemo, useState } from 'react';
import { Button, Tag } from '../../components.jsx';
import { dayLabel } from '../../lib/format.mjs';
import { renderStructuredCollectionReference, STRUCTURED_REFERENCE_TEMPLATE } from '../../../shared/collection-reference.mjs';
import { todayInKenya } from '../../../shared/operations.mjs';
import { CommandForm, Field, Note, Panel, Reveal, Select, Status, leaseOptions } from './forms.jsx';
import { sendJSON } from '../../lib/api.mjs';

function ChannelForm({ model, channel, busy, send }) {
  const accounts = model.collection.accounts;
  const [account, setAccount] = useState(channel?.accountId ?? (accounts.length > 0 ? '' : 'new'));
  const [referenceMode, setReferenceMode] = useState(channel?.referenceMode ?? 'lease');
  const blocks = useMemo(() => [...new Set(model.units.map(unit => unit.block ?? ''))].sort(), [model.units]);
  const [previewBlock, setPreviewBlock] = useState(blocks[0] ?? '');
  const [previewPrefix, setPreviewPrefix] = useState(channel?.accountPrefix ?? '');
  const [previewCode, setPreviewCode] = useState(channel?.buildingCodes?.find(row => row.block === (blocks[0] ?? ''))?.code ?? '');
  const [previewHouse, setPreviewHouse] = useState('');
  const previewTemplate = channel?.template ?? STRUCTURED_REFERENCE_TEMPLATE;
  let preview = '';
  if (referenceMode === 'structured' && previewPrefix && previewCode && previewHouse) {
    try { preview = renderStructuredCollectionReference({ accountPrefix: previewPrefix,
      buildingCode: previewCode, houseNumber: previewHouse, template: previewTemplate }); } catch { /* The form remains editable until server validation. */ }
  }
  return <CommandForm label="Send PayBill change for review" busy={busy} reset={!channel} read={(input, form) => ({
    ...input, ...(channel && { id: channel.id, paybill: channel.paybill, account: channel.accountId }),
    change: 'publish', primary: form.has('primary'), tenancies: form.getAll('tenancies'),
    buildingCodes: blocks.map(block => ({ block, code: form.get('buildingCode:' + block) })).filter(row => row.code),
  })} run={input => send('collection-propose', input)}>
    <div className="pilot-form-grid">
      <Field name="label" label="Channel name" maxLength={55} defaultValue={channel?.label} placeholder="e.g. Main property PayBill" />
      {!channel && <>
        <Field name="paybill" label="PayBill number" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10} />
        <Select name="account" label="Receiving account" value={account} onChange={event => setAccount(event.target.value)}
          items={[...accounts.map(row => [row.id, row.label + ' · ' + row.holder]), ['new', 'Add a receiving account']]} />
        <Select name="referenceMode" label="What the tenant enters as the account" value={referenceMode}
          onChange={event => setReferenceMode(event.target.value)} placeholder={null}
          items={[[ 'lease', 'Lease collection reference'], ['fixed', 'Fixed account reference'], ['structured', 'Building code + house number']]} />
        {referenceMode === 'fixed' && <Field name="fixedReference" label="Exact fixed account reference" maxLength={80} />}
        {account === 'new' && <>
          <Field name="accountLabel" label="Receiving account label" maxLength={65} />
          <Field name="holder" label="Legal account holder" maxLength={90} />
          <Field name="accountHint" label="Masked account reference for staff" maxLength={34} placeholder="e.g. Ends in 0042" />
          <Field name="accountScopeKey" label="Shared account key across properties (optional)" maxLength={48} required={false}
            placeholder="Use the same private key wherever this account is configured" />
        </>}
      </>}
      {channel && <Select name="referenceMode" label="Account field format" value={referenceMode}
        onChange={event => setReferenceMode(event.target.value)} placeholder={null}
        items={[[ 'lease', 'Lease collection reference'], ['fixed', 'Fixed account reference'], ['structured', 'Building code + house number']]} />}
      {channel && referenceMode === 'fixed' && <Field name="fixedReference" label="Exact fixed account reference" maxLength={80} defaultValue={channel.fixedReference} />}
      {referenceMode === 'structured' && <>
        <Field name="accountPrefix" label="Account prefix" maxLength={32} value={previewPrefix} onChange={event => setPreviewPrefix(event.target.value)} />
        <Field name="template" label="Approved reference template" maxLength={180} value={previewTemplate} readOnly />
        <Select name="buildingCodeSource" label="Building-code source" placeholder={null} defaultValue={channel?.buildingCodeSource ?? 'unit.block'}
          items={[[ 'unit.block', 'Explicit block from the property register']]} />
        <Select name="houseNumberSource" label="House-number source" placeholder={null} defaultValue={channel?.houseNumberSource ?? 'unit.houseNumber'}
          items={[[ 'unit.houseNumber', 'Registered house number from the unit']]} />
        <div className="stack-tight">
          <strong>Payment code for each registered block</strong>
          {blocks.length ? blocks.map(block => <Field key={block} name={'buildingCode:' + block}
            label={block || 'Property-level units without a block'} maxLength={16}
            defaultValue={channel?.buildingCodes?.find(row => row.block === block)?.code} required={false} />)
            : <p className="muted">Add units and their actual block labels before configuring building codes.</p>}
        </div>
        <div className="pilot-form-grid">
          <Select label="Preview building" value={previewBlock} onChange={event => setPreviewBlock(event.target.value)} placeholder={null}
            items={blocks.map(block => [block, block || 'Property-level units'])} />
          <Field label="Preview building code" value={previewCode} onChange={event => setPreviewCode(event.target.value)} required={false} />
          <Field label="Preview house number" value={previewHouse} onChange={event => setPreviewHouse(event.target.value)} required={false} />
        </div>
        <p className="pilot-info" aria-live="polite">{preview ? 'Generated account number: ' + preview : 'Enter a prefix, building code and house number to preview the account number.'}</p>
      </>}
    </div>
    <Field name="effectiveFrom" label="Effective date" type="date" defaultValue={todayInKenya()} />
    <label className="pilot-check"><input name="primary" type="checkbox" defaultChecked={channel?.primary} /> Use as the default for unassigned tenancies</label>
    {model.tenancies.some(lease => !lease.movedOut) && <Select name="tenancies" label="Assigned tenancies (optional)" multiple
      required={false} placeholder={null} items={leaseOptions(model.tenancies.filter(lease => !lease.movedOut))}
      defaultValue={channel?.tenancies ?? []} />}
    <Note name="reason" label="Reason for the change" maxLength={350} />
  </CommandForm>;
}

function ProposalReview({ row, accountById, send, busy, target }) {
  if (row.kind === 'reference') return <details className="pilot-disclosure ops-record" key={row.id} id={row.id} open={target === row.id || undefined}>
    <summary><span><strong>Reference override · {row.tenantName}</strong> · {row.destination.paybill}</span>
      <Status state={row.status} label={{ review: 'Awaiting review', approved: 'Approved', rejected: 'Declined' }[row.status]} /></summary>
    <div className="stack-tight">
      <p>Account number <strong>{row.destination.fields}</strong> · Effective {dayLabel(row.effectiveFrom)}</p>
      <p>{row.reason}</p><p className="muted">{row.by} · {dayLabel(row.at)}</p>
      {row.result && <p>{row.result.by} · {row.result.note}</p>}
      {row.status === 'review' && !row.mine && <CommandForm label="Review reference override" busy={busy}
        run={input => send('collection-review', { ...input, id: row.id })}>
        <Select name="decision" label="Decision" items={[[ 'approved', 'Approve override'], ['rejected', 'Decline override']]} />
        <Note label="Review note and source reference" maxLength={450} />
      </CommandForm>}
      {row.status === 'review' && row.mine && <p className="muted">Awaiting a separate operator or finance reviewer.</p>}
    </div>
  </details>;
  if (row.kind === 'migration') return <details className="pilot-disclosure ops-record" key={row.id} id={row.id} open={target === row.id || undefined}>
    <summary><span><strong>Building reference migration · {row.block || 'Property level'}</strong> · {row.paybill}</span>
      <Status state={row.status} label={{ review: 'Awaiting review', approved: 'Approved', rejected: 'Declined' }[row.status]} /></summary>
    <div className="stack-tight">
      <p>{row.reason}</p><p>{row.channelLabel} · Building code {row.buildingCode} · Effective {dayLabel(row.effectiveFrom)}</p>
      <p className="muted">{row.by} · {dayLabel(row.at)} · {row.tenancies.length} selected tenancies</p>
      <div className="pilot-table-wrap" role="region" aria-label="Building reference migration proposal" tabIndex={0}>
        <table className="pilot-table"><thead><tr><th>Unit</th><th>House number</th><th>Current account</th><th>Proposed account</th><th>Status</th><th>Included</th></tr></thead>
          <tbody>{row.previewRows.map(item => <tr key={item.unit}><th scope="row">{item.unitLabel}</th><td>{item.houseNumber || 'Missing'}</td>
            <td>{item.currentReference || '—'}</td><td>{item.proposedReference || '—'}</td><td>{item.status}</td>
            <td>{item.included ? 'Yes' : 'No'}</td></tr>)}</tbody></table>
      </div>
      {row.result && <p>{row.result.by} · {row.result.note}</p>}
      {row.status === 'review' && !row.mine && <CommandForm label="Review migration" busy={busy}
        run={input => send('collection-review', { ...input, id: row.id })}>
        <Select name="decision" label="Decision" items={[[ 'approved', 'Approve selected references'], ['rejected', 'Decline migration']]} />
        <Note label="Review note and evidence reference" maxLength={450} />
      </CommandForm>}
      {row.status === 'review' && row.mine && <p className="muted">Awaiting an independent reviewer. Active payment instructions remain unchanged.</p>}
    </div>
  </details>;
  const channel = row.channel;
  const account = channel?.accountDraft ?? accountById.get(channel?.accountId);
  return <details className="pilot-disclosure ops-record" key={row.id} id={row.id} open={target === row.id || undefined}>
    <summary><span><strong>{row.change === 'retire' ? 'Retire ' : 'Publish '}{channel?.label}</strong> · {channel?.paybill}</span>
      <Status state={row.status} label={{ review: 'Awaiting review', approved: 'Approved', rejected: 'Declined' }[row.status]} /></summary>
    <div className="stack-tight">
      <p>{row.reason}</p><p className="muted">{row.by} · {dayLabel(row.at)}</p>
      <p>Routing change effective {dayLabel(row.effectiveFrom ?? channel?.effectiveFrom)}</p>
      <p><strong>{account?.holder}</strong> · {account?.label} · {account?.hint}</p>
      {channel?.referenceMode === 'fixed' ? <p>Fixed account field · {channel.fixedReference}</p> :
        channel?.referenceMode === 'structured' ? <div><p>Prefix · {channel.accountPrefix} · Template · {channel.template}</p>
          <ul>{channel.buildingCodes?.map(item => <li key={item.block}>{item.block || 'Property level'} · {item.code}</li>)}</ul>
          <p>Effective {dayLabel(channel.effectiveFrom)}</p></div> : <p>Uses the tenancy collection reference.</p>}
      <p>{channel?.tenancies?.length} assigned tenancies{channel?.primary && ' · Property default'}</p>
      {row.result && <p>{row.result.by} · {row.result.note}</p>}
      {row.status === 'review' && !row.mine && <CommandForm label="Save PayBill decision" busy={busy}
        run={input => send('collection-review', { ...input, id: row.id })}>
        <Select name="decision" label="Decision" items={[[ 'approved', 'Approve proposed change'], ['rejected', 'Decline change']]} />
        <Note label="Review note and source reference" maxLength={450} />
      </CommandForm>}
      {row.status === 'review' && row.mine && <p className="muted">Awaiting a separate operator or finance reviewer.</p>}
    </div>
  </details>;
}

function CollectionMigration({ model, send, busy }) {
  const channels = model.collection?.channels?.filter(row => row.active && row.referenceMode === 'structured') ?? [];
  const blocks = [...new Set(model.units.map(unit => unit.block ?? ''))];
  const [channel, setChannel] = useState(channels[0]?.id ?? '');
  const [block, setBlock] = useState(blocks[0] ?? '');
  const selectedChannel = channels.find(row => row.id === channel);
  const [buildingCode, setBuildingCode] = useState(selectedChannel?.buildingCodes?.find(row => row.block === block)?.code ?? '');
  const [effectiveFrom, setEffectiveFrom] = useState(todayInKenya());
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  if (!['operator', 'finance'].includes(model.role)) return null;
  if (!channels.length || !blocks.length) return <Panel title="Bulk reference migration">
    <p className="muted">Add an approved structured PayBill channel and register units before previewing a building migration.</p>
  </Panel>;
  const path = '/properties/' + model.id + '/operations/collection-migration-preview' +
    (model.membership ? '?membership=' + encodeURIComponent(model.membership) : '');
  async function loadPreview(ids = null) {
    setLoading(true); setError('');
    try {
      const result = await sendJSON(path, { channel, block, buildingCode, effectiveFrom, ...(ids && { tenancies: ids }) });
      setPreview(result);
      setSelected(result.rows.filter(row => row.included).map(row => row.tenancy));
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }
  async function submit() {
    setLoading(true); setError('');
    try {
      const fresh = await sendJSON(path, { channel, block, buildingCode, effectiveFrom, tenancies: selected });
      if (!preview || fresh.hash !== preview.hash) {
        setPreview(fresh); setSelected(fresh.rows.filter(row => row.included).map(row => row.tenancy));
        throw new Error('The building or tenancy register changed. Review the refreshed preview and submit again.');
      }
      const result = await send('collection-migration-propose', { channel, block, buildingCode, effectiveFrom,
        tenancies: selected, previewHash: fresh.hash, reason });
      if (result) { setPreview(null); setSelected([]); setReason(''); }
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }
  const ready = preview?.rows.filter(row => row.status === 'ready') ?? [];
  return <Panel title="Bulk reference migration" subtitle="Preview unit references, exclude rows, then submit the selected changes for independent approval.">
    <div className="pilot-form-grid">
      <Select label="Approved structured PayBill channel" value={channel} onChange={event => {
        const next = channels.find(row => row.id === event.target.value);
        setChannel(event.target.value); setBuildingCode(next?.buildingCodes?.find(item => item.block === block)?.code ?? ''); setPreview(null);
      }} placeholder={null} items={channels.map(row => [row.id, row.label + ' · ' + row.paybill])} />
      <Select label="Existing property block" value={block} onChange={event => {
        const nextBlock = event.target.value;
        setBlock(nextBlock); setBuildingCode(selectedChannel?.buildingCodes?.find(item => item.block === nextBlock)?.code ?? ''); setPreview(null);
      }} placeholder={null} items={blocks.map(row => [row, row || 'Property-level units'])} />
      <Field label="Payment building code" value={buildingCode} onChange={event => { setBuildingCode(event.target.value); setPreview(null); }} />
      <Field label="Effective date" type="date" value={effectiveFrom} onChange={event => { setEffectiveFrom(event.target.value); setPreview(null); }} />
    </div>
    <Note label="Reason and source evidence for the migration" value={reason} onChange={event => setReason(event.target.value)} />
    <Button icon="search" disabled={busy || loading || !buildingCode} onClick={() => void loadPreview()}>Preview references</Button>
    {error && <p className="pilot-error" role="alert">{error}</p>}
    {preview && <div className="stack-tight" aria-live="polite">
      <p>{preview.channelLabel} · {preview.block || 'Property level'} · {preview.rows.filter(row => row.status === 'ready').length} ready ·
        {preview.rows.filter(row => row.status !== 'ready').length} held or vacant</p>
      <div className="pilot-table-wrap" role="region" aria-label="Bulk reference migration preview" tabIndex={0}>
        <table className="pilot-table"><thead><tr><th>Include</th><th>Unit</th><th>House number</th><th>Current account</th><th>Proposed account</th><th>Status</th></tr></thead>
          <tbody>{preview.rows.map(row => <tr key={row.unit}><td>{row.tenancy && row.status === 'ready' ?
            <input aria-label={'Include ' + row.unitLabel} type="checkbox" disabled={loading} checked={selected.includes(row.tenancy)} onChange={event => {
              const next = event.target.checked ? [...new Set([...selected, row.tenancy])] : selected.filter(id => id !== row.tenancy);
              setSelected(next); setPreview({ ...preview, rows: preview.rows.map(item => ({ ...item, included: next.includes(item.tenancy) })) });
              void loadPreview(next);
            }} /> : '—'}</td><th scope="row">{row.unitLabel}</th><td>{row.houseNumber || 'Missing'}</td>
            <td>{row.currentReference || '—'}</td><td>{row.proposedReference || '—'}</td><td>{row.status}</td></tr>)}</tbody></table>
      </div>
      <Button tone="primary" icon="check" disabled={busy || loading || !selected.length || !reason.trim()}
        onClick={() => void submit()}>Submit selected references for review</Button>
      {!ready.length && <p className="pilot-error">No complete, conflict-free references are ready to submit.</p>}
    </div>}
  </Panel>;
}

export function CollectionSettings({ model, send, busy, target, help }) {
  const { channels, accounts, proposals } = model.collection;
  const accountById = new Map(accounts.map(row => [row.id, row]));
  const pending = proposals.filter(row => row.status === 'review');
  const previous = proposals.filter(row => row.status !== 'review').toReversed();
  return <div className="stack">
    <Panel title="PayBill channels" subtitle="Give each tenancy approved instructions for the matching receiving account."
      action={<Tag tone="blue" dot={false}>Manual verification</Tag>}>
      <Button className="pilot-copy" tone="ghost" icon="help" onClick={() => help('configure-paybill', 'ops-settings')}>Help with PayBill setup</Button>
      <Reveal label="Add a PayBill channel" id="new-channel"><ChannelForm model={model} send={send} busy={busy} /></Reveal>
      {!channels.length && <p className="muted">No PayBill channels have been approved. A separate reviewer must confirm the destination before tenants see it.</p>}
      {channels.map(channel => {
        const account = accountById.get(channel.accountId);
        const awaitingReview = pending.some(row => row.channel?.id === channel.id);
        const retirementPending = !channel.active && channel.effectiveTo > todayInKenya();
        return <details className="pilot-disclosure ops-record" key={channel.id} id={channel.id}>
          <summary><span><strong>{channel.label}</strong> · {channel.paybill}</span>
            <Status state={channel.active ? 'approved' : retirementPending ? 'review' : 'closed'}
              label={channel.active ? channel.primary ? 'Default channel' : 'Active' : retirementPending ? 'Retires ' + dayLabel(channel.effectiveTo) : 'Retired'} /></summary>
          <div className="stack-tight">
            <p>{account?.label} · {account?.holder} · {account?.hint}</p>
            {channel.referenceMode === 'lease' ? <p>Uses each approved tenancy reference.</p> : channel.referenceMode === 'fixed' ?
              <p>Fixed account field · {channel.fixedReference}</p> : <div><p>Prefix · {channel.accountPrefix} · {channel.template}</p>
                <ul>{channel.buildingCodes?.map(item => <li key={item.block}>{item.block || 'Property level'} · {item.code}</li>)}</ul>
                <p>House number source · {channel.houseNumberSource} · Effective {dayLabel(channel.effectiveFrom)}</p></div>}
            <p className="muted">{channel.tenancies.length} assigned tenancies · Updated {dayLabel(channel.changedAt)}</p>
            {awaitingReview && <p className="pilot-info">This channel has a change waiting for review.</p>}
            {channel.active && !awaitingReview && <>
              <Reveal label="Change channel, reference format or assignments"><ChannelForm key={channel.changedAt}
                model={model} channel={channel} send={send} busy={busy} /></Reveal>
              <Reveal label="Propose retiring this channel"><CommandForm label="Send retirement for review" busy={busy}
                run={input => send('collection-propose', { ...input, change: 'retire', id: channel.id })}>
                <Field name="effectiveFrom" label="Effective date" type="date" defaultValue={todayInKenya()} />
                <Note name="reason" label="Reason for retiring the channel" maxLength={350} />
              </CommandForm></Reveal>
            </>}
          </div>
        </details>;
      })}
    </Panel>
    <CollectionMigration model={model} send={send} busy={busy} />
    <Panel title="Reference and channel review" subtitle="A maker submits the change; another authorised operator or finance user reviews it.">
      {[...pending.toReversed(), ...previous].map(row => <ProposalReview key={row.id} row={row} accountById={accountById}
        send={send} busy={busy} target={target} />)}
      {!proposals.length && <p className="muted">No destination or reference changes yet.</p>}
    </Panel>
  </div>;
}

export function CollectionReferenceOverride({ lease, model, send, busy }) {
  const channels = model.collection?.channels?.filter(row => row.active) ?? [];
  if (!channels.length || !['operator', 'finance'].includes(model.role)) return null;
  return <Reveal label="Propose a manual payment-reference override"><CommandForm label="Send reference override for review" busy={busy}
    run={input => send('collection-reference-propose', { ...input, tenancy: lease.id })}>
    <Select name="channel" label="Approved channel" items={channels.map(row => [row.id, row.label + ' · ' + row.paybill])} />
    <Field name="reference" label="Exact account number" maxLength={80} />
    <Field name="effectiveFrom" label="Effective date" type="date" defaultValue={todayInKenya()} />
    <Note name="reason" label="Reason and evidence for the override" maxLength={350} />
  </CommandForm></Reveal>;
}
