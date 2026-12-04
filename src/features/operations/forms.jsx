import { useState } from 'react';
import { Button, SectionHeading, Tag } from '../../components.jsx';
import { Field } from '../books/BookForms.jsx';
import { dayLabel, kes } from '../../lib/format.mjs';
import { minorFromInput, unitName } from '../../../shared/operations.mjs';

export { Field };

export function Select({ name, label, items, placeholder = 'Choose an option', required = true, value, defaultValue = '', ...props }) {
  return <label className="pilot-field"><span>{label}</span>
    <select name={name} required={required} {...(value == null ? { defaultValue } : { value })} {...props}>
      {placeholder && <option value="">{placeholder}</option>}
      {items.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select>
  </label>;
}

export function Note({ name = 'note', label, required = true, ...props }) {
  return <label className="pilot-field"><span>{label}</span><textarea name={name} required={required} rows={3} maxLength={500} {...props} /></label>;
}

export function Amount({ label, name = 'amount', value, ...props }) {
  return <Field name={name} label={label} defaultValue={value == null ? '' : String(value / 100)}
    inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" {...props} />;
}

export function Panel({ title, subtitle, action, children, id, className = '' }) {
  return <section id={id} tabIndex={id ? -1 : undefined} className={'card card-pad stack ' + className}>
    <SectionHeading title={title} subtitle={subtitle} action={action} />{children}
  </section>;
}

export function CommandForm({ label, run, busy, children, amounts = [], numbers = [], read, saveDraft, secondary, submitDisabled = false, reset = true }) {
  const [error, setError] = useState('');
  function values(form, submitter) {
    const formData = new FormData(form);
    const input = Object.fromEntries(formData);
    for (const key of amounts) {
      input[key] = minorFromInput(input[key]);
      if (input[key] == null) throw new Error('Enter amounts in KSh with up to two decimal places.');
    }
    for (const key of numbers) input[key] = Number(input[key]);
    return read ? read(input, formData, submitter) : input;
  }
  return <form className="ops-form stack-tight" onSubmit={async event => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      setError('');
      if (await run(await values(form, event.nativeEvent.submitter)) && reset) form.reset();
    } catch (failure) { setError(failure.message); }
  }}>
    {children}
    {error && <p className="pilot-error" role="alert">{error}</p>}
    <div className="inline">
      <Button type="submit" tone="primary" icon="check" disabled={busy || submitDisabled}>{label}</Button>
      {secondary && <Button type="submit" value="progress" icon="document" disabled={busy || submitDisabled}>{secondary}</Button>}
      {saveDraft && <Button type="button" icon="document" onClick={async event => {
        const form = event.currentTarget.form;
        if (!form.reportValidity()) return;
        try {
          setError('');
          saveDraft(await values(form));
          form.reset();
        } catch (failure) { setError(failure.message); }
      }} disabled={busy}>Save on this device</Button>}
    </div>
  </form>;
}

export function Reveal({ label, children, id }) {
  return <details className="pilot-disclosure ops-reveal" id={id}><summary>{label}</summary><div className="stack-tight">{children}</div></details>;
}

export const unitOptions = units => units.map(unit => [unit.id, unitName(unit)]);
export const leaseOptions = leases => leases.map(lease => [lease.id, lease.name + ' · ' + lease.terms.at(-1).reference]);
export const statusName = {
  new: 'Reported', assigned: 'Assigned', in_progress: 'In progress', done: 'Work done', closed: 'Closed', review: 'Awaiting approval',
  approved: 'Approved', returned: 'Returned', draft: 'Draft', delivered: 'Delivered', failed: 'Failed', verified: 'Verified', unconfirmed: 'Unconfirmed',
  open: 'Open', missed: 'Missed promise', fulfilled: 'Fulfilled from approved receipts', cancelled: 'Cancelled',
};

export function Status({ state, label }) {
  const tone = ['closed', 'approved', 'delivered', 'verified', 'recorded'].includes(state) ? 'green'
    : ['review', 'new', 'failed', 'returned', 'overdue', 'incurred', 'rejected'].includes(state) ? 'amber' : 'blue';
  return <Tag tone={tone} dot={false}>{label ?? statusName[state] ?? state}</Tag>;
}

export function Table({ labels, rows, title, linkRows = false, empty = 'No records for this selection.' }) {
  if (rows.length === 0) return <p className="muted">{empty}</p>;
  return <div className="pilot-table-wrap" role="region" aria-label={title} tabIndex={0}>
    <table className="pilot-table"><thead><tr>{labels.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(([id, ...cells]) => <tr key={id} id={linkRows ? id : undefined} tabIndex={linkRows ? -1 : undefined}>{cells.map((cell, i) =>
        i === 0 ? <th scope="row" key={i}>{cell}</th> : <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function Timeline({ rows, publicOnly = false, translate }) {
  return <ol className="ops-history">{rows.map((row, i) => <li key={row.at + i}>
    <div><strong>{translate?.[row.status] ?? statusName[row.status] ?? row.status}</strong><small>{dayLabel(row.at)}{row.by ? ' · ' + row.by : ''}</small></div>
    {(!publicOnly && row.note) && <p>{row.note}</p>}{row.tenantNote && <p>{row.tenantNote}</p>}
  </li>)}</ol>;
}

export function PropertyPicker({ properties, selected, choose, optional = false }) {
  if (!optional && properties.length === 1) return <div className="ops-property-context"><small className="muted">Property</small><strong>{properties[0].name}</strong></div>;
  return <label className="pilot-field ops-property-picker"><span>Property</span><select value={selected ?? ''} onChange={event => choose(event.target.value)}>
    {optional && <option value="">All properties</option>}{properties.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}
  </select></label>;
}

export function MoneyMetrics({ values }) {
  return <div className="pilot-metrics">{values.map(([label, value]) => <div className="pilot-metric" key={label}><span>{label}</span><strong>{kes(value)}</strong></div>)}</div>;
}
