import { useState } from 'react';
import { Button, TabBar } from '../../components.jsx';
import { unitName } from '../../../shared/operations.mjs';
import { dayLabel } from '../../lib/format.mjs';
import { CommandForm, Field, Note, Panel, Reveal, Select, Status, Timeline, unitOptions } from './forms.jsx';
import { EvidenceFiles } from './evidence.jsx';
import { RepairOverview } from './SimpleOperations.jsx';
import { QuickForm } from './QuickForm.jsx';

const advance = {
  assigned: [['in_progress', 'Start work'], ['done', 'Mark work done'], ['new', 'Unassign']],
  in_progress: [['done', 'Mark work done'], ['assigned', 'Reassign']],
  done: [['closed', 'Close repair'], ['assigned', 'Return to work']],
  closed: [['assigned', 'Reopen and assign'], ['new', 'Reopen without assignment']],
  new: [['assigned', 'Assign repair']],
};

export function RepairRequest({ model, send, busy, tenant, t = value => value, saveDraft, offline, onSuccess }) {
  return <CommandForm label={t('Submit repair request')} busy={busy} run={async input => {
    const result = await send('repair-create', input);
    if (result) onSuccess?.(result);
    return result;
  }} saveDraft={saveDraft} submitDisabled={offline}>
    {!tenant && <Select name="unit" label={t('Unit')} items={unitOptions(model.units)} />}
    <Field name="title" label={t('Repair title')} maxLength={100} />
    <fieldset className="ops-priority-choices"><legend>{t('Priority')}</legend>
      {[['normal', t('Normal')], ['urgent', t('Urgent')]].map(([value, label]) => <label key={value}><input type="radio" name="priority" value={value} defaultChecked={value === 'normal'} required />{label}</label>)}
    </fieldset>
    <Note name="detail" label={t('Describe the problem')} />
  </CommandForm>;
}

function RepairRecord({ record, model, send, busy, target, t, drafts }) {
  const tenant = model.role === 'tenant';
  const field = model.role === 'caretaker';
  const manager = ['operator', 'manager'].includes(model.role);
  const actions = advance[record.status].filter(([id]) => !field || ['in_progress', 'done'].includes(id));
  const [step, setStep] = useState(actions[0]?.[0] ?? '');
  const next = actions.some(([id]) => id === step) ? step : actions[0]?.[0] ?? '';
  const unit = model.units.find(unit => unit.id === record.unit);
  const assignees = (model.assignees ?? []).filter(row => row.role !== 'caretaker' || row.units.includes(record.unit));
  return <details className="pilot-disclosure ops-record" id={record.id} open={target === record.id || undefined}>
    <summary><span><strong>{record.title}</strong>{unit ? ' · ' + unitName(unit) : ''}</span>
      <Status state={record.status} label={t({ new: 'Reported', assigned: 'Assigned', in_progress: 'In progress', done: 'Work done', closed: 'Closed' }[record.status])} /></summary>
    <div className="stack-tight">
      <p>{record.detail}</p><small className="muted">{t(record.priority === 'urgent' ? 'Urgent' : 'Normal')} · {dayLabel(record.at)}</small>
      <Timeline rows={record.history} publicOnly={tenant} translate={Object.fromEntries(Object.entries({ new: 'Reported', assigned: 'Assigned', in_progress: 'In progress', done: 'Work done', closed: 'Closed' }).map(([key, value]) => [key, t(value)]))} />
      <EvidenceFiles model={model} kind="repair" recordId={record.id} send={send} busy={busy} offline={drafts?.online === false} t={t} />
      {actions.length > 0 && (manager || field && record.assignee === model.subject) &&
        <CommandForm label={t('Save repair update')} busy={busy} run={input => send('repair-update', { ...input, id: record.id })} reset={false} submitDisabled={drafts?.online === false}
          saveDraft={drafts ? input => drafts.save('repair-update', { ...input, id: record.id }) : undefined}>
          <Select name="status" label={t('Next step')} items={actions.map(([id, label]) => [id, t(label)])} value={next} placeholder={null}
            onChange={event => setStep(event.target.value)} />
          {next === 'assigned' && manager && <Select name="assignee" label="Assigned to" defaultValue={record.assignee ?? ''}
            items={assignees.map(row => [row.subject, row.name])} />}
          <Note label={t('Work update')} required={false} /><Note name="tenantNote" label={t('Update visible to the tenant')} required={false} />
        </CommandForm>}
    </div>
  </details>;
}

export function Repairs({ model, send, busy, target, t = value => value, drafts, go, hideCreate = false, simpleOwner }) {
  const [filter, setFilter] = useState('open');
  const tenant = model.role === 'tenant';
  const field = model.role === 'caretaker';
  const selected = model.repairs.filter(row => row.id === target || filter === 'all' || filter === 'open' && row.status !== 'closed' || filter === row.status);
  const manager = ['operator', 'manager'].includes(model.role);
  return <div className="stack">
    {simpleOwner && !tenant && !field && <RepairOverview rows={model.repairs} filter={filter} setFilter={setFilter}
      create={model.units.length && !hideCreate ? () => go({view:'repairs',scope:model.id,membership:model.membership,target:'new-repair'}) : null}/>}
    <Panel title={t(tenant ? 'Your repair requests' : field ? 'Assigned jobs' : 'Repairs')} subtitle={tenant ? undefined : t('Open a job to see its work and handover history.')}>
      {(tenant || model.units.length > 0) && !hideCreate && <QuickForm simpleOwner={simpleOwner || field} target={target} busy={busy} label={t('Request a repair')} id="new-repair"><RepairRequest model={model} send={send} busy={busy} tenant={tenant} t={t} offline={drafts?.online === false}
        saveDraft={field && drafts ? input => drafts.save('repair-create', input) : undefined} /></QuickForm>}
      <TabBar label={t('Show repairs')} items={[{ id: 'open', label: t('Open') }, { id: 'closed', label: t('Closed') }, { id: 'all', label: t('All') }]} active={filter} onChange={setFilter} />
      {selected.map(record => <RepairRecord key={record.id} model={model} record={record} send={send} busy={busy} target={target} t={t} drafts={drafts} />)}
      {!selected.length && <p className="muted">{t('No repairs in this view.')}</p>}
    </Panel>
    {(manager || field) && <Panel title={t('Field notes')}>
      {model.units.length > 0 && <Reveal label={t('Add a field note')}>
        <CommandForm label={t('Submit field note')} run={input => send('field-note', input)} busy={busy} submitDisabled={drafts?.online === false} saveDraft={field && drafts ? input => drafts.save('field-note', input) : undefined}>
          <Select name="unit" label={t('Unit')} items={unitOptions(model.units)} />
          <Select name="kind" label={t('Note type')} items={['Reading', 'Inspection', 'Handover'].map(item => [item, t(item)])} />
          <Note label={t('Observation')} />
        </CommandForm>
      </Reveal>}
      {model.fieldNotes.map(note => <div id={note.id} tabIndex={-1} className="ops-note" key={note.id}>
        <strong>{t(note.kind)} · {unitName(model.units.find(unit => unit.id === note.unit) ?? {})}</strong><p>{note.note}</p><small>{note.by} · {dayLabel(note.at)}</small>
      </div>)}
      {!model.fieldNotes.length && <p className="muted">{t('No field notes yet.')}</p>}
    </Panel>}
    {go && manager && <Button tone="ghost" icon="right" className="pilot-copy" onClick={() => go({ view: 'owner-finance', scope: model.id })}>Open property expenses</Button>}
  </div>;
}
