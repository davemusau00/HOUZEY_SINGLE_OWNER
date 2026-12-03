import { useEffect, useState } from 'react';
import { Button, Icon, TabBar, Tag } from '../../components.jsx';
import { DueBucketBar } from '../../ui/DueBucketBar.jsx';
import { dayLabel, kes, periodLabel, stageName } from '../../lib/format.mjs';
import { downloadCSV } from '../../lib/download.mjs';
import { Field, MoneyMetrics, Panel, PropertyPicker, Table } from './forms.jsx';
import { ReceiptActions } from '../documents.jsx';
import { dueBuckets, rowsInDueBucket } from '../../../shared/due-intelligence.mjs';

const headings = {
  today: ['Today', 'Your property portfolio and work that needs attention.'],
  billing: ['Billing', 'Review rent rolls, issue bills, and find issued documents.'],
  payments: ['Payments', 'Review payment evidence and account movements.'],
  reconciliation: ['Reconciliation', 'Read account balances and open the related book to review its evidence.'],
  deposits: ['Deposits and credits', 'Review tenant funds held separately from owner cash.'],
  'owner-finance': ['Owner accounting', 'Approved statements, owner cash, and property expenses.'],
  documents: ['Documents', 'Find bills, receipts, and approved statements.'],
  reports: ['Reports', 'Review collections, arrears, occupancy, and money held by property.'],
};

export const portfolioViews = Object.keys(headings);

export function PortfolioFilters({ model, scope, change, owner }) {
  return <div className="ops-filter-bar">
    <PropertyPicker properties={model.properties} selected={scope} choose={value => change({ scope: value })} optional />
    <label className="pilot-field"><span>Reporting month</span><select value={model.period} onChange={event => change({ period: event.target.value })}>
      {[...new Set([model.period, ...model.periods])].sort().reverse().map(period => <option value={period} key={period}>{periodLabel(period)}</option>)}
    </select></label>
    {model.owners?.length > 1 && <label className="pilot-field"><span>Legal owner</span>
      <select value={owner ?? ''} onChange={event => change({ owner: event.target.value })}>
        <option value="">All owners</option>{model.owners.map(name => <option key={name}>{name}</option>)}
      </select></label>}
  </div>;
}

export function TaskList({ tasks, open, limit }) {
  return tasks.length ? <div className="pilot-help-list" aria-label="Open work">
    {tasks.slice(0, limit ?? tasks.length).map(task => <button type="button" className="pilot-help-option" key={task.bookId ? 'book-' + task.id : task.propertyId + task.target} onClick={() => open(task)}>
      <Icon name={task.group === 'Repairs' ? 'wrench' : 'checklist'} size={18} />
      <span><strong>{task.title ?? task.label}{task.summary ? ' · ' + task.summary : ''}</strong>
        <small>{task.property}{task.period ? ' · ' + periodLabel(task.period) : ''}{task.detail ? ' · ' + task.detail : ''}</small></span>
      <Tag dot={false} tone={task.role === 'reviewer' || task.detail === 'urgent' ? 'amber' : 'blue'}>{task.group ?? (task.role === 'reviewer' ? 'Review' : 'Month-end')}</Tag>
      <Icon name="chevronRight" size={16} />
    </button>)}
  </div> : <p className="muted">No work matches this view.</p>;
}

function Chart({ label, rows, unit = kes, onSelect }) {
  const maximum = Math.max(1, ...rows.map(row => Math.abs(row.value)));
  return <div className="ops-chart" role="group" aria-label={label}>
    {rows.map(row => {
      const bar = <><span>{row.label}</span><span className={'ops-chart-track' + (row.value < 0 ? ' ops-chart-debit' : '')}><span style={{ width: (Math.abs(row.value) / maximum * 100) + '%' }} /></span>
        <strong>{unit(row.value)}</strong></>;
      return onSelect ? <button className="ops-chart-line" type="button" key={row.id ?? row.label} onClick={() => onSelect(row)}>{bar}</button>
        : <div className="ops-chart-line" key={row.id ?? row.label}>{bar}</div>;
    })}
    {!rows.length && <p className="muted">No data in this selection.</p>}
  </div>;
}

