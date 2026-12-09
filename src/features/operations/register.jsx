import { useEffect, useState } from 'react';
import { Button, Tag } from '../../components.jsx';
import { covers, minorFromInput, moneyRoles, todayInKenya, unitConditions, unitName, unitOccupancy, walkRoles } from '../../../shared/operations.mjs';
import { dayLabel, kes, periodLabel } from '../../lib/format.mjs';
import { apiBase } from '../../../shared/api.mjs';
import { sendJSON } from '../../lib/api.mjs';
import { readCSVFile } from '../books/files.mjs';
import { structuredReferenceForUnit } from '../../../shared/collection-reference.mjs';
import { Amount, CommandForm, Field, Note, Panel, Reveal, Select, Status, Table, unitOptions } from './forms.jsx';
import { CollectionReferenceOverride } from './collections.jsx';
import './simple-owner.css';

export function UnitFields({ unit }) {
  return <>
    <Field name="code" label="Unit label" maxLength={32} defaultValue={unit?.code} placeholder="e.g. A12" />
    <Field name="block" label="Block (optional)" maxLength={32} required={false} defaultValue={unit?.block} />
    <Field name="houseNumber" label="Registered house number (optional)" maxLength={32} required={false} defaultValue={unit?.houseNumber}
      placeholder="Keep leading zeroes and registered punctuation" />
    <Field name="floor" label="Floor (optional)" maxLength={32} required={false} defaultValue={unit?.floor} placeholder="e.g. Ground" />
    <Field name="type" label="Unit type (optional)" maxLength={65} required={false} defaultValue={unit?.type} placeholder="e.g. Bedsitter" />
  </>;
}

function UnitForm({ unit, send, busy }) {
  return <CommandForm label={unit ? 'Save unit' : 'Add unit'} busy={busy} read={input => {
    const rent = input.rent === '' ? null : minorFromInput(input.rent);
    if (input.rent && rent == null) throw new Error('Enter the usual rent in KSh with up to two decimal places.');
    return { ...input, rent };
  }}
    run={input => send('unit-save', { ...input, id: unit?.id })} reset={!unit}>
    <div className="pilot-form-grid">
      <UnitFields unit={unit} />
      <Amount name="rent" label="Usual monthly rent (KSh, optional)" value={unit?.rent} required={false} />
    </div>
  </CommandForm>;
}

