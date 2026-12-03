import { useState } from 'react';
import { Button, Icon, Tag } from '../../components.jsx';
import { checkCadence, checkResult, checklistManagers, checkStatus } from '../../../shared/checklists.mjs';
import { unitName } from '../../../shared/operations.mjs';
import { dayLabel } from '../../lib/format.mjs';
import { useFieldDrafts } from '../../lib/field-drafts.js';
import { DraftTray } from './drafts.jsx';
import { CommandForm, Field, Note, Panel, Reveal, Select, Status, Timeline, unitOptions } from './forms.jsx';

function NewSchedule({ model, send, busy, today }) {
  const [items, setItems] = useState([1]);
  const [unit, setUnit] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  const assigned = model.assignees?.filter(row => row.role === 'caretaker' && row.units.length) ?? [];
  const units = model.units.filter(unit => assigned.some(row => row.units.includes(unit.id)));
  const caretakers = assigned.filter(row => row.units.includes(unit));
  if (!units.length) return <div className="pilot-info">Activate a caretaker and assign at least one unit in Property access before scheduling a checklist.</div>;
  return <Reveal label="Create a checklist schedule" id="new-checklist">
    <CommandForm key={formVersion} label="Create schedule" busy={busy} reset={false} read={(input, form) => ({
      title: input.title, unit: input.unit, assignee: input.assignee, start: input.start, cadence: input.cadence,
      items: items.map(id => ({ label: form.get('item-' + id), critical: form.has('critical-' + id) })),
    })} run={async input => {
      const result = await send('checklist-create', input);
      if (result) {
        setItems([1]);
        setUnit('');
        setFormVersion(value => value + 1);
      }
      return result;
    }}>
      <Field name="title" label="Checklist name" placeholder="e.g. Morning building walk" maxLength={100} />
      <div className="pilot-form-grid">
        <Select name="unit" label="Unit or common area" items={unitOptions(units)} value={unit} onChange={event => setUnit(event.target.value)} />
        <Select key={unit} name="assignee" label="Assigned caretaker" items={caretakers.map(row => [row.subject, row.name])} disabled={!unit} />
        <Field name="start" label="First due on" type="date" defaultValue={today} min={today} />
        <Select name="cadence" label="Repeat" items={Object.entries(checkCadence)} defaultValue="once" placeholder={null} />
      </div>
      <fieldset className="ops-check-items">
        <legend>What should the caretaker check?</legend>
        {items.map((id, index) => <div className="ops-check-edit" key={id}>
          <Field name={'item-' + id} label={'Item ' + (index + 1)} maxLength={90} />
          <label className="pilot-check"><input type="checkbox" name={'critical-' + id} /> Escalate urgently if failed</label>
          {items.length > 1 && <Button tone="ghost" aria-label={'Remove item ' + (index + 1)}
            onClick={() => setItems(current => current.filter(item => item !== id))}>Remove</Button>}
        </div>)}
        {items.length < 8 && <Button tone="ghost" icon="plus" onClick={() => setItems(current => [...current, Math.max(...current) + 1])}>Add an item</Button>}
      </fieldset>
    </CommandForm>
  </Reveal>;
}

function ChecklistRun({ model, record, template, today, target, send, busy, go, drafts }) {
  const field = model.role === 'caretaker';
  const canEdit = field && record.due <= today && ['scheduled', 'overdue', 'in_progress', 'returned'].includes(record.status);
  const previous = new Map(record.responses.map(row => [row.id, row]));
  const params = { template: template.id, due: record.due };
  const location = unitName(model.units.find(row => row.id === template.unit_id) ?? {});
  return <details className="pilot-disclosure ops-record ops-check-run" id={record.id} key={record.id} open={record.id === target || undefined}>
    <summary><span><strong>{template.title}</strong><small>{location} · {dayLabel(record.due)}{!field && ' · ' + template.assigneeName}</small></span>
      <Status state={record.status} label={checkStatus[record.status]} /></summary>
    <div className="stack-tight">
      {canEdit ? <CommandForm key={record.updated ?? 'initial'} label="Submit checklist" secondary="Save progress" busy={busy} reset={false}
        submitDisabled={!drafts.online} saveDraft={({ responses }) => drafts.save('checklist-save', { ...params, responses })}
        read={(_input, form, button) => ({ action: button?.value === 'progress' ? 'checklist-save' : 'checklist-submit',
          responses: template.items.map(item => ({
            id: item.id, result: form.get('result-' + item.id), note: form.get('note-' + item.id), evidence: form.get('evidence-' + item.id),
          })) })}
        run={({ action, responses }) => send(action, { ...params, responses })}>
        <p className="muted">Add an observation for any failed or skipped item. Failed items open a repair request.</p>
        {template.items.map(item => <fieldset className="ops-check-items" key={item.id}>
          <legend>{item.label}{item.critical ? ' · Critical' : ''}</legend>
          <div className="pilot-form-grid">
            <Select name={'result-' + item.id} label="Result" placeholder="Choose a result" required={false}
              items={Object.entries(checkResult)} defaultValue={previous.get(item.id)?.result} />
            <Field name={'evidence-' + item.id} label="Evidence reference (optional)" maxLength={120} required={false}
              defaultValue={previous.get(item.id)?.evidence} />
          </div>
          <Note name={'note-' + item.id} label="Observation" required={false} maxLength={300} defaultValue={previous.get(item.id)?.note} />
        </fieldset>)}
      </CommandForm> : <ul className="ops-check-results">
        {template.items.map(item => {
          const response = previous.get(item.id);
          return <li key={item.id}><div><strong>{item.label}</strong>{item.critical && <small>Critical</small>}</div>
            {response?.result && <Tag tone={response.result === 'fail' ? 'amber' : 'green'} dot={false}>{checkResult[response.result]}</Tag>}
            {response?.note && <p>{response.note}</p>}
            {response?.evidence && <small>Evidence · {response.evidence}</small>}
          </li>;
        })}
      </ul>}
      {record.responses.filter(row => row.repair && model.repairs.some(repair => repair.id === row.repair)).map(row =>
        <Button className="pilot-copy" tone="ghost" icon="wrench" key={row.id} onClick={() => go(field
          ? { view: 'portal', scope: model.id, tab: 'Repairs', target: row.repair } : { view: 'repairs', scope: model.id, target: row.repair })}>
          Repair · {template.items.find(item => item.id === row.id)?.label}
        </Button>)}
      {record.history.length > 0 && <Timeline rows={record.history} translate={checkStatus} />}
      {!field && record.status === 'review' && <CommandForm label="Save review" busy={busy}
        run={input => send('checklist-review', { ...params, ...input })}>
        <Select name="decision" label="Decision" items={[[ 'approved', 'Approve checklist'], ['returned', 'Return to caretaker']]} />
        <Note label="Review note" required={false} />
      </CommandForm>}
    </div>
  </details>;
}

