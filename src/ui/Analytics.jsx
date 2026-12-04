import { useState } from 'react';
import { kes, periodLabel } from '../lib/format.mjs';
import './analytics.css';

const textValue = value => value == null ? 'Unavailable' : String(value);

export function ChartState({ status = 'ready', error, empty = 'No data in this selection.' }) {
  if (status === 'loading') return <p className="analytics-state" role="status">Loading report data…</p>;
  if (status === 'error') return <p className="analytics-state analytics-error" role="alert">{error || 'Report data could not be loaded.'}</p>;
  if (status === 'unavailable') return <p className="analytics-state">Data is unavailable for this selection.</p>;
  if (status === 'empty') return <p className="analytics-state">{empty}</p>;
  return null;
}

export function MetricCard({ label, value, detail, status = 'ready' }) {
  return <article className="analytics-metric" aria-label={label}>
    <span>{label}</span>
    {status === 'loading' ? <strong aria-label="Loading">…</strong> :
      status === 'error' || status === 'unavailable' ? <strong>Unavailable</strong> : <strong>{textValue(value)}</strong>}
    {detail && <small>{detail}</small>}
  </article>;
}

export function ChartTooltip({ label, value, detail }) {
  return <span className="analytics-tooltip"><strong>{label}</strong><span>{textValue(value)}</span>{detail && <small>{detail}</small>}</span>;
}

export function ChartLegend({ items = [] }) {
  return <ul className="analytics-legend" aria-label="Chart legend">{items.map(item =>
    <li key={item.id ?? item.label}><span className="analytics-swatch" style={{ '--swatch': item.color ?? '#34755a' }} />{item.label}</li>)}</ul>;
}

export function ChartActionBar({ children }) {
  return children ? <div className="analytics-actions">{children}</div> : null;
}

export function ChartDataTable({ label, rows, columns, onSelect, format = value => value }) {
  return <details className="analytics-data">
    <summary>View data table</summary>
    <div className="pilot-table-wrap"><table aria-label={label}>
      <thead><tr>{columns.map(column => <th scope="col" key={column.key}>{column.label ?? column.key}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={row.id ?? row.period ?? row.label ?? index}>
        {columns.map((column, columnIndex) => <td key={column.key}>
          {columnIndex === 0 && onSelect && row.selectable !== false
            ? <button className="text-link" type="button" onClick={() => onSelect(row)}>{format(row[column.key], row)}</button>
            : textValue(format(row[column.key], row))}
        </td>)}
      </tr>)}</tbody>
    </table></div>
  </details>;
}

export function ReportingPeriodPicker({ period, periods, onChange, label = 'Reporting month' }) {
  return <label className="pilot-field"><span>{label}</span><select value={period} onChange={event => onChange(event.target.value)}>
    {periods.map(value => <option key={value} value={value}>{periodLabel(value)}</option>)}
  </select></label>;
}

export function ProgressRing({ value, max = 100, label, detail }) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return <div className="analytics-ring" role="status">
    <span>{label}</span><strong>N/A</strong>{detail && <small>{detail}</small>}
  </div>;
  const ratio = Math.max(0, Math.min(1, value / max));
  return <div className="analytics-ring" aria-label={`${label}: ${Math.round(ratio * 100)}%`}>
    <svg viewBox="0 0 44 44" role="img" aria-label={`${Math.round(ratio * 100)} percent`}>
      <circle cx="22" cy="22" r="17" className="analytics-ring-track" />
      <circle cx="22" cy="22" r="17" className="analytics-ring-value" strokeDasharray={`${ratio * 106.8} 106.8`} />
    </svg><span>{label}</span><strong>{Math.round(ratio * 100)}%</strong>{detail && <small>{detail}</small>}
  </div>;
}