export function Units({ model, send, busy, go, openBook, target, simpleOwner }) {
  const [house, setHouse] = useState(target ?? null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState(() => {
    const selected = model.units.find(row => row.id === target);
    return selected ? unitName(selected) : '';
  });
  useEffect(() => {
    const selected = model.units.find(row => row.id === target);
    if (selected) { setQuery(unitName(selected)); setHouse(selected.id); }
  }, [target, model.id]);
  const edit = ['operator', 'manager'].includes(model.role);
  const date = todayInKenya();
  const leased = new Map(model.tenancies.filter(row => row.terms.some(term => covers(term, date))).map(row => [row.unit, row]));
  const shown = model.units.filter(row => unitName(row).toLowerCase().includes(query.toLowerCase().trim()));
  const active = shown.find(row => row.id === house);
  const activeLease = active && leased.get(active.id);
  return <div className="stack">
    {simpleOwner && <section className="simple-section simple-owner"><h1>Houses</h1>
      <p className="muted">Current occupancy. Choose a house to see its details.</p>
      {edit && <Button tone="primary" icon="plus" onClick={() => setAdding(v => !v)}>{adding ? 'Close add house' : 'Add house'}</Button>}
      {adding && edit && <UnitForm send={send} busy={busy}/>}
      <div className="simple-house-grid">{model.units.map(unit => {
        const status = unitOccupancy(unit, leased.has(unit.id), date);
        return <button type="button" key={unit.id} aria-pressed={house === unit.id} className={'simple-house occupancy-' + status}
          onClick={() => {setHouse(unit.id); setQuery(unitName(unit));}}><strong>{unit.code}</strong><small>{[unit.block,unit.floor].filter(Boolean).join(' / ')}</small><span>{status === 'unknown' ? 'Check occupancy' : status === 'occupied' ? 'Occupied' : 'Vacant'}</span></button>;
      })}</div>
      {!model.units.length && <p>No houses yet. Add a house to start.</p>}
      {active && <div className="simple-section"><h2>{unitName(active)}</h2><p>{activeLease ? activeLease.name : 'No active tenancy recorded'}</p>
        <p>{active.rent == null ? 'Usual rent not recorded' : 'Usual rent ' + kes(active.rent)}</p>
        {activeLease ? <Button icon="users" onClick={() => go({view:'tenants',scope:model.id,membership:model.membership,target:activeLease.id})}>View tenant</Button>
          : unitOccupancy(active, false, date) === 'vacant' && walkRoles.includes(model.role) && <Button icon="users" onClick={() => go({view:'tenants',scope:model.id,membership:model.membership,target:'new-tenancy',tab:'house:' + active.id})}>Add tenant</Button>}
        <div className="inline">
          {['operator','finance'].includes(model.role)&&<Button icon="wallet" onClick={()=>go({view:'rent',scope:model.id,target:active.id})}>View house rent</Button>}
          {walkRoles.includes(model.role)&&<Button icon="wrench" onClick={()=>go({view:'repairs',scope:model.id,membership:model.membership,target:'new-repair'})}>Report repair</Button>}
          {walkRoles.includes(model.role)&&<Button icon="message" onClick={()=>go({view:'messages',scope:model.id,membership:model.membership})}>Open messages</Button>}
        </div>
        <Button tone="ghost" onClick={() => {setHouse(null);setQuery('');}}>Show all houses</Button>
      </div>}
      {model.role === 'operator' && <Button tone="ghost" onClick={() => go({view:'property',id:model.id})}>Property setup and finance history</Button>}
    </section>}
    <Panel title={simpleOwner ? 'House details' : 'Units'} action={<div className="inline">
      {walkRoles.includes(model.role) && <Button icon="checklist" onClick={() => go({ view: 'census', scope: model.id })}>Check units</Button>}
      <Button tone="ghost" icon="users" onClick={() => go({ view: 'tenants', scope: model.id })}>Tenancies</Button>
    </div>}>
      <Field label="Find a unit" type="search" value={query} onChange={event => setQuery(event.target.value)} required={false} />
      <Table labels={['Unit', 'Type', 'Occupancy', 'Usual rent', 'Details']} title="Unit directory" linkRows
        empty={query.trim() ? 'No units match your search.' : 'Add a unit, check units on site or import an issued rent roll.'}
        rows={shown.map(unit => {
          const occupancy = unitOccupancy(unit, leased.has(unit.id), date);
          const conflicting = occupancy === 'occupied' && unit.census?.occupancy === 'vacant';
          const check = model.census?.find(row => row.id === unit.census?.id);
          return [unit.id, unitName(unit), unit.type || 'â€”', <div className="stack-tight">
            {occupancy === 'occupied' && <Tag tone="green">Occupied</Tag>}
            {occupancy === 'vacant' && <Tag>Vacant</Tag>}
            {occupancy === 'unknown' && <Tag tone="amber">{unit.census?.occupancy === 'occupied' ? 'Tenancy to check' : 'Occupancy to check'}</Tag>}
            {conflicting && <small>Site check found it vacant</small>}
          </div>, unit.rent == null ? 'To confirm' : kes(unit.rent), <div className="stack-tight">
            {unit.census && <small>{unitConditions[unit.census.condition]}</small>}
            {check && <button type="button" className="text-link" onClick={() => go({ view: 'census', scope: model.id, target: check.id })}>View unit check</button>}
            {edit && <Reveal label="Edit unit"><UnitForm unit={unit} send={send} busy={busy} /></Reveal>}
            {!edit && !unit.census && 'â€”'}
          </div>];
        })} />
      {edit && !simpleOwner && <Reveal label="Add a unit"><UnitForm send={send} busy={busy} /></Reveal>}
    </Panel>
    {edit && <Panel title="Import units and tenancies" subtitle="Use verified source IDs to link the register with issued books.">
      {model.filed && <div className="inline">
        <Button icon="download" disabled={busy} onClick={() => send('import-register', {})}>Import filed register</Button>
        {model.role === 'operator' && <Button tone="ghost" icon="right" onClick={() => openBook(model.filed.bookId)}>{periodLabel(model.filed.period)} source book</Button>}
      </div>}
      <RegisterImport key={model.id} model={model} send={send} busy={busy} />
    </Panel>}
  </div>;
}

function RegisterImport({ model, send, busy }) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const stale = preview && preview.result.version !== model.version;
  async function inspect(input) {
    setLoading(true);
    setPreview(null);
    try {
      const result = await sendJSON('/properties/' + model.id + '/operations/register-preview', input);
      setPreview({ input, result });
    } finally {
      setLoading(false);
    }
  }
  const result = preview?.result;
  return <div className="stack">
    <Reveal label="Import a rent-roll CSV"><div onChange={() => setPreview(null)}>
      <CommandForm label={loading ? 'Checking CSVâ€¦' : 'Preview import'} busy={busy || loading} reset={false} run={inspect}
        read={async (input, form) => ({ period: input.period, ...await readCSVFile(form.get('file')) })}>
        <div className="pilot-form-grid">
          <Field name="period" label="Reporting month covered" type="month" min="2000-01" max="2099-12" disabled={loading} />
          <Field name="file" label="Canonical rent-roll CSV" type="file" accept=".csv,text/csv" disabled={loading} />
        </div>
      </CommandForm>
    </div>
      {result && <section className="stack-tight ops-preview" aria-label="Import preview">
        <h3>{preview.input.name} Â· {periodLabel(result.period)}</h3>
        {result.prior ? <p role="status">This file was imported on {dayLabel(result.prior.imported_at)}.</p> :
          <p role="status">{result.unitsAdded} new units Â· {result.leasesAdded} new tenancies Â· {result.issues.length} validation issues</p>}
        {result.issues.length > 0 && <ul className="pilot-error" role="alert">{result.issues.map((issue, i) =>
          <li key={i}>{issue.line ? 'Line ' + issue.line + ' Â· ' : ''}{issue.message}</li>)}</ul>}
        <Table title="Register import rows" labels={['Line', 'Unit', 'Occupancy', 'Planned change']} rows={result.rows.map(row => [
          row.line, row.line, unitName({ block: row.block, code: row.unit }), row.occupancy === 'occupied' ? 'Occupied' : 'Vacant',
          [row.addUnit && 'Add unit', row.addLease && 'Add tenancy'].filter(Boolean).join(' Â· ') || 'Keep existing record',
        ])} />
        {stale && <p className="pilot-info" role="status">The property changed. Preview the file again before confirming.</p>}
        {!result.prior && <Button tone="primary" icon="check" className="pilot-copy" disabled={busy || stale || result.issues.length > 0}
          onClick={async () => {
            if (await send('import-register', { ...preview.input, previewHash: result.hash })) setPreview(null);
          }}>Confirm import</Button>}
      </section>}
    </Reveal>
    {model.registerImports?.length > 0 && <Table title="Recent register imports" labels={['Source', 'Month', 'Imported', 'Units added', 'Tenancies added']}
      rows={model.registerImports.map(row => [row.id, <a href={apiBase + '/properties/' + model.id + '/register-imports/' + row.id}>{row.filename}</a>,
        periodLabel(row.period), dayLabel(row.imported), row.units, row.tenancies])} />}
  </div>;
}

