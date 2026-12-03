import { useState } from 'react';
import { meterKinds, readingFromInput } from '../../../shared/meters.mjs';
import { todayInKenya, unitName } from '../../../shared/operations.mjs';
import { dayLabel, periodLabel } from '../../lib/format.mjs';
import { useFieldDrafts } from '../../lib/field-drafts.js';
import { DraftTray } from './drafts.jsx';
import { CommandForm, Field, Note, Panel, Reveal, Select, Status, Timeline, unitOptions } from './forms.jsx';

const readingLabel = value => String(value / 1000);
const readingStatus = { review: 'Awaiting review', returned: 'Correction requested', approved: 'Approved' };

function ReadingForm({ row, model, busy, send, drafts }) {
  const today = todayInKenya();
  const [previous, setPrevious] = useState(row ? readingLabel(row.previous_value) : '');
  const [current, setCurrent] = useState(row ? readingLabel(row.current_value) : '');
  const start = readingFromInput(previous);
  const end = readingFromInput(current);
  return <CommandForm label="Submit reading" busy={busy} reset={!row}
    submitDisabled={drafts && !drafts.online}
    saveDraft={drafts ? input => drafts.save('meter-submit', { ...input, ...(row && { id: row.id }) }) : undefined}
    run={async input => {
      const result = await send('meter-submit', { ...input, ...(row && { id: row.id }) });
      if (result && !row) {
        setPrevious('');
        setCurrent('');
      }
      return result;
    }}>
    <div className="pilot-form-grid">
      {!row && <>
        <Select name="unit" label="Unit or common area" items={unitOptions(model.units)} />
        <Select name="kind" label="Utility" items={Object.entries(meterKinds)} />
        <Field name="code" label="Meter ID" maxLength={40} />
        <Field name="period" label="Reading month" type="month" defaultValue={today.slice(0, 7)} min="2000-01" max={today.slice(0, 7)} />
      </>}
      <Field name="observed" label="Reading date" type="date" defaultValue={row?.observed_on ?? today} max={today} />
      <Field name="previous" label="Previous reading" value={previous} onChange={event => setPrevious(event.target.value)}
        inputMode="decimal" pattern="[0-9]{1,9}([.][0-9]{1,3})?" />
      <Field name="current" label="Current reading" value={current} onChange={event => setCurrent(event.target.value)}
        inputMode="decimal" pattern="[0-9]{1,9}([.][0-9]{1,3})?" />
      <Field name="evidence" label="Photo or register reference" maxLength={120} defaultValue={row?.details.evidence} />
    </div>
    <Note label="Field note (optional)" required={false} maxLength={350} defaultValue={row?.details.note} />
    {start != null && end != null && (end >= start
      ? <p className="pilot-info">Usage recorded · {readingLabel(end - start)}</p>
      : <p className="pilot-error">The current value is lower. For a replacement, use the new meter ID.</p>)}
  </CommandForm>;
}

export function MeterReadings({ model, busy, send, target }) {
  const [period, setPeriod] = useState('');
  const [filter, setFilter] = useState('');
  const field = model.role === 'caretaker';
  const drafts = useFieldDrafts(model);
  const properties = { model, busy, send, drafts: field ? drafts : undefined };
  const periods = [...new Set(model.readings.map(row => row.period))];
  const displayed = model.readings.filter(row => row.id === target || (!period || period === row.period) && (!filter || filter === row.status));
  return <div className="stack">
    <header className="pilot-book-head"><div><h1>Meter readings</h1><p>Record water and electricity readings, review evidence and confirm usage.</p></div></header>
    <Panel title="Property readings" subtitle="Utility bills continue to use the fixed amounts recorded on the lease.">
      {model.units.length ? <Reveal label="Record a meter reading" id="new-reading"><ReadingForm {...properties} /></Reveal>
        : <p className="muted">Add or get assigned a unit to record a reading.</p>}
      {model.readings.length > 0 && <div className="pilot-form-grid">
        <Select label="Reading month" value={period} onChange={event => setPeriod(event.target.value)}
          placeholder="All months" required={false} items={periods.map(value => [value, periodLabel(value)])} />
        <Select label="Review status" value={filter} onChange={event => setFilter(event.target.value)}
          placeholder="All statuses" required={false} items={Object.entries(readingStatus)} />
      </div>}
      {displayed.map(row => <details className="pilot-disclosure ops-record" id={row.id} key={row.id} open={target === row.id || undefined}>
        <summary><span><strong>{row.meter_code}</strong> · {unitName(model.units.find(unit => unit.id === row.unit_id) ?? {})} · {periodLabel(row.period)}</span>
          <Status state={row.status} label={readingStatus[row.status]} /></summary>
        <div className="stack-tight">
          <p>{meterKinds[row.kind]} · {dayLabel(row.observed_on)}</p>
          <dl className="ops-readings-values">{[['Previous', row.previous_value], ['Current', row.current_value], ['Usage', row.current_value - row.previous_value]]
            .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{readingLabel(value)}</dd></div>)}</dl>
          <p>{row.details.evidence}</p>{row.details.note && <p>{row.details.note}</p>}
          <Timeline rows={row.history} translate={readingStatus} />
          {!field && !row.mine && row.status === 'review' && <CommandForm label="Save reading review" busy={busy}
            run={input => send('meter-review', { ...input, id: row.id })}>
            <Select name="decision" label="Decision" items={[[ 'approved', 'Approve reading'], ['returned', 'Return for correction']]} />
            <Note label="Review note" required={false} maxLength={350} />
          </CommandForm>}
          {row.mine && row.status === 'returned' && <Reveal label="Correct the reading"><ReadingForm {...properties} row={row} /></Reveal>}
        </div>
      </details>)}
      {!displayed.length && <p className="muted">{model.readings.length > 0 ? 'No readings match your filters.' : 'No meter readings for this property yet.'}</p>}
    </Panel>
    {field && <DraftTray drafts={drafts} send={send} busy={busy} version={model.version} />}
  </div>;
}