export function Checklists({ model, busy, send, target, go }) {
  const managing = checklistManagers.includes(model.role);
  const drafts = useFieldDrafts(model);
  const { templates, runs, today } = model.checklists;
  const [filter, setFilter] = useState(managing ? 'review' : 'due');
  const templateById = new Map(templates.map(item => [item.id, item]));
  const due = runs.filter(run => run.due <= today && ['scheduled', 'overdue', 'in_progress', 'returned'].includes(run.status));
  const review = runs.filter(run => run.status === 'review');
  const upcoming = runs.filter(run => run.due > today);
  const approved = runs.filter(run => run.status === 'approved');
  const groups = { due, review, upcoming, approved };
  const labels = { due: 'Needs action', review: 'Awaiting review', upcoming: 'Upcoming', approved: 'Approved' };
  const visible = [...groups[filter]];
  const focused = runs.find(run => run.id === target);
  if (focused && !visible.some(run => run.id === focused.id)) visible.unshift(focused);
  return <div className="stack">
    <header className="pilot-book-head"><div><h1>Checklists</h1><p>{managing ? 'Schedule routine checks and review completed work.' : 'Complete your assigned checks and report anything that needs repair.'}</p></div></header>
    <div className="ops-work-summary" aria-label="Checklist status">
      {Object.entries(labels).map(([id, label]) => <button type="button" key={id} aria-pressed={filter === id}
        onClick={() => setFilter(id)}><span>{label}</span><strong>{groups[id].length}</strong></button>)}
    </div>
    <Panel title={labels[filter]} subtitle={filter === 'approved' ? 'Completed checks from the past four weeks.' : undefined}>
      {visible.map(record => <ChecklistRun key={record.id} {...{ model, record, today, target, send, busy, go, drafts }} template={templateById.get(record.template)} />)}
      {!visible.length && <div className="ops-empty"><Icon name="checklist" size={22} /><p>{filter === 'review' ? 'No checklists waiting for review.' :
        filter === 'due' ? 'No checklists due for this property.' : filter === 'upcoming' ? 'No checks scheduled next.' : 'No recently approved checklists.'}</p></div>}
    </Panel>
    {!managing && <DraftTray drafts={drafts} send={send} busy={busy} version={model.version} />}
    {managing && <Panel title="Checklist schedules" subtitle="Each schedule uses the same confirmed items for every due date.">
      <NewSchedule model={model} send={send} busy={busy} today={today} />
      {templates.filter(item => !item.stopped_on).map(item => <Reveal key={item.id} id={item.id} label={item.title + ' · ' + checkCadence[item.cadence]}>
        <p>{item.assigneeName} · {unitName(model.units.find(unit => unit.id === item.unit_id) ?? {})} · Starts {dayLabel(item.starts_on)}</p>
        <ul>{item.items.map(row => <li key={row.id}>{row.label}{row.critical && ' · Critical'}</li>)}</ul>
        <CommandForm label="Stop future checks" busy={busy} run={() => send('checklist-stop', { template: item.id })}>
          <label className="pilot-check"><input type="checkbox" required /> Confirm ending this schedule</label>
        </CommandForm>
      </Reveal>)}
    </Panel>}
  </div>;
}