function Terms({ term, referenceRequired = true }) {
  return <div className="pilot-form-grid">
    <Field name="start" label={term ? 'Renewal start date' : 'Lease start date'} type="date" defaultValue={term?.end ?? ''} />
    <Field name="end" label="End date (exclusive)" type="date" required={false} />
    <Field name="reference" label={referenceRequired ? 'Collection reference' : 'Existing reference (leave blank to use the approved channel)'}
      maxLength={80} defaultValue={term?.reference} required={referenceRequired} />
    <Field name="dueDay" label="Due day" type="number" min="1" max="28" defaultValue={term?.dueDay ?? 5} />
    <Amount name="rent" label="Monthly rent (KSh)" value={term?.rent} />
    <Amount name="water" label="Fixed utility (KSh)" value={term?.water ?? 0} />
    <Amount name="deposit" label="Required deposit (KSh)" value={term?.deposit ?? 0} />
  </div>;
}

function TenancyCard({ lease, model, send, busy, target }) {
  const term = lease.terms.at(-1);
  const unit = model.units.find(row => row.id === lease.unit);
  const editing = walkRoles.includes(model.role);
  const current = lease.terms.some(row => covers(row, todayInKenya()));
  return <details id={lease.id} className="pilot-disclosure ops-record" open={target === lease.id || undefined}>
    <summary><span><strong>{lease.name}</strong> Â· {unit ? unitName(unit) : 'Unit'} Â· {term.reference}</span>
      <Status state={current ? 'approved' : lease.movedOut ? 'closed' : 'draft'} label={current ? 'Active' : lease.movedOut ? 'Moved out' : 'Scheduled or ended'} /></summary>
    <div className="stack-tight">
      {lease.contact && <p className="muted">Verified contact record {lease.contact}</p>}
      <Table title="Lease history" labels={['From', 'Until', 'Rent', 'Utility', 'Collection reference']}
        rows={lease.terms.map(row => [row.start, dayLabel(row.start), row.end ? dayLabel(row.end) : 'Open term', kes(row.rent), kes(row.water), row.reference])} />
      {!!lease.collectionReferences?.length && <Table title="Approved and historical payment references" labels={['Reference', 'Effective from', 'Until', 'Status']}
        rows={lease.collectionReferences.map((row, index) => ['collection-reference-' + index, row.reference, dayLabel(row.effectiveFrom),
          row.effectiveTo ? dayLabel(row.effectiveTo) : 'Open', row.status === 'approved' ? 'Approved' : 'Historical'])} />}
      {lease.movedOut && <div className="pilot-info">
        <strong>Move-out on {dayLabel(lease.movedOut.date)}</strong><p>{lease.movedOut.note}</p>
        {lease.movedOut.financeReviewed && <p>Finance reviewed Â· {lease.movedOut.financeReviewed.note}</p>}
      </div>}
      {editing && !lease.movedOut && <>
        <Reveal label="Record a lease renewal"><CommandForm label="Save renewal" busy={busy} amounts={['rent', 'water', 'deposit']} numbers={['dueDay']}
          run={input => send('lease-renew', { ...input, id: lease.id })}><Terms term={term} /></CommandForm></Reveal>
        <Reveal label="Review move-out"><CommandForm label="Confirm move-out" busy={busy} run={input => send('lease-move-out', { ...input, id: lease.id })}>
          <Field name="date" label="Move-out date" type="date" /><Note label="Handover note" />
        </CommandForm></Reveal>
      </>}
      {!lease.movedOut && <CollectionReferenceOverride lease={lease} model={model} send={send} busy={busy} />}
      {lease.movedOut && !lease.movedOut.financeReviewed && moneyRoles.includes(model.role) &&
        <Reveal label="Review outstanding rent and deposits"><CommandForm label="Save finance review" busy={busy}
          run={input => send('move-out-review', { ...input, id: lease.id })}><Note label="Balance and refund decision" /></CommandForm></Reveal>}
    </div>
  </details>;
}

