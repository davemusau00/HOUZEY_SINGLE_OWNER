import { useState } from 'react';
import { groupDueRows } from '../../shared/due-intelligence.mjs';
import { kes } from '../lib/format.mjs';
import { TabBar } from '../components.jsx';
import './insights.css';

export function DueBucketBar({ rows, asOf, selected, onSelect }) {
  const [metric, setMetric] = useState('amount');
  const { groups, total, count, unavailable } = groupDueRows(rows, asOf);
  const maximum = Math.max(1, ...groups.map(row => row[metric]));
  return <div className="due-buckets stack-tight">
    <div className="due-buckets-total"><small>Outstanding issued charges</small><strong>{kes(total)}</strong><small>{count} outstanding bills · as of {asOf}</small></div>
    <TabBar items={[{ id: 'amount', label: 'Amount' }, { id: 'count', label: 'Bill count' }]} active={metric} onChange={setMetric} label="Due-date breakdown measurement" />
    {groups.map(row => <button key={row.id} type="button" className="due-bucket" aria-pressed={selected === row.id}
      onClick={() => onSelect?.(selected === row.id ? null : row.id)}>
      <span className="due-bucket-heading"><span>{row.label}</span><strong>{metric === 'amount' ? kes(row.amount) : row.count}</strong></span>
      <span className="due-bucket-track" aria-hidden="true"><span style={{ width: `${row[metric] / maximum * 100}%`, background: row.color }}/></span>
      {row.disputed > 0 && <small className="muted">Includes {kes(row.disputed)} disputed</small>}
    </button>)}
    {unavailable > 0 && <p className="pilot-info" role="status">{unavailable} bills have unavailable balances and are excluded.</p>}
    {count === 0 && <p className="muted">No outstanding issued bills in this report.</p>}
    <p className="muted">Select a bucket to filter its bills below; select it again to clear. This reporting snapshot does not authorise or send reminders.</p>
  </div>;
}
