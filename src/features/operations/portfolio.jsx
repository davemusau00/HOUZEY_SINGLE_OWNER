import { ContinuousFinanceGate } from './ContinuousFinancePanel.jsx';
import { useEffect, useRef, useState } from 'react';
import { Button, Icon, TabBar, Tag } from '../../components.jsx';
import { DueBucketBar } from '../../ui/DueBucketBar.jsx';
import { SimpleOwnerHome, SimpleRentRegister } from './SimpleOwner.jsx';
import { SimplePaymentSteps } from './SimpleOperations.jsx';
import { dayLabel, kes, periodLabel, stageName } from '../../lib/format.mjs';
import { downloadCSV } from '../../lib/download.mjs';
import { Field, MoneyMetrics, Panel, PropertyPicker, Table } from './forms.jsx';
import { ReceiptActions } from '../documents.jsx';
import { dueBuckets, rowsInDueBucket } from '../../../shared/due-intelligence.mjs';
import { CalendarHeatmap, ChartActionBar, ChartDataTable, GroupedBarChart, ProgressRing, ReportingPeriodPicker, TrendChart, UnitHeatmap } from '../../ui/Analytics.jsx';

const headings = {
  today: ['Today', 'Your property portfolio and work that needs attention.'],
  rent: ['Rent', 'See rent charged, verified payments and unpaid amounts.'],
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
    <ReportingPeriodPicker period={model.period} periods={[...new Set([model.period, ...model.periods])].sort().reverse()}
      onChange={value => change({ period: value })} />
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
  return <>
    <div className="ops-chart" role="group" aria-label={label}>
    {rows.map(row => {
      const bar = <><span>{row.label}</span><span className={'ops-chart-track' + (row.value < 0 ? ' ops-chart-debit' : '')}><span style={{ width: (Math.abs(row.value) / maximum * 100) + '%' }} /></span>
        <strong>{unit(row.value)}</strong></>;
      return onSelect ? <button className="ops-chart-line" type="button" key={row.id ?? row.label} onClick={() => onSelect(row)}>{bar}</button>
        : <div className="ops-chart-line" key={row.id ?? row.label}>{bar}</div>;
    })}
    {!rows.length && <p className="muted">No data in this selection.</p>}
    </div>
    {rows.length > 0 && <ChartDataTable label={label} rows={rows.map(row => ({ ...row, amount: unit(row.value) }))}
      columns={[{ key: 'label', label: 'Category' }, { key: 'amount', label: 'Amount' }]} onSelect={onSelect} />}
  </>;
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

function Reports({ model, change, openBook, go, print, target }) {
  const [tab, setTab] = useState(target?.startsWith('due-') ? 'Arrears' : 'Collections');
  const [age, setAge] = useState('All overdue');
  const [dueBucket, setDueBucket] = useState(target?.startsWith('due-') ? target.slice(4) : null);
  const priorFilters = useRef([model.period, model.selectedProperty, model.selectedOwner]);
  useEffect(() => {
    const next = [model.period, model.selectedProperty, model.selectedOwner];
    if (next.some((value, index) => value !== priorFilters.current[index])) setDueBucket(null);
    priorFilters.current = next;
  }, [model.period, model.selectedProperty, model.selectedOwner]);
  const tabs = ['Collections', 'Arrears', 'Accounts', 'Occupancy', 'Owner position'];
  const ageing = ['1–30 days', '31–60 days', '61–90 days', '91+ days'];
  const band = days => days <= 30 ? ageing[0] : days <= 60 ? ageing[1] : days <= 90 ? ageing[2] : ageing[3];
  const due = dueBucket ? rowsInDueBucket(model.outstanding, model.asOf, dueBucket)
    : age === 'Due today or later' ? model.outstanding.filter(row => row.days <= 0)
      : model.arrears.filter(row => age === 'All overdue' || band(row.days) === age);
  const days = new Map();
  const totals = model.totals;
  const reportMaintenance = model.propertyBreakdown ?? [];
  const outstandingByProperty = [...new Map(model.outstanding.map(row => [row.propertyId, {
    id: row.propertyId, propertyId: row.propertyId, label: row.property, value: 0,
  }])).values()];
  for (const row of outstandingByProperty) row.value = model.outstanding.filter(item => item.propertyId === row.propertyId)
    .reduce((sum, item) => sum + item.amount, 0);
  for (const row of model.receipts) days.set(row.date, (days.get(row.date) ?? 0) + row.amount);
  for (const row of model.corrections) days.set(row.date, (days.get(row.date) ?? 0) - row.amount);
  let sum = 0;
  const pace = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ label: dayLabel(date), value: sum += value }));
  const dailyCollections = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({
    date, label: dayLabel(date), value, available: true,
  }));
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
      <details className="analytics-definitions"><summary>How these finance measures are calculated</summary>
        <dl>
          <div><dt>Issued charges</dt><dd>Rent and utility amounts in issued bills for the selected reporting month.</dd></div>
          <div><dt>Verified receipts and unallocated credits</dt><dd>Verified cash received, including funds that are awaiting allocation. Reversals follow their recorded correction entries.</dd></div>
          <div><dt>Verified rent applied</dt><dd>Rent allocations in the issued-book proof. Deposits, utility allocations and unallocated funds are excluded.</dd></div>
          <div><dt>Outstanding and overdue</dt><dd>Unpaid issued balances after recorded allocations and approved billing adjustments. Disputed amounts remain included and are identified separately in arrears detail. Overdue is based on the original bill due date as of the date above.</dd></div>
          <div><dt>Protected funds</dt><dd>Tenant deposits and held tenant credit remain separate from funds available to the owner.</dd></div>
          <div><dt>Scope and drilldown</dt><dd>Reports include books your account is authorised to read. Amounts use integer KES minor units; book links require the same server permission.</dd></div>
        </dl>
      </details>
    </Panel>
    <TabBar items={tabs} active={tab} onChange={setTab} label="Finance reports" />
    {tab === 'Collections' && <>
      <div className="pilot-two"><Panel title="Collection pace" subtitle="Cumulative net payments by value date."><Chart label="Collection pace" rows={pace} /></Panel>
        <Panel title="Collections by channel"><Chart label="Payment channels" rows={model.channels.map(row => ({ ...row, value: row.amount }))} /></Panel></div>
      <div className="pilot-two">
        <Panel title="Rent allocations recorded by book month" subtitle="Includes rent allocation entries recorded in each book period; missing book proof is unavailable, not zero."
          action={<ChartActionBar>
            <Button icon="download" disabled={!model.trend.length} onClick={() => downloadCSV('houzey-rent-allocations-' + model.period + '.csv',
              ['Book month', 'Available', 'Rent allocations recorded (KES minor)', 'Books', 'Books with proof'],
              model.trend.map(row => [row.period, row.available ? 'Yes' : 'No', row.available ? row.collected : '', row.bookCount, row.proofBooks]))}>Export chart CSV</Button>
            <Button icon="print" onClick={() => print({ title: 'Rent allocations recorded by book month', id: periodLabel(model.period),
              property: filterDescription, date: dayLabel(model.asOf), table: { labels: ['Book month', 'Rent allocations recorded (KES minor)', 'Books', 'Books with proof'],
                rows: model.trend.map(row => [periodLabel(row.period), row.available ? kes(row.collected) : 'Unavailable', row.bookCount, row.proofBooks]) } })}>Print chart</Button>
          </ChartActionBar>}>
          <TrendChart label="Rent allocations recorded by book month" rows={model.trend.map(row => ({ ...row,
            label: periodLabel(row.period), value: row.collected }))} onSelect={row => change({ period: row.period })} />
          {model.trend.some(row => row.partial) && <p className="muted">Some months include only accessible books with issued proof. Review the property filter for full coverage.</p>}
        </Panel>
        <Panel title="Net receipt movements by value date" subtitle="Only recorded receipt and correction dates are shown; no daily zero values are inferred."
          action={<ChartActionBar>
            <Button icon="download" disabled={!dailyCollections.length} onClick={() => downloadCSV('houzey-net-receipt-days-' + model.period + '.csv',
              ['Value date', 'Net receipt movement (KES minor)'], dailyCollections.map(row => [row.date, row.value]))}>Export chart CSV</Button>
            <Button icon="print" disabled={!dailyCollections.length} onClick={() => print({ title: 'Net receipt movements by value date',
              id: periodLabel(model.period), property: filterDescription, date: dayLabel(model.asOf),
              table: { labels: ['Value date', 'Net receipt movement (KES minor)'], rows: dailyCollections.map(row => [row.date, kes(row.value)]) } })}>Print chart</Button>
          </ChartActionBar>}>
          <CalendarHeatmap label="Recorded net receipt movements by value date" rows={dailyCollections} />
        </Panel>
      </div>
      {reportMaintenance.length > 0 && <div className="pilot-two">
        <Panel title="Rent and utility allocations by property" subtitle="Current-period bill coverage only; allocations to earlier arrears are excluded.">
          <GroupedBarChart label="Issued rent and utility compared with verified allocations" rows={reportMaintenance.map(row => ({ ...row, label: row.property }))} series={[
            { key: 'rentIssued', label: 'Rent issued' }, { key: 'rentApplied', label: 'Rent applied', color: '#8aa37f' },
            { key: 'utilityIssued', label: 'Utilities issued', color: '#c6a55b' }, { key: 'utilityApplied', label: 'Utilities applied', color: '#6b8790' },
          ]} />
          <ChartDataTable label="Rent and utility allocations by property" rows={reportMaintenance.map(row => ({ ...row, label: row.property }))}
            columns={['label', 'rentIssued', 'rentApplied', 'utilityIssued', 'utilityApplied'].map(key => ({ key,
              label: ({ label: 'Property', rentIssued: 'Rent issued', rentApplied: 'Rent applied', utilityIssued: 'Utilities issued', utilityApplied: 'Utilities applied' })[key] }))}
            onSelect={row => change({ scope: row.propertyId })}
            format={(value, row) => typeof value === 'number' && row.propertyId ? kes(value) : value} />
        </Panel>
        <Panel title="Verified maintenance payments" subtitle="Recorded repair debits for the selected book period; open the book for its supporting bank evidence.">
          <Chart label="Maintenance payments by property" rows={reportMaintenance.map(row => ({ id: row.propertyId,
            propertyId: row.propertyId, label: row.property, value: row.maintenancePaid }))} onSelect={row => {
              const book = model.books.find(item => item.propertyId === row.propertyId);
              if (book) openBook(book.id, 'reconciliation');
              else change({ scope: row.propertyId });
            }} />
        </Panel>
      </div>}
    </>}
    {tab === 'Arrears' && <Panel title="Due-date outlook" subtitle={'Outstanding issued charges as of ' + dayLabel(model.asOf)}>
      <DueBucketBar rows={model.outstanding} asOf={model.asOf} selected={dueBucket}
        onSelect={bucket => { setDueBucket(bucket); setAge('All overdue'); }} />
    </Panel>}
    {tab === 'Arrears' && <Panel title="Outstanding by property" subtitle="Unpaid issued balances as of the report date.">
      <Chart label="Outstanding issued balances by property" rows={outstandingByProperty} onSelect={row => {
        change({ scope: row.propertyId }); setDueBucket(null); setAge('All overdue');
      }} />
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

export function PortfolioPage({ view, model, scope, owner, change, go, openBook, workspace, openTask, print, children, simpleOwner, canCreate }) {
  const [title, intro] = headings[view];
  const target = new URLSearchParams(window.location.search).get('target');
  const today = view === 'today';
  const payments = ['payments', 'reconciliation', 'deposits'].includes(view);
  const totals = model.totals;
  const unitRows = (model.unitHeatmap ?? []).filter(row => !scope || row.propertyId === scope);
  const occupancy = {
    occupied: unitRows.filter(row => row.occupancy === 'occupied').length,
    vacant: unitRows.filter(row => row.occupancy === 'vacant').length,
    unknown: unitRows.filter(row => row.occupancy === 'unknown').length,
  };
  const rentCoverage = model.rentCollection?.available
    ? model.rentCollection.applied / model.rentCollection.issued * 100 : null;
  const queue = [...(workspace?.financeTasks ?? []), ...(workspace?.tasks ?? [])].filter(row =>
    (!scope || row.propertyId === scope) && (!row.period || row.period === model.period));
  const workGroups = [
    ['Repairs', 'Repairs'], ['Checklists', 'Field checks'], ['Meter readings', 'Meter readings'],
    ['Payment enquiries', 'Payment enquiries'], ['Bill disputes', 'Bill disputes'], ['Expenses', 'Expense reviews'],
  ].map(([group, label]) => ({ group, label, rows: queue.filter(row => row.group === group) })).filter(row => row.rows.length);
  if (simpleOwner && view === 'owner-finance') return <div className="stack simple-owner">
    <header className="pilot-book-head"><div><h1>Expenses</h1><p>Record spending, review requests and check payment evidence.</p></div></header>
    <PortfolioFilters model={model} scope={scope} owner={owner} change={change} />
    {owner && !scope ? <p className="pilot-info">Choose a property before recording expenses for this owner.</p> : children}
    <details className="card card-pad pilot-disclosure"><summary>Financial statements and protected funds</summary>
      <MoneyMetrics values={[[ 'Available', totals.available], ['Protected cash', totals.protected], ['Repairs paid', totals.repairs]]} />
      <Statements model={model} openBook={openBook}/></details>
  </div>;
  if (simpleOwner && view === 'payments') return <div className="stack simple-owner">
    <header className="pilot-book-head"><div><h1>Payment review</h1><p>Confirm real incoming transactions before updating rent.</p></div></header>
    <PortfolioFilters model={model} scope={scope} owner={owner} change={change} />
    <SimplePaymentSteps model={model} openBook={openBook} go={go} scope={scope} owner={owner}/>
    {owner && !scope ? <p className="pilot-info">Choose a property before recording evidence for this owner.</p> : children}
    <details className="card card-pad pilot-disclosure"><summary>Advanced payment records</summary>
      <Books model={model} title="Import and review statements" openBook={openBook} section="reconciliation" />
      <Button onClick={() => go({view:'deposits',scope,period:model.period,owner})}>Deposits and credits</Button>
      <Button onClick={() => go({view:'reconciliation',scope,period:model.period,owner})}>Reconciliation</Button>
    </details>
  </div>;
  if (view === 'rent' || today && simpleOwner) return <div className="stack">
    <header className="pilot-book-head"><div><h1>{view === 'rent' ? 'Rent collection' : 'Your properties at a glance'}</h1><p>{view === 'rent' ? 'See who has paid and what remains unpaid.' : 'Your houses, your tenants, your money.'}</p></div></header>
    <PortfolioFilters model={model} scope={scope} owner={owner} change={change} />
    {view === 'rent' ? <SimpleRentRegister key={JSON.stringify([scope, owner, model.period])} model={model} scope={scope} owner={owner} go={go} openBook={openBook} workspace={workspace} initialHouse={target}/>
      : <SimpleOwnerHome model={model} scope={scope} owner={owner} go={go} workspace={workspace} openTask={openTask} canCreate={canCreate}/>}
  </div>;
  return <div className="stack">
    <header className="pilot-book-head"><div><h1>{title}</h1><p>{intro}</p></div>
      {today && <Button icon="right" tone="primary" onClick={() => go({ view: 'queue', scope, period: model.period })}>Work queue</Button>}</header>
    <PortfolioFilters model={model} scope={scope} owner={owner} change={change} />
    {payments && <TabBar items={['Payments', 'Reconciliation', 'Deposits']} active={view === 'reconciliation' ? 'Reconciliation' : view === 'deposits' ? 'Deposits' : 'Payments'}
      label="Payments sections" onChange={item => go({ view: item.toLowerCase(), scope, period: model.period })} />}
    {today && <>
      <MoneyMetrics values={[[ 'Issued bills', totals.billed], ['Verified rent applied', totals.collected], ['Outstanding', totals.due], ['Overdue', totals.overdue], ['Protected funds', totals.protected]]} />
      <div className="pilot-two">
        <Panel title="Same-period rent coverage" subtitle="Compares verified allocations to rent on bills issued in this reporting period.">
          <ProgressRing value={rentCoverage} label="Verified rent applied to current-period bills"
            detail={rentCoverage == null
              ? 'N/A until every accessible book has proof and rent has been issued for this period.'
              : `${kes(model.rentCollection.applied)} applied to ${kes(model.rentCollection.issued)} issued rent; previous-period arrears are excluded.`} />
        </Panel>
        <Panel title="Current occupancy" subtitle="Unit counts use active tenancies and recorded unit checks.">
          {unitRows.length ? <div className="analytics-work-summary">
            <div><strong>{occupancy.occupied}</strong><span>Occupied</span></div>
            <div><strong>{occupancy.vacant}</strong><span>Vacant</span></div>
            <div><strong>{occupancy.unknown}</strong><span>Needs confirmation</span></div>
          </div> : <p className="muted">No unit census is available in this scope.</p>}
        </Panel>
      </div>
      <div className="pilot-two">
        <Panel title="Due-date outlook" subtitle={'Issued balances as of ' + dayLabel(model.asOf)}>
          <div className="analytics-due-summary">{dueBuckets.map(bucket => {
            const matching = rowsInDueBucket(model.outstanding, model.asOf, bucket.id);
            const amount = matching.reduce((total, row) => total + row.amount, 0);
            return <button type="button" key={bucket.id} disabled={!matching.length}
              onClick={() => go({ view: 'reports', scope, period: model.period, target: 'due-' + bucket.id })}>
              <span>{bucket.label}</span><strong>{matching.length}</strong><small>{kes(amount)}</small>
            </button>;
          })}</div>
        </Panel>
        <Panel title="Operational work" subtitle="Counts come from the work list available to your signed-in role.">
          {workGroups.length ? <div className="analytics-work-summary">{workGroups.map(item => <button type="button" key={item.group}
            onClick={() => openTask(item.rows[0])} aria-label={`${item.rows.length} ${item.label}; open first item`}>
            <strong>{item.rows.length}</strong><span>{item.label}</span><small>{item.rows[0].property}</small>
          </button>)}</div> : <p className="muted">No open operational reviews or field work in this view.</p>}
        </Panel>
      </div>
      <div className="pilot-two">
        <Panel title="Needs attention" action={<Button tone="ghost" icon="right" onClick={() => go({ view: 'queue', scope, period: model.period })}>All work</Button>}>
          <TaskList tasks={queue} limit={4} open={openTask} /></Panel>
        <Panel title="Recent activity">{(workspace?.activity ?? []).filter(row => !scope || row.propertyId === scope).slice(0, 6).map(row => <div className="ops-note" key={row.propertyId + row.revision}>
          <strong>{row.summary}</strong><small>{row.property} · {dayLabel(row.at)}</small>
        </div>)}{!workspace?.activity.length && <p className="muted">Activity appears as you set up and run your properties.</p>}</Panel>
      </div>
      {model.leaseExpiries?.filter(row => !scope || row.propertyId === scope).length > 0 && <Panel title="Lease terms ending soon" subtitle="Active terms ending within 60 days, from the recorded lease dates.">
        <div className="analytics-expiry-list">{model.leaseExpiries.filter(row => !scope || row.propertyId === scope).map(row =>
          <button type="button" key={row.tenancyId} onClick={() => go({ view: 'tenants', scope: row.propertyId, target: row.tenancyId })}>
            <strong>{row.unit}</strong><span>{row.property}</span><small>{dayLabel(row.end)} · {row.days === 0 ? 'Ends today' : row.days + (row.days === 1 ? ' day left' : ' days left')}</small>
          </button>)}</div>
      </Panel>}
      {model.unitHeatmap?.length > 0 && <Panel title="Live unit activity" subtitle="Uses recorded block, floor and unit labels. Occupancy and open work are live; rent status is for the selected reporting month.">
        <UnitHeatmap rows={unitRows}
          onSelect={row => go({ view: 'units', scope: row.propertyId, target: row.id })} />
      </Panel>}
      <Books model={model} openBook={openBook} />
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
    {view === 'reports' && <ContinuousFinanceGate property={scope} period={model.period} staff view="report" onHouse={id=>go({view:'units',scope,target:id})}><Reports model={model} change={change} openBook={openBook} go={go} print={print} target={target} /></ContinuousFinanceGate>}
    {children}
  </div>;
}