function NewTenancyForm({ model, send, busy, initialUnit }) {
  const channels = model.collection?.channels?.filter(row => row.active) ?? [];
  const canChooseChannel = ['operator', 'finance'].includes(model.role);
  const initialChannel = channels.find(row => row.primary)?.id ?? channels[0]?.id ?? '';
  const [unitId, setUnitId] = useState(() => model.units.some(row => row.id === initialUnit) ? initialUnit : '');
  const [channelId, setChannelId] = useState(initialChannel);
  const unit = model.units.find(row => row.id === unitId);
  const channel = channels.find(row => row.id === channelId);
  let generated = null;
  if (channel?.referenceMode === 'structured' && unit) {
    try { generated = structuredReferenceForUnit(channel, unit)?.reference ?? null; } catch { generated = null; }
  }
  const referenceRequired = !channel || channel.referenceMode === 'lease';
  return <CommandForm label="Save tenancy" busy={busy} amounts={['rent', 'water', 'deposit']} numbers={['dueDay']}
    run={input => send('lease-create', input)}>
    <div className="pilot-form-grid"><Select name="unit" label="Unit" value={unitId} onChange={event => setUnitId(event.target.value)} items={unitOptions(model.units)} />
      {canChooseChannel && channels.length > 0 && <Select name="channel" label="Approved payment channel" value={channelId}
        onChange={event => setChannelId(event.target.value)} placeholder={null}
        items={channels.map(row => [row.id, row.label + ' Â· ' + row.paybill])} />}
      <Field name="name" label="Tenant name or alias" maxLength={90} />
      <Field name="contact" label="Verified contact record reference" maxLength={128} />
      <Select name="locale" label="Preferred language" defaultValue="en" placeholder={null} items={[[ 'en', 'English'], ['sw', 'Kiswahili']]} />
    </div>
    {channel?.referenceMode === 'structured' && <p className="pilot-info" aria-live="polite">
      {generated ? 'Generated account number: ' + generated : 'Add this unitâ€™s actual house number and configure its explicit building code before payment instructions can be generated.'}
    </p>}
    {channel?.referenceMode === 'fixed' && <p className="pilot-info">This tenancy will use the channelâ€™s reviewed fixed account reference.</p>}
    <Terms referenceRequired={referenceRequired} />
  </CommandForm>;
}