function Books({ model, openBook, section, title = 'Reporting books' }) {
  return <Panel title={title}>
    <Table title={title} labels={['Property', 'Reporting month', 'Stage', 'Action']} empty="No accessible book in this month."
      rows={model.books.map(row => [row.id, row.property, periodLabel(row.period), <Tag>{stageName[row.stage]}</Tag>,
        <Button icon="right" onClick={() => openBook(row.id, section)}>Open book</Button>])} />
  </Panel>;
}

function DocumentIndex({ model, openBook, print, billsOnly = false }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('All');
  const selected = model.documents.filter(row => (!billsOnly || row.kind === 'Bill') && (kind === 'All' || row.kind === kind) &&
    (row.id + ' ' + row.property).toLowerCase().includes(query.toLowerCase().trim()));
  const exportRows = () => downloadCSV('houzey-documents-' + model.period + '.csv', ['Document', 'Type', 'Property', 'Date', 'Amount (KES minor)', 'Book'],
    selected.map(row => [row.id, row.kind, row.property, row.date, row.amount, row.bookId]));
  return <Panel title={billsOnly ? 'Issued bills' : 'Document register'} action={<Button icon="download" onClick={exportRows} disabled={!selected.length}>Export CSV</Button>}>
    <Field label="Find by document ID or property" type="search" value={query} onChange={event => setQuery(event.target.value)} required={false} />
    {!billsOnly && <TabBar items={['All', 'Bill', 'Receipt', 'Statement']} active={kind} onChange={setKind} label="Document type" />}
    <Table title="Documents" labels={['Document', 'Property', 'Date', 'Amount', 'Open']}
      rows={selected.map(row => [row.bookId + row.id, row.id + (row.reversed ? ' · Reversed' : ''), row.property, dayLabel(row.date), kes(row.amount),
        row.kind === 'Receipt' ? <ReceiptActions propertyId={row.propertyId} bookId={row.bookId} receiptId={row.id} print={print} /> :
          row.print ? <Button icon="print" onClick={() => print({ ...row.print, id: row.id, date: dayLabel(row.date), property: row.property })}>Print</Button> :
          <Button icon="document" onClick={() => openBook(row.bookId, row.kind === 'Statement' ? 'close' : 'documents', row.kind.toLowerCase() + '-' + row.id)}>Open {row.kind.toLowerCase()}</Button>])} />
  </Panel>;
}

