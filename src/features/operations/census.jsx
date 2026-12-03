import { useState } from 'react';
import { censusReviewRoles, checkOccupancy, checkRecords, todayInKenya, unitConditions, unitName } from '../../../shared/operations.mjs';
import { Button } from '../../components.jsx';
import { dayLabel } from '../../lib/format.mjs';
import { ConfirmAction } from '../books/BookForms.jsx';
import { CommandForm, Field, Note, Panel, Reveal, Select, Status, Timeline, unitOptions } from './forms.jsx';
import { UnitFields } from './register.jsx';

const labels = { draft: 'Draft', review: 'Ready for review', returned: 'Needs changes', published: 'In the unit register' };
const byStatus = { review: 0, returned: 1, draft: 2, published: 3 };

function CheckForm({ check, units, send, busy, saved }) {
  const [unitId, setUnitId] = useState(check?.unitId ?? '');
  const details = check?.details;
  const today = todayInKenya();
  return <CommandForm label={check ? 'Save changes' : 'Save draft'} busy={busy} reset={!check} run={async input => {
    const result = await send('census-save', { ...input, id: check?.id });
    if (result && !check) {
      setUnitId('');
      saved(result.target);
    }
    return result;
  }}>
    <div className="pilot-form-grid">
      <Select name="unitId" label="Which unit are you checking?" items={[[ '', 'A new unit' ], ...unitOptions(units)]}
        placeholder={null} required={false} value={unitId} onChange={event => setUnitId(event.target.value)} />
      <Field name="observedOn" label="Date checked" type="date" max={today} required={false} defaultValue={details ? details.observedOn ?? '' : today} />
      {!unitId && <UnitFields unit={details} />}
      <Select name="occupancy" label="Occupancy when you checked" items={Object.entries(checkOccupancy)} placeholder={null} defaultValue={details?.occupancy ?? 'unknown'} />
      <Select name="condition" label="Unit condition" items={Object.entries(unitConditions)} placeholder={null} defaultValue={details?.condition ?? 'unknown'} />
      <Select name="records" label="Tenancy records" items={Object.entries(checkRecords)} placeholder={null} defaultValue={details?.records ?? 'unknown'} />
      <Field name="source" label="Record you checked (optional)" maxLength={120} required={false} defaultValue={details?.source} placeholder="e.g. Notebook page 14" />
    </div>
    <Note label="Notes or details that need checking (optional)" required={false} defaultValue={details?.note} />
  </CommandForm>;
}

function CheckCard({ check, model, send, go, busy }) {
  const { details, status } = check;
  const edit = check.mine && ['draft', 'returned'].includes(status);
  const review = status === 'review' && censusReviewRoles.includes(model.role);
  const run = (action, input) => send(action, { id: check.id, ...input });
  return <details className="pilot-disclosure ops-record census-check" id={check.id}>
    <summary><span>Unit {unitName(details)}</span> <Status state={status === 'published' ? 'approved' : status} label={labels[status]} /></summary>
    <div className="stack">
      <dl className="property-facts">
        <div><dt>Date checked</dt><dd>{details.observedOn ? dayLabel(details.observedOn) : 'To add'}</dd></div>
        <div><dt>Occupancy when checked</dt><dd>{checkOccupancy[details.occupancy]}</dd></div>
        <div><dt>Unit condition</dt><dd>{unitConditions[details.condition]}</dd></div>
        <div><dt>Tenancy records</dt><dd>{checkRecords[details.records]}</dd></div>
        {details.source && <div><dt>Record checked</dt><dd>{details.source}</dd></div>}
      </dl>
      {details.note && <p className="ops-preline">{details.note}</p>}
      {edit && <>
        <div className="inline"><Button tone="primary" icon="check" disabled={busy} onClick={() => run('census-submit')}>Send for review</Button></div>
        <Reveal label="Edit this check"><CheckForm check={check} units={model.units} send={send} busy={busy} /></Reveal>
        <Reveal label="Discard this check">
          <ConfirmAction label="Discard check" detail="Discard this saved check." busy={busy} run={() => run('census-discard')} />
        </Reveal>
      </>}
      {review && <>
        <div className="inline"><Button tone="primary" icon="check" disabled={busy} onClick={() => run('census-publish')}>
          {check.unitId ? 'Confirm unit check' : 'Add to unit register'}
        </Button></div>
        <Reveal label="Send back for changes"><CommandForm label="Send back" busy={busy} run={input => run('census-return', input)}>
          <Note label="What needs to change?" />
        </CommandForm></Reveal>
      </>}
      {status === 'published' && <div className="inline">
        <Button icon="buildings" onClick={() => go({ view: 'units', scope: model.id, target: check.unitId })}>View unit in register</Button>
      </div>}
      <Timeline rows={check.history} translate={labels} />
    </div>
  </details>;
}

export function Census({ model, target, send, busy, go }) {
  const [query, setQuery] = useState('');
  const checks = model.census ?? [];
  const shown = checks.filter(check => check.id === target || unitName(check.details).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => byStatus[a.status] - byStatus[b.status] || b.updated.localeCompare(a.updated));
  return <div className="stack">
    <header className="pilot-book-head">
      <div><h1>Property check</h1><p>Record which units are occupied, vacant or still to check.</p></div>
      <Button icon="buildings" onClick={() => go({ view: 'units', scope: model.id })}>Unit register</Button>
    </header>
    <Panel title="Check a unit">
      <Reveal label="Start a unit check" id="new-unit-check">
        <CheckForm units={model.units} send={send} busy={busy}
          saved={id => go({ view: 'census', scope: model.id, target: id }, { keepStatus: true })} />
      </Reveal>
    </Panel>
    <Panel title="Saved unit checks">
      {checks.length > 0 && <Field label="Find a saved check by unit" type="search" required={false} value={query} onChange={event => setQuery(event.target.value)} />}
      {shown.length ? shown.map(check => <CheckCard key={check.id} check={check} model={model} send={send} go={go} busy={busy} />)
        : <p className="muted">{checks.length ? 'No saved checks match your search.' : 'No unit checks yet. Save a draft to pick up where you left off.'}</p>}
    </Panel>
  </div>;
}