export function Tenancies({ model, send, busy, target, go, initialUnit }) {
  const [query, setQuery] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);
  const shown = model.tenancies.filter(lease => (!onlyActive || lease.terms.some(term => covers(term, todayInKenya()))) &&
    [lease.name, ...lease.terms.map(term => term.reference), unitName(model.units.find(row => row.id === lease.unit) ?? {})]
      .some(text => text.toLowerCase().includes(query.toLowerCase().trim())));
  return <Panel title="Tenancy register" subtitle="Lease dates, collection references and move-out decisions." action={<Button icon="buildings" onClick={() => go({ view: 'units', scope: model.id })}>Units</Button>}>
    {walkRoles.includes(model.role) && <Reveal label="Add a tenancy" id="new-tenancy">
      {model.units.length ? <NewTenancyForm key={initialUnit ?? 'new'} model={model} send={send} busy={busy} initialUnit={initialUnit} /> : <p>Add a unit before recording its tenancy.</p>}
    </Reveal>}
    <div className="ops-filters"><Field label="Find a tenant, unit or reference" value={query} onChange={event => setQuery(event.target.value)} required={false} type="search" />
      <label className="pilot-check"><input type="checkbox" checked={onlyActive} onChange={event => setOnlyActive(event.target.checked)} />Active tenancies only</label></div>
    {shown.length ? shown.map(lease => <TenancyCard key={lease.id} lease={lease} model={model} send={send} busy={busy} target={target} />)
      : <p className="muted">No tenancies match this view.</p>}
  </Panel>;
}
