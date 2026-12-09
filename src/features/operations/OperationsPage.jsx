import { useEffect } from 'react';
import { Button, Tag } from '../../components.jsx';
import { roles, staffRoles, walkRoles } from '../../../shared/operations.mjs';
import { Census } from './census.jsx';
import { Checklists } from './checklists.jsx';
import { checklistRoles } from '../../../shared/checklists.mjs';
import { meterRoles } from '../../../shared/meters.mjs';
import { AccessSettings, Enquiries, Messages } from './communications.jsx';
import { CollectionSettings } from './collections.jsx';
import { IntegrationSettings } from './integrations.jsx';
import { BillingSettings } from './billing.jsx';
import { ArrearsDesk } from './arrears.jsx';
import { Expenses, SpendingRequests } from './expenses.jsx';
import { Panel, PropertyPicker } from './forms.jsx';
import { Repairs } from './maintenance.jsx';
import { MeterReadings } from './readings.jsx';
import { Portal } from './portal.jsx';
import { Tenancies, Units } from './register.jsx';

const allowed = {
  units: staffRoles,
  census: walkRoles,
  checklists: checklistRoles,
  readings: meterRoles,
  tenants: staffRoles,
  repairs: ['operator', 'manager', 'desk'],
  messages: staffRoles,
  settings: ['operator', 'finance'],
  portal: ['tenant', 'owner', 'delegate', 'caretaker'],
  payments: ['operator', 'finance', 'desk'],
  'owner-finance': ['operator', 'finance', 'manager'],
};

const guideFor = { units: 'manage-tenancies', census: 'check-units', tenants: 'manage-tenancies', settings: 'property-access',
  repairs: 'repair-handoff', checklists: 'run-checklists', readings: 'review-meter-readings', messages: 'team-inbox',
  payments: 'resolve-payment-enquiry', 'owner-finance': 'approve-expense' };

export const operationalViews = Object.keys(allowed).filter(view => !['payments', 'owner-finance'].includes(view));
export const operationalMemberships = (property, view) =>
  (property?.memberships ?? [{ id: null, role: property?.role }]).filter(item => allowed[view]?.includes(item.role));
export const operationalProperties = (workspace, view) => (workspace?.properties ?? []).filter(row => operationalMemberships(row, view).length > 0);

function focusOperationTarget(target, block = 'nearest') {
  const element = document.getElementById(target);
  if (!element) return;
  const notice = element.matches('.notice-reader');
  const disclosure = notice ? null : element.closest('details');
  if (disclosure) disclosure.open = true;
  element.scrollIntoView({ block });
  (notice ? element.querySelector('h2') : element.querySelector(':scope > summary') ?? element).focus({ preventScroll: true });
}

function PropertySettings({ model, target, go, send, saveKcbOnboarding, busy, help }) {
  const sections = [
    ['settings-paybill', 'PayBill channels', 'bank'],
    ...(model.integrations ? [['pilot-ops-integrations', 'Integrations', 'settings']] : []),
    ['billing-policy', 'Billing policy', 'receipt'],
    ...(model.role === 'operator' ? [['settings-access', 'Property access', 'users']] : []),
  ];
  const props = { model, send, busy, target, help };
  return <>
    <nav className="inline" aria-label="Settings sections">
      {sections.map(([id, label, icon]) => <Button key={id} icon={icon} disabled={busy}
        aria-current={target === id ? 'location' : undefined} onClick={() => {
          if (target === id) focusOperationTarget(id, 'start');
          else go({ view: 'settings', scope: model.id, target: id }, { keepStatus: true });
        }}>{label}</Button>)}
    </nav>
    <div id="settings-paybill" tabIndex={-1}><CollectionSettings {...props} /></div>
    {model.integrations && <IntegrationSettings model={model.integrations} save={saveKcbOnboarding} busy={busy} help={help} />}
    <BillingSettings {...props} />
    {model.role === 'operator' && <div id="settings-access" tabIndex={-1}><AccessSettings {...props} go={go} /></div>}
  </>;
}

