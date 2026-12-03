import { useState } from 'react';
import { Button, TabBar } from '../components.jsx';
import { periodLabel } from '../lib/format.mjs';
import { Field, Panel, PropertyPicker } from './operations/forms.jsx';
import { TaskList } from './operations/portfolio.jsx';

export function UnifiedQueue({ books, tasks, properties, filters, change, open, refresh }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All work');
  const [mine, setMine] = useState(false);
  const all = [...books.map(row => ({ ...row, group: row.kind === 'procedure' ? 'Procedures' : 'Finance', mine: true })), ...tasks];
  const groups = ['All work', ...new Set(all.map(row => row.group))];
  const periods = [...new Set(books.map(row => row.period))].sort().reverse();
  const shown = all.filter(row => (!filters.scope || row.propertyId === filters.scope) &&
    (!filters.period || !row.period || row.period === filters.period) && (!mine || row.mine) && (group === 'All work' || row.group === group) &&
    [row.title, row.label, row.property, row.group, row.detail].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="stack">
    <header className="pilot-book-head"><div><h1>Work queue</h1><p>Find your next action across property operations and month-end work.</p></div>
      <Button icon="retry" onClick={refresh}>Refresh</Button></header>
    <div className="ops-filter-bar"><PropertyPicker properties={properties} selected={filters.scope} choose={scope => change({ scope })} optional />
      <label className="pilot-field"><span>Reporting month</span><select value={filters.period ?? ''} onChange={event => change({ period: event.target.value })}>
        <option value="">All months</option>{[...new Set([...(filters.period ? [filters.period] : []), ...periods])].map(period =>
          <option key={period} value={period}>{periodLabel(period)}</option>)}</select></label>
      <Field label="Find open work" type="search" required={false} value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    <Panel title="Open work" action={<label className="pilot-check"><input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)} />In my queue</label>}>
      <TabBar items={groups} active={groups.includes(group) ? group : 'All work'} onChange={setGroup} label="Work type" />
      <p className="muted" role="status">{shown.length} shown</p><TaskList tasks={shown} open={open} />
    </Panel>
  </div>;
}
