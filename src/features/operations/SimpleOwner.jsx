import { useState } from 'react';
import { Button, Icon } from '../../components.jsx';
import { kes, periodLabel, dayLabel } from '../../lib/format.mjs';
import { UnitHeatmap } from '../../ui/Analytics.jsx';
import { filterRentRows, rentFilters } from '../../../shared/simple-rent.mjs';
import './simple-owner.css';
import { ContinuousFinanceGate } from './ContinuousFinancePanel.jsx';
import { SimpleInsights } from './SimpleInsights.jsx';
import { reminderCandidates, reminderTab, recipientLimit } from '../../../shared/reminder-selection.mjs';

const currency = n => Number.isSafeInteger(n) ? kes(n) : 'Not available';
const actionRoles = {units:['operator','manager','finance','desk'],tenants:['operator','manager','desk'],repairs:['operator','manager','desk'],payments:['operator','finance','desk'],'owner-finance':['operator','finance','manager'],messages:['operator','manager','finance','desk']};
const canAct = (workspace,scope,owner,view) => (!owner || !!scope) && (workspace?.properties ?? []).some(p => (!scope || p.id === scope) && (p.memberships ?? [{role:p.role}]).some(m => (actionRoles[view] ?? []).includes(m.role)));
const broadcastTarget = (workspace,scope) => (workspace?.properties ?? []).some(p => (!scope || p.id===scope) && (p.memberships ?? [{role:p.role}]).some(m=>['operator','manager'].includes(m.role))) ? 'new-broadcast' : undefined;
const states = { paid: 'Paid', partial: 'Part paid', unpaid: 'Unpaid', adjusted: 'Adjusted' };
function Progress({ value, total, label }) {
  const available = Number.isSafeInteger(value) && Number.isSafeInteger(total) && total > 0 && value >= 0 && value <= total;
  return available ? <div className="simple-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={Math.round(value / total * 100)}><span style={{ width: `${value / total * 100}%` }} /></div> : <p className="simple-note">No payment progress available.</p>;
}
function Metric({ label, value, detail, icon, onClick }) {
  const content = <><Icon name={icon} size={21}/><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</>;
  return onClick ? <button type="button" className="simple-metric" onClick={onClick}>{content}</button> : <div className="simple-metric">{content}</div>;
}
export function RentHero({ model, onOpen }) {
  const data = model.simpleRent;
  const known = data?.complete && !data.excludedPropertyCount;
  return <section className="simple-hero" aria-label="Rent summary">
    <div className="simple-eyebrow">{periodLabel(model.period)} · rent only</div>
    <span>Verified rent applied</span><strong className="simple-amount">{known ? currency(data.applied) : 'Not available yet'}</strong>
    {known ? <><div className="simple-hero-line"><span>Rent charged {currency(data.charged)}</span><strong>{data.charged ? `${Math.round(data.applied / data.charged * 100)}%` : 'No charge'}</strong></div>
      <Progress value={data.applied} total={data.charged} label="Verified rent payment progress"/>
      <div className="simple-hero-line"><span>Still unpaid this month</span><strong>{currency(data.outstanding)}</strong></div></>
      : <p>This selection has missing issued rent records or restricted financial coverage. Missing records are not zero debt.</p>}
    {model.simpleOutlook && <div className="simple-hero-line"><span>Expected rent from lease terms</span><strong>{model.simpleOutlook.complete && !model.simpleOutlook.excludedPropertyCount ? currency(model.simpleOutlook.expected) : 'Incomplete'}</strong></div>}
    {model.simpleOutlook && <small>Planning figure only. Not a bill or balance. {model.simpleOutlook.blocked ? `${model.simpleOutlook.blocked} tenancy calculations require review. ` : ''}{model.simpleOutlook.unknown ? `${model.simpleOutlook.unknown} houses need occupancy confirmation. ` : ''}Current register terms may differ from historical issued bills.</small>}
    <small>Published records for {periodLabel(model.period)} · reporting date {dayLabel(model.asOf)}. Excludes utilities, deposits and older rent.</small>
    {onOpen && <button type="button" className="simple-hero-action" onClick={onOpen}>View rent register <Icon name="chevronRight" size={16}/></button>}
  </section>;
}
export function SimpleOwnerHome({ model, scope, owner, go, workspace, openTask, canCreate }) {
  const rows = model.unitHeatmap ?? [];
  const occupied = rows.filter(row => row.occupancy === 'occupied').length;
  const vacant = rows.filter(row => row.occupancy === 'vacant').length;
  const unknown = rows.filter(row => row.occupancy === 'unknown').length;
  const tasks = (workspace?.tasks ?? []).filter(row => (!scope || row.propertyId === scope) && (!owner || rows.some(u => u.propertyId === row.propertyId)));
  const repairs = tasks.filter(row => row.group === 'Repairs');
  const actionable = tasks.filter(row => ['Repairs','Payment enquiries','Bill disputes','Expenses','Checklists','Meter readings'].includes(row.group));
  const allowed = view => canAct(workspace,scope,owner,view);
  const jump = (view, extra = {}) => go({ view, scope, period: model.period, ...(owner && { owner }), ...extra });
  const repairPaid = model.simpleRent?.complete && !model.simpleRent.excludedPropertyCount && (model.propertyBreakdown ?? []).length && model.propertyBreakdown.every(row => Number.isSafeInteger(row.maintenancePaid) && row.maintenancePaid >= 0) ? (model.propertyBreakdown ?? []).reduce((a,b) => a+b.maintenancePaid,0) : null;
  return <div className="simple-owner stack">
    <ContinuousFinanceGate property={scope} period={model.period} staff compact onHouse={id=>jump('units',{target:id})} onOpen={()=>jump('rent')}><RentHero model={model} onOpen={() => jump('rent')}/></ContinuousFinanceGate>
    <ContinuousFinanceGate property={scope} period={model.period} staff legacyOnly><div className="simple-metrics">
      <Metric label="Occupied houses" value={rows.length ? `${occupied} / ${rows.length}` : 'No house records'} detail={unknown ? `${unknown} need checking` : undefined} icon="buildings" onClick={allowed('units') ? () => jump('units') : undefined}/>
      <Metric label="Vacant houses" value={rows.length ? vacant : 'Not available'} detail="Current occupancy" icon="buildings" onClick={allowed('units') ? () => jump('units') : undefined}/>
      <Metric label="Open repair tasks" value={repairs.length} detail="Tasks available to your account" icon="wrench" onClick={allowed('repairs') ? () => jump('repairs') : undefined}/>
      <Metric label="Recorded repair payments" value={currency(repairPaid)} detail="Not total business expenses" icon="wallet" onClick={allowed('owner-finance') ? () => jump('owner-finance') : undefined}/>
    </div></ContinuousFinanceGate>
    <section className="simple-section"><h2>Quick actions</h2>{owner && !scope && <p className="muted">Choose a property to use operational shortcuts for this owner.</p>}<div className="simple-actions">
      {allowed('payments') && <Button tone="primary" icon="wallet" onClick={() => jump('rent')}>Record payment evidence</Button>}
      {allowed('tenants') && <Button icon="users" onClick={() => jump('tenants', {target:'new-tenancy'})}>Add tenant</Button>}
      {allowed('owner-finance') && <Button icon="receipt" onClick={() => jump('owner-finance', {target:'new-expense'})}>Add expense</Button>}
      {allowed('repairs') && <Button icon="wrench" onClick={() => jump('repairs', {target:'new-repair'})}>Report repair</Button>}
      {allowed('messages') && <Button icon="message" onClick={() => jump('messages', {target:broadcastTarget(workspace,scope)})}>Message tenants</Button>}
      {canCreate && <Button icon="plus" onClick={() => go({view:'add'})}>Add property</Button>}
    </div></section>
    <section className="simple-section"><h2>Needs attention</h2>{actionable.length ? actionable.slice(0,4).map((task,i) => <button key={`${task.propertyId}:${task.target}:${i}`} type="button" className="simple-task" onClick={() => openTask(task)}><span><strong>{task.title ?? task.label ?? task.group}</strong><small>{task.property} {task.detail ?? ''}</small></span><Icon name="chevronRight" size={18}/></button>) : <p className="muted">No outstanding operational tasks in this view.</p>}<Button tone="ghost" onClick={() => jump('queue')}>View all work</Button></section>
    <ContinuousFinanceGate property={scope} period={model.period} staff legacyOnly>{rows.length > 0 && <section className="simple-section"><h2>Houses at a glance</h2><p className="muted">Current occupancy; rent status includes issued rent and utilities for the selected month.</p><UnitHeatmap rows={rows} onSelect={row => go({view:'units',scope:row.propertyId,target:row.id})}/></section>}</ContinuousFinanceGate>
    <p className="simple-note">Pilot: portfolio-wide summaries and older finance tools still use legacy records. Choose a staged property to open the continuous rehearsal position.</p>
  </div>;
}
export function SimpleRentRegister(props) {
  const {model,scope}=props;
  return <ContinuousFinanceGate property={scope} period={model.period} staff initialHouse={props.initialHouse} onHouse={id=>props.go({view:'units',scope,target:id})}><LegacyRentRegister {...props}/></ContinuousFinanceGate>;
}
function LegacyRentRegister({ model, scope, owner, go, openBook, workspace }) {
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const data = model.simpleRent;
  const rows = filterRentRows(data?.rows ?? [], filter, query, model.asOf);
  const property = scope || (new Set((data?.rows ?? []).map(r=>r.propertyId)).size===1 ? data.rows[0]?.propertyId : null);
  const broadcast = property && broadcastTarget(workspace,property)==='new-broadcast';
  const candidates = broadcast && data?.complete && !data.excludedPropertyCount ? reminderCandidates(data.rows,property) : [];
  const eligibleIds = new Set(candidates.map(r=>r.tenancyId));
  const chosen = selected.filter(id=>eligibleIds.has(id));
  const visibleIds = [...new Set(rows.filter(r=>r.propertyId===property&&eligibleIds.has(r.tenancyId)).map(r=>r.tenancyId))];
  const selectVisible = () => setSelected([...new Set([...chosen,...visibleIds])].slice(0,recipientLimit));
  const remind = () => go({view:'messages',scope:property,target:'new-broadcast',tab:reminderTab(chosen)});
  return <div className="simple-owner stack">
    <RentHero model={model}/><SimpleInsights data={data} asOf={model.asOf} select={setFilter}/>
    <div className="inline">{canAct(workspace,scope,owner,'payments') && <Button tone="primary" icon="wallet" onClick={() => go({view:'payments',scope,period:model.period,owner,target:'new-payment'})}>Payment review</Button>}{canAct(workspace,scope,owner,'messages') && <Button icon="message" onClick={() => go({view:'messages',scope,target:broadcastTarget(workspace,scope)})}>Message tenants</Button>}</div>
    <section className="simple-section"><h2>Rent list</h2><p className="muted">Issued rent charges only. Unpaid includes part-paid charges. Older arrears and utilities are in Reports.</p>
      <label className="pilot-field"><span>Find house, property or bill</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="simple-filters" role="group" aria-label="Rent status">{rentFilters.map(value => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>)}</div>
      {broadcast && <div className="simple-selection stack-tight">
        <div className="simple-hero-line"><strong>{chosen.length} tenants selected</strong><small>Up to {recipientLimit} per message</small></div>
        <div className="inline"><Button disabled={!visibleIds.length || chosen.length>=recipientLimit} onClick={selectVisible}>Select up to 40 visible unpaid</Button><Button tone="ghost" disabled={!chosen.length} onClick={()=>setSelected([])}>Clear</Button><Button tone="primary" disabled={!chosen.length} onClick={remind}>Review reminder</Button></div>
        <small>Only eligible unpaid records in this property can be selected. Review-held records and incomplete financial coverage are excluded. Current balances are checked again before sending.</small>
      </div>}
      {!property && <p className="muted">Choose one property to select tenants for a group reminder.</p>}
      <p role="status" className="muted">{rows.length} matching rent charges{!data?.complete || data.excludedPropertyCount ? ' · incomplete month coverage' : ''}</p>
      {rows.map(row => <article key={row.bookId + ':' + row.id} className="simple-rent-row">
        {row.propertyId===property && eligibleIds.has(row.tenancyId) && <label className="simple-row-select"><input type="checkbox" checked={chosen.includes(row.tenancyId)} disabled={chosen.length>=recipientLimit&&!chosen.includes(row.tenancyId)} onChange={event=>setSelected(event.target.checked?[...chosen,row.tenancyId]:chosen.filter(id=>id!==row.tenancyId))}/>Select tenant for reminder</label>}
        <div className="simple-hero-line"><div><strong>{row.unit}</strong><small>{row.property} · {row.id}</small></div><span className={'simple-state state-' + row.state}>{states[row.state]}</span></div>
        <Progress value={row.applied} total={row.charged} label={`Rent paid for ${row.unit}`}/>
        <div className="simple-hero-line"><span>{currency(row.applied)} applied</span><strong>{currency(row.outstanding)} unpaid</strong></div>
        <small>{row.overdue ? 'Overdue · ' : ''}Due {row.due ? dayLabel(row.due) : 'not available'}{row.review ? ' · Needs review' : ''}</small>
        {row.issued !== row.charged && <small>Original charge {currency(row.issued)} · adjusted to {currency(row.charged)}</small>}
        <div className="inline">{row.tenancyId && row.outstanding > 0 && canAct(workspace,row.propertyId,null,'payments') && <Button icon="wallet" onClick={()=>go({view:'payments',scope:row.propertyId,period:model.period,target:'new-payment',tab:'tenant:'+row.tenancyId})}>Report payment</Button>}
        {model.books.some(b=>b.id===row.bookId&&b.stage==='issued')&&<Button tone="primary" icon="check" onClick={()=>openBook(row.bookId,'daily-payments')}>Verify payment</Button>}
        <Button tone="ghost" icon="document" onClick={() => openBook(row.bookId,'documents','bill-' + row.id)}>View bill</Button></div>
      </article>)}
      {!rows.length && <p className="muted">{data?.complete ? 'No rent charges match this view.' : 'Rent records are missing or incomplete for this selection.'}</p>}
    </section>
  </div>;
}