export default function OperationsPage({
  route, model, properties, go, openBook, send, saveKcbOnboarding, busy, print, help, canCreate, tenantMobileNav, tenantOnly, locale, contexts, simpleOwner,
}) {
  const { view, target } = route;
  const targetReady = view !== 'census' || target === 'new-unit-check' || model?.census?.some(check => check.id === target);
  useEffect(() => {
    if (!model || !target || !targetReady) return;
    const frame = requestAnimationFrame(() => focusOperationTarget(target, view === 'settings' ? 'start' : 'nearest'));
    return () => cancelAnimationFrame(frame);
  }, [model?.id, view, target, route.tab, targetReady]);
  if (properties.length === 0) {
    if (view === 'payments' || view === 'owner-finance') return null;
    if (view === 'settings') return <div className="stack">
      <header className="pilot-book-head"><h1>Property settings</h1></header>
      {canCreate && !route.scope
        ? <Panel title="Add your first property">
          <p className="muted">Add a property to set up PayBill channels, billing policy and tenant access.</p>
          <Button className="pilot-copy" tone="primary" icon="plus" onClick={() => go({ view: 'add' })}>Add property</Button>
        </Panel>
        : <Panel title="Property settings unavailable">
          <p className="muted">Ask the property operator for access to manage this property's settings.</p>
        </Panel>}
    </div>;
    return <Panel title={view === 'portal' ? 'Property portal' : 'Property workspace'}>
      <p className="muted">This account has no matching property access. Ask the property operator to activate the relevant access.</p>
    </Panel>;
  }
  const selectedProperty = properties.find(row => row.id === route.scope) ?? (properties.length === 1 || view === 'portal' ? properties[0] : null);
  if (!selectedProperty) return <Panel title="Choose a property" subtitle="Select the property you want to work in.">
    <div className="pilot-help-list">{properties.map(property => <button type="button" className="pilot-help-option" key={property.id}
      onClick={() => go({ view, scope: property.id, period: route.period, owner: route.owner, ...(target?.startsWith('new-') && { target }) })}><span><strong>{property.name}</strong>
        <small>{(property.memberships ?? [{ role: property.role }]).map(item => roles[item.role]).filter(Boolean).join(' · ')}</small></span></button>)}</div>
  </Panel>;
  const selected = selectedProperty.id;
  const allowedContexts = operationalMemberships(selectedProperty, view);
  if ((selectedProperty.memberships?.length ?? 0) > 1 && !route.membership && view !== 'portal') return <Panel title="Choose your access" subtitle="This account has more than one role or tenancy in this property. Choose the context for this visit.">
    <div className="pilot-help-list">{allowedContexts.map(item => <button type="button" className="pilot-help-option" key={item.id}
      onClick={() => go({ ...route, scope: selected, membership: item.id })}><span><strong>{roles[item.role]}</strong>
        <small>{item.label}</small></span></button>)}</div>
  </Panel>;
  const content = model && allowed[view].includes(model.role);
  const financial = view === 'payments' || view === 'owner-finance';
  const props = { model, target, send, busy, go, openBook, help, simpleOwner, initialUnit: view === 'tenants' && route.tab?.startsWith('house:') ? route.tab.slice(6) : null, initialTenancy: view === 'payments' && route.tab?.startsWith('tenant:') ? route.tab.slice(7) : null, reminderSelection: view === 'messages' && target === 'new-broadcast' ? route.tab : null };
  return <div className="stack" id={'pilot-ops-' + view} tabIndex={-1}>
    {view === 'settings' && <header className="pilot-book-head"><h1>Property settings</h1></header>}
    {!financial && !(view === 'portal' && (tenantOnly || model?.role === 'tenant')) && <div className="ops-filter-bar">
      <PropertyPicker properties={properties} selected={model?.id ?? selected} choose={scope => go({ view, scope })} />
      {model && view !== 'portal' && <Tag tone="blue" dot={false}>{roles[model.role]}</Tag>}
    </div>}
    {financial && properties.length > 1 && <PropertyPicker properties={properties} selected={model?.id ?? selected}
      choose={scope => go({ ...route, scope, target: null })} />}
    {content && guideFor[view] && <Button className="pilot-copy" tone="ghost" icon="help"
      onClick={() => help(guideFor[view], 'ops-' + view)}>{view === 'census' ? 'Help with unit checks' : 'Open workflow guide'}</Button>}
    {!content && route.scope && !properties.some(row => row.id === route.scope) && <div className="stack-tight">
      <p className="muted">This property workspace is unavailable to your account.</p>
      {view === 'settings' && <Button className="pilot-copy" icon="settings" onClick={() => go({ view, scope: selected })}>
        Open settings for {properties.find(row => row.id === selected)?.name}
      </Button>}
    </div>}
    {content && view === 'units' && <Units key={model.id + ':' + model.membership} {...props} />}
    {content && view === 'census' && <Census key={model.id} {...props} />}
    {content && view === 'checklists' && <Checklists key={model.id} {...props} />}
    {content && view === 'readings' && <MeterReadings key={model.id} {...props} />}
    {content && view === 'tenants' && <Tenancies {...props} />}
    {content && view === 'repairs' && <Repairs {...props} />}
    {content && view === 'messages' && <Messages key={model.id + ':' + model.membership + ':' + (target === 'new-broadcast' ? 'broadcast:' + (route.tab ?? '') : model.deliveries.some(row => row.id === target) ? 'notices' : 'inbox')} {...props} />}
    {content && view === 'settings' && <PropertySettings {...props} saveKcbOnboarding={saveKcbOnboarding} />}
    {content && view === 'payments' && <><Enquiries key={model.id + ':' + model.membership + ':' + (props.initialTenancy ?? '')} {...props} />{simpleOwner ? <details className="card card-pad pilot-disclosure"><summary>Arrears follow-up and payment promises</summary><ArrearsDesk {...props}/></details> : <ArrearsDesk {...props} />}</>}
    {content && view === 'owner-finance' && <>{simpleOwner ? <><Expenses key={model.id + ':' + model.membership} {...props}/><SpendingRequests {...props}/></> : <><SpendingRequests {...props}/><Expenses {...props}/></>}</>}
    {content && view === 'portal' && <Portal key={model.id + ':' + model.membership} {...props} tab={route.tab} print={print}
      tenantMobileNav={tenantMobileNav} locale={locale} contexts={contexts}
      selectContext={value => {
        const context = contexts.find(item => item.value === value);
        if (context) go({ view: 'portal', scope: context.propertyId, membership: context.membership, tab: route.tab });
      }} />}
  </div>;
}