export function Sparkline({ values = [], label, color = '#34755a' }) {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return <ChartState status="empty" />;
  const max = Math.max(...finite), min = Math.min(...finite), span = max - min || 1;
  const segments = [];
  let segment = [];
  values.forEach((value, index) => {
    if (!Number.isFinite(value)) { if (segment.length) segments.push(segment); segment = []; return; }
    segment.push(`${values.length === 1 ? 50 : index / (values.length - 1) * 100},${28 - ((value - min) / span) * 24}`);
  });
  if (segment.length) segments.push(segment);
  return <svg className="analytics-sparkline" viewBox="0 0 100 32" role="img" aria-label={label}>
    {segments.map((points, index) => <polyline key={index} points={points.join(' ')} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
  </svg>;
}

export function TrendChart({ label, rows = [], valueKey = 'value', unit = kes, onSelect, status = 'ready', area = false }) {
  const usable = rows.map(row => ({ ...row, value: row.available === false ? null : row[valueKey] }))
    .filter(row => row.value == null || Number.isFinite(row.value));
  const values = usable.filter(row => row.value != null).map(row => row.value);
  if (status !== 'ready') return <ChartState status={status} />;
  if (!values.length) return <ChartState status="empty" />;
  const low = Math.min(0, ...values), high = Math.max(0, ...values), span = high - low || 1;
  const x = index => usable.length === 1 ? 50 : 8 + index / (usable.length - 1) * 84;
  const y = value => 48 - (value - low) / span * 38;
  const segments = [];
  let segment = [];
  usable.forEach((row, index) => {
    if (row.value == null) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push(`${x(index)},${y(row.value)}`);
  });
  if (segment.length) segments.push(segment);
  const tableRows = usable.map(row => ({ ...row, selectable: row.available !== false,
    period: row.period, label: row.label, amount: row.value == null ? 'No issued book data' : unit(row.value) }));
  return <div className="analytics-chart">
    <svg className="analytics-trend" viewBox="0 0 100 56" role="img" aria-label={label}>
      <line x1="8" x2="92" y1={y(0)} y2={y(0)} className="analytics-axis" />
      {area && segments.map((points, index) => {
        const [firstX] = points[0].split(',');
        const [lastX] = points.at(-1).split(',');
        return <polygon key={'area-' + index} points={[...points, `${lastX},${y(0)}`, `${firstX},${y(0)}`].join(' ')} className="analytics-area-fill" />;
      })}
      {segments.map((points, index) => <polyline key={index} points={points.join(' ')} className="analytics-line" />)}
      {usable.map((row, index) => row.value == null ? <circle key={row.period ?? index} cx={x(index)} cy="52" r="1.7" className="analytics-missing" /> :
        <circle key={row.period ?? index} cx={x(index)} cy={y(row.value)} r="1.8" className="analytics-point"><title>{row.label ?? row.period}: {unit(row.value)}</title></circle>)}
    </svg>
    <ChartDataTable label={label} rows={tableRows} columns={[{ key: 'label' }, { key: 'amount' }]} onSelect={onSelect} />
  </div>;
}

export function AreaChart(props) {
  return <div className="analytics-area"><TrendChart {...props} area /><span className="analytics-area-caption">The line shows reported values; gaps mean no issued-book data.</span></div>;
}

function BarChart({ label, rows = [], series = [{ key: 'value', label: 'Amount', color: '#34755a' }], stacked = false, status = 'ready' }) {
  if (status !== 'ready') return <ChartState status={status} />;
  if (!rows.length) return <ChartState status="empty" />;
  const max = Math.max(1, ...rows.map(row => series.reduce((sum, item) => sum + Math.max(0, Number(row[item.key]) || 0), 0)));
  return <div className="analytics-bars" role="group" aria-label={label}>
    {rows.map(row => <div className="analytics-bar-row" key={row.id ?? row.label}>
      <strong>{row.label}</strong><div className={stacked ? 'analytics-bar-track is-stacked' : 'analytics-bar-groups'}>
        {stacked ? series.map(item => <span key={item.key} title={`${item.label}: ${textValue(row[item.key])}`} style={{
          width: `${Math.max(0, Number(row[item.key]) || 0) / max * 100}%`, backgroundColor: item.color ?? '#34755a',
        }} />) : series.map(item => <div className="analytics-bar-track" key={item.key} title={`${item.label}: ${textValue(row[item.key])}`}>
          <span style={{ width: `${Math.max(0, Number(row[item.key]) || 0) / max * 100}%`, backgroundColor: item.color ?? '#34755a' }} />
        </div>)}
      </div><span>{series.map(item => `${item.label}: ${textValue(row[item.key])}`).join(' · ')}</span>
    </div>)}
    <ChartLegend items={series} />
  </div>;
}

export const GroupedBarChart = props => <BarChart {...props} />;
export const StackedBarChart = props => <BarChart {...props} stacked />;

export function DonutBreakdown({ label, rows = [], unit = value => value, status = 'ready' }) {
  if (status !== 'ready') return <ChartState status={status} />;
  const total = rows.reduce((sum, row) => sum + Math.max(0, Number(row.value) || 0), 0);
  if (!total) return <p className="analytics-state" role="status">N/A — there is no amount to divide in this selection.</p>;
  const colors = rows.map(row => row.color ?? '#34755a');
  let offset = 0;
  const segments = rows.map((row, index) => {
    const length = Math.max(0, row.value) / total * 100;
    const style = { stroke: colors[index], strokeDasharray: `${length} ${100 - length}`, strokeDashoffset: -offset };
    offset += length;
    return <circle key={row.id ?? row.label} cx="21" cy="21" r="15.9" fill="none" strokeWidth="7" style={style}><title>{row.label}: {unit(row.value)}</title></circle>;
  });
  return <div className="analytics-donut"><svg viewBox="0 0 42 42" role="img" aria-label={label}>{segments}</svg>
    <ul>{rows.map(row => <li key={row.id ?? row.label}><span>{row.label}</span><strong>{unit(row.value)}</strong></li>)}</ul>
  </div>;
}

export function WaterfallChart({ label, rows = [], unit = kes, status = 'ready' }) {
  if (status !== 'ready') return <ChartState status={status} />;
  if (!rows.length) return <ChartState status="empty" />;
  let running = 0;
  const steps = rows.map(row => { const start = row.total ? 0 : running; running = row.total ? row.value : running + row.value;
    return { ...row, start, end: row.total ? row.value : running }; });
  const minimum = Math.min(0, ...steps.flatMap(row => [row.start, row.end]));
  const maximum = Math.max(0, ...steps.flatMap(row => [row.start, row.end]));
  const span = maximum - minimum || 1;
  return <div className="analytics-waterfall" role="group" aria-label={label}>{steps.map(row => <div key={row.id ?? row.label}>
    <span>{row.label}</span><span className="analytics-waterfall-track"><i style={{ insetInlineStart: `${(Math.min(row.start, row.end) - minimum) / span * 100}%`,
      width: `${Math.abs(row.end - row.start) / span * 100}%`, background: row.value < 0 ? '#9b5741' : '#34755a' }} /></span>
    <strong>{unit(row.value)}</strong></div>)}</div>;
}

const unitState = item => item.status === 'attention' ? 'Needs attention' : item.status === 'active' ? 'Open work' :
  item.status === 'occupied' ? 'Occupied' : item.status === 'vacant' ? 'Vacant' : 'Occupancy to check';
const paymentState = { paid: 'Paid by verified allocation', partial: 'Partially paid', due: 'Payment due',
  adjusted: 'Adjusted bill; not fully paid', review: 'Finance review', not_issued: 'No issued bill this month' };
const dueStateLabel = { future: 'More than 7 days left', approaching: '4–7 days left', soon: '1–3 days left', today: 'Due today',
  late1: '1–7 days overdue', late2: '8–30 days overdue', late3: '31+ days overdue', unknown: 'Due date unavailable',
  none: 'No outstanding balance', not_issued: 'No issued bill this month' };

export function UnitHeatmap({ rows = [], onSelect, status = 'ready' }) {
  const [mode, setMode] = useState('Activity');
  if (status !== 'ready') return <ChartState status={status} />;
  if (!rows.length) return <ChartState status="empty" empty="No unit records are available in this scope." />;
  const modes = ['Activity', 'Occupancy', ...(rows.some(row => Object.hasOwn(row, 'leaseExpiryDays')) ? ['Lease expiry'] : []),
    'Maintenance', 'Open repairs', 'Meter readings', 'Checklists', 'Inspection', ...(rows.some(row => row.paymentStatus) ? ['Rent'] : [])];
  const showOccupancy = mode === 'Activity' || mode === 'Occupancy';
  const showRent = mode === 'Activity' || mode === 'Rent';
  const showMaintenance = mode === 'Activity' || mode === 'Maintenance';
  return <div className="analytics-unit-map-wrap">
    <nav className="analytics-unit-modes" aria-label="Unit map view">{modes.map(item => <button type="button" key={item}
      aria-pressed={mode === item} onClick={() => setMode(item)}>{item}</button>)}</nav>
    <div className="analytics-unit-map" role="group" aria-label="Unit status by property and actual block or floor metadata">
    {rows.map(row => {
      const content = <><span className="analytics-unit-location">{[row.property, row.block, row.floor].filter(Boolean).join(' · ')}</span>
        <strong>{row.code || 'Unit'}</strong><span>{unitState(row)}</span>
        {showOccupancy && <small>Occupancy: {row.occupancy === 'occupied' ? 'Occupied' : row.occupancy === 'vacant' ? 'Vacant' : 'Needs confirmation'}</small>}
        {showRent && row.paymentStatus && <><small>Rent status: {paymentState[row.paymentStatus] ?? 'Unavailable'}</small>
          <small>Due urgency: {dueStateLabel[row.dueStatus] ?? 'Unavailable'}</small></>}
        {showMaintenance && <><small>Condition: {row.condition && row.condition !== 'unknown' ? row.condition.replaceAll('_', ' ') : 'Not checked'}</small>
          <small>{[row.urgentRepairs && `${row.urgentRepairs} urgent repair${row.urgentRepairs === 1 ? '' : 's'}`,
            row.repairs && `${row.repairs} open repair${row.repairs === 1 ? '' : 's'}`,
            row.checklists && `${row.checklists} checklist item${row.checklists === 1 ? '' : 's'}`,
            row.readings && `${row.readings} meter reading${row.readings === 1 ? '' : 's'}`].filter(Boolean).join(' · ') || 'No pending unit work'}</small></>}
        {mode === 'Lease expiry' && <small>{Number.isInteger(row.leaseExpiryDays)
          ? `Lease ends in ${row.leaseExpiryDays} ${row.leaseExpiryDays === 1 ? 'day' : 'days'}` : 'No lease term ends within 60 days'}</small>}
        {mode === 'Open repairs' && <small>{row.repairs ? `${row.repairs} open repair${row.repairs === 1 ? '' : 's'}${row.urgentRepairs ? `; ${row.urgentRepairs} urgent` : ''}` : 'No open repairs'}</small>}
        {mode === 'Meter readings' && <small>{row.readings ? `${row.readings} reading${row.readings === 1 ? '' : 's'} awaiting review` : 'No readings awaiting review'}</small>}
        {mode === 'Checklists' && <small>{row.checklists ? `${row.checklists} checklist item${row.checklists === 1 ? '' : 's'} due or returned` : 'No checklist items due'}</small>}
        {mode === 'Inspection' && <small>Condition: {row.condition && row.condition !== 'unknown' ? row.condition.replaceAll('_', ' ') : 'Not checked'}</small>}</>;
      return onSelect ? <button type="button" key={row.propertyId + row.id} onClick={() => onSelect(row)} className={'analytics-unit analytics-' + row.status}>{content}</button>
        : <article key={row.propertyId + row.id} className={'analytics-unit analytics-' + row.status}>{content}</article>;
    })}
    </div>
  </div>;
}

export function CalendarHeatmap({ label, rows = [], unit = kes, status = 'ready' }) {
  if (status !== 'ready') return <ChartState status={status} />;
  if (!rows.length) return <ChartState status="empty" />;
  const maximum = Math.max(1, ...rows.map(row => Math.max(0, row.value ?? 0)));
  return <div className="analytics-calendar-wrap"><div className="analytics-calendar" role="group" aria-label={label}>{rows.map(row => <div key={row.date}
    className={row.available === false ? 'analytics-calendar-missing' : row.value < 0 ? 'analytics-calendar-debit' : ''}
    title={row.available === false ? `${row.date}: no book data` : `${row.date}: ${unit(row.value)}`}>
    <span>{row.label ?? row.date}</span><strong>{row.available === false ? 'No data' : unit(row.value)}</strong>
    <i style={{ '--heat': row.available === false ? 0 : .12 + (Math.max(0, row.value) / maximum) * .78 }} />
  </div>)}</div><ChartDataTable label={label} rows={rows.map(row => ({ ...row, amount: row.available === false ? 'No data' : unit(row.value) }))}
      columns={[{ key: 'label', label: 'Value date' }, { key: 'amount', label: 'Net receipt movement' }]} /></div>;
}