function Reports({ model, change, openBook, go, print }) {
  const [tab, setTab] = useState('Collections');
  const [age, setAge] = useState('All overdue');
  const [dueBucket, setDueBucket] = useState(null);
  useEffect(() => setDueBucket(null), [model.period, model.selectedProperty, model.selectedOwner]);
  const tabs = ['Collections', 'Arrears', 'Accounts', 'Occupancy', 'Owner position'];
  const ageing = ['1–30 days', '31–60 days', '61–90 days', '91+ days'];
  const band = days => days <= 30 ? ageing[0] : days <= 60 ? ageing[1] : days <= 90 ? ageing[2] : ageing[3];
  const due = dueBucket ? rowsInDueBucket(model.outstanding, model.asOf, dueBucket)
    : age === 'Due today or later' ? model.outstanding.filter(row => row.days <= 0)
      : model.arrears.filter(row => age === 'All overdue' || band(row.days) === age);
  const days = new Map();
  const totals = model.totals;
  for (const row of model.receipts) days.set(row.date, (days.get(row.date) ?? 0) + row.amount);
  for (const row of model.corrections) days.set(row.date, (days.get(row.date) ?? 0) - row.amount);
  let sum = 0;
  const pace = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ label: dayLabel(date), value: sum += value }));
  const report = {
    Collections: {
      subtitle: 'Verified allocated receipts in the selected period.',
      labels: ['Receipt', 'Property', 'Value date', 'Channel', 'Gross', 'Net'],
      amounts: [4, 5],
      entries: model.receipts.map(row => ({ id: row.bookId + row.id, cells: [row.id, row.property, row.date,
        row.destination?.label ?? (row.rail === 'paybill' ? 'PayBill' : 'Bank'), row.amount, row.net],
        open: () => openBook(row.bookId, 'documents', 'receipt-' + row.id) })),
    },
    Arrears: {
      subtitle: dueBucket ? (dueBuckets.find(row => row.id === dueBucket)?.label ?? age) : age,
      labels: ['Bill', 'Property', 'Unit', 'Due date', 'Due status', 'Due', 'Disputed'],
      amounts: [5, 6],
      entries: due.map(row => ({ id: row.bookId + row.id, cells: [row.id, row.property, row.unit, row.due,
        row.days > 0 ? row.days + (row.days === 1 ? ' day overdue' : ' days overdue') : row.days < 0 ?
          Math.abs(row.days) + (row.days === -1 ? ' day until due' : ' days until due') : 'Due today', row.amount, row.disputed],
        open: () => openBook(row.bookId, 'documents', 'bill-' + row.id) })),
    },
    Accounts: {
      subtitle: 'Compare verified balances with the statements staged for reconciliation.',
      labels: ['Account', 'Property', 'Holder', 'Opening', 'Verified', 'Working ledger', 'Statement', 'Difference'],
      amounts: [3, 4, 5, 6, 7],
      entries: model.accounts.map(row => ({ id: row.bookId + row.id, cells: [row.label, row.property, row.holder, row.opening,
        row.verified, row.ledger, row.closing, row.difference], open: () => openBook(row.bookId, 'reconciliation') })),
    },
    Occupancy: {
      subtitle: 'Issued rent rolls take precedence for the selected month.',
      labels: ['Property', 'Occupied', 'Registered', 'Occupancy to check'],
      amounts: [],
      entries: model.occupancy.map(row => ({ id: row.propertyId, cells: [row.property, row.occupied, row.total, row.unconfirmed ?? 0],
        open: () => row.bookId ? openBook(row.bookId, 'rent-roll') : go({ view: 'units', scope: row.propertyId }) })),
    },
    'Owner position': {
      subtitle: 'Signed-off property statements.',
      labels: ['Statement', 'Property', 'Repairs', 'Fee', 'Protected', 'Available'],
      amounts: [2, 3, 4, 5],
      entries: model.statements.map(row => ({ id: row.bookId, cells: [row.id, row.property, row.repairs, row.fee, row.protected, row.amount],
        open: () => openBook(row.bookId, 'close') })),
    },
  }[tab];
  const formatted = values => values.map((value, i) => report.amounts.includes(i) ? kes(value) : value);
  const labels = report.labels.map((label, i) => report.amounts.includes(i) ? label + ' (KES minor)' : label);
  const tabId = tab.toLowerCase().replaceAll(' ', '-');
  const filterDescription = [
    model.properties.find(row => row.id === model.selectedProperty)?.name ?? 'All accessible properties',
    model.selectedOwner, report.subtitle,
  ].filter(Boolean).join(' · ');
  return <div className="stack finance-reports">
    <Panel title="Portfolio finance" subtitle={periodLabel(model.period) + ' · Position at ' + dayLabel(model.asOf)}>
      <MoneyMetrics values={[[ 'Issued bills', totals.billed ], ['Verified receipts and unallocated credits', totals.received],
        ['Outstanding', totals.due], ['Overdue', totals.overdue], ['Protected tenant and utility cash', totals.protected],
        ['Verified unallocated funds', totals.unallocated]]} />
    </Panel>
    <TabBar items={tabs} active={tab} onChange={setTab} label="Finance reports" />
    {tab === 'Collections' && <>
      <div className="pilot-two"><Panel title="Collection pace" subtitle="Cumulative net payments by value date."><Chart label="Collection pace" rows={pace} /></Panel>
        <Panel title="Collections by channel"><Chart label="Payment channels" rows={model.channels.map(row => ({ ...row, value: row.amount }))} /></Panel></div>
      <Panel title="Rent applied across months"><Chart label="Monthly rent collected" rows={model.trend.map(row => ({ period: row.period,
        label: periodLabel(row.period), value: row.collected }))} onSelect={row => change({ period: row.period })} /></Panel>
    </>}
    {tab === 'Arrears' && <Panel title="Due-date outlook" subtitle={'Outstanding issued charges as of ' + dayLabel(model.asOf)}>
      <DueBucketBar rows={model.outstanding} asOf={model.asOf} selected={dueBucket}
        onSelect={bucket => { setDueBucket(bucket); setAge('All overdue'); }} />
    </Panel>}
    {tab === 'Arrears' && <Panel title="Arrears ageing" subtitle="Overdue balances by days since the original due date.">
      <Chart label="Arrears ageing by amount" rows={ageing.map(label => ({ label,
        value: model.arrears.filter(row => band(row.days) === label).reduce((sum, row) => sum + row.amount, 0) }))} onSelect={row => { setDueBucket(null); setAge(row.label); }} />
      <div className="inline"><Button tone={age === 'All overdue' && !dueBucket ? 'primary' : 'ghost'} onClick={() => { setDueBucket(null); setAge('All overdue'); }}>All overdue · {kes(totals.overdue)}</Button>
        <Button tone={age === 'Due today or later' && !dueBucket ? 'primary' : 'ghost'} onClick={() => { setDueBucket(null); setAge('Due today or later'); }}>Due today or later · {kes(totals.notOverdue)}</Button></div>
    </Panel>}
    <Panel title={tab} subtitle={report.subtitle} action={<div className="inline">
      <Button icon="download" disabled={!report.entries.length} onClick={() => downloadCSV('houzey-' + tabId + '-' + model.period + '.csv', labels,
        report.entries.map(row => row.cells))}>Export CSV</Button>
      <Button icon="print" disabled={!report.entries.length} onClick={() => print({ title: tab + ' report',
        id: periodLabel(model.period), property: filterDescription, date: dayLabel(model.asOf),
        table: { labels: report.labels, rows: report.entries.map(row => [row.id, ...formatted(row.cells)]) } })}>Print A4</Button>
    </div>}>
      <Table title={tab} labels={report.labels} rows={report.entries.map(row => {
        const [first, ...rest] = formatted(row.cells);
        return [row.id, <button type="button" className="text-link" onClick={row.open}>{first}</button>, ...rest];
      })} />
    </Panel>
    {tab === 'Accounts' && <Panel title="Verified funds awaiting allocation">
      <Table title="Unallocated credits" labels={['Transaction', 'Property', 'Value date', 'Received']}
        rows={model.unallocated.map(row => [row.id, <button type="button" className="text-link" onClick={() => openBook(row.bookId, 'daily-payments')}>{row.key}</button>,
          row.property, dayLabel(row.date), kes(row.amount)])} />
    </Panel>}
    {tab === 'Collections' && model.corrections.length > 0 && <Panel title="Payment corrections" subtitle="Debit entries are shown on the date of the bank movement.">
      <Table title="Payment corrections" labels={['Correction', 'Property', 'Value date', 'Original receipt', 'Reversed amount']}
        rows={model.corrections.map((row, index) => [row.bookId + row.id + index,
          <button type="button" className="text-link" onClick={() => openBook(row.bookId, 'reversals')}>{row.id ?? row.key}</button>,
          row.property, dayLabel(row.date), row.receiptNumber ?? row.original, kes(row.amount)])} />
    </Panel>}
    {tab === 'Arrears' && model.adjustments.length > 0 && <Panel title="Approved billing adjustments" subtitle={'Net adjustment for this month · ' + kes(totals.adjustments)}>
      <Table title="Approved billing adjustments" labels={['Adjustment', 'Property', 'Bill', 'Date', 'Amount']}
        rows={model.adjustments.map(row => [row.bookId + row.id,
          <button type="button" className="text-link" onClick={() => openBook(row.bookId, 'bill-adjustments')}>{row.id}</button>,
          row.property, row.bill, dayLabel(row.date), kes(row.amount)])} />
    </Panel>}
  </div>;
}

function Statements({ model, openBook }) {
  return <Panel title="Approved owner and property statements">
    <Table title="Statements" labels={['Statement', 'Property', 'Protected', 'Available']} rows={model.statements.map(row =>
      [row.bookId, <button className="text-link" onClick={() => openBook(row.bookId, 'close')}>{row.id}</button>, row.property, kes(row.protected), kes(row.amount)])} />
  </Panel>;
}

export function PortfolioPage({ view, model, scope, owner, change, go, openBook, workspace, openTask, print, children }) {
  const [title, intro] = headings[view];
  const today = view === 'today';
  const payments = ['payments', 'reconciliation', 'deposits'].includes(view);
  const totals = model.totals;
  const queue = [...(workspace?.financeTasks ?? []), ...(workspace?.tasks ?? [])].filter(row =>
    (!scope || row.propertyId === scope) && (!row.period || row.period === model.period));
  return <div className="stack">
    <header className="pilot-book-head"><div><h1>{title}</h1><p>{intro}</p></div>
      {today && <Button icon="right" tone="primary" onClick={() => go({ view: 'queue', scope, period: model.period })}>Work queue</Button>}</header>
    <PortfolioFilters model={model} scope={scope} owner={owner} change={change} />
    {payments && <TabBar items={['Payments', 'Reconciliation', 'Deposits']} active={view === 'reconciliation' ? 'Reconciliation' : view === 'deposits' ? 'Deposits' : 'Payments'}
      label="Payments sections" onChange={item => go({ view: item.toLowerCase(), scope, period: model.period })} />}
    {today && <>
      <MoneyMetrics values={[[ 'Issued bills', totals.billed], ['Verified rent applied', totals.collected], ['Outstanding', totals.due], ['Overdue', totals.overdue]]} />
      <div className="pilot-two">
        <Panel title="Needs attention" action={<Button tone="ghost" icon="right" onClick={() => go({ view: 'queue', scope, period: model.period })}>All work</Button>}>
          <TaskList tasks={queue} limit={4} open={openTask} /></Panel>
        <Panel title="Recent activity">{(workspace?.activity ?? []).filter(row => !scope || row.propertyId === scope).slice(0, 6).map(row => <div className="ops-note" key={row.propertyId + row.revision}>
          <strong>{row.summary}</strong><small>{row.property} · {dayLabel(row.at)}</small>
        </div>)}{!workspace?.activity.length && <p className="muted">Activity appears as you set up and run your properties.</p>}</Panel>
      </div><Books model={model} openBook={openBook} />
    </>}
    {view === 'billing' && <><Books model={model} title="Monthly bill runs" openBook={openBook} section="rent-roll" /><DocumentIndex model={model} openBook={openBook} print={print} billsOnly /></>}
    {view === 'documents' && <DocumentIndex model={model} openBook={openBook} print={print} />}
    {view === 'reconciliation' && <Books model={model} title="Reconciliation by month" openBook={openBook} section="reconciliation" />}
    {view === 'deposits' && <>
      <MoneyMetrics values={[[ 'Refundable deposits', totals.deposits], ['Held tenant credit', totals.credit], ['Protected cash', totals.protected]]} />
      <Books model={model} title="Held funds and external refund evidence" openBook={openBook} section="held-funds" />
    </>}
    {view === 'payments' && <><MoneyMetrics values={[[ 'Approved receipts', totals.received], ['Rent applied', totals.rent], ['Utilities applied', totals.water]]} />
      <Books model={model} title="Import and review statements" openBook={openBook} section="reconciliation" /></>}
    {view === 'owner-finance' && <><MoneyMetrics values={[[ 'Available', totals.available], ['Protected cash', totals.protected], ['Repairs paid', totals.repairs]]} />
      <Statements model={model} openBook={openBook} /></>}
    {view === 'reports' && <Reports model={model} change={change} openBook={openBook} go={go} print={print} />}
    {children}
  </div>;
}
