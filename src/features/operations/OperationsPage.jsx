import { useEffect } from 'react';
import { Button, Tag } from '../../components.jsx';
import { roles, staffRoles, walkRoles } from '../../../shared/operations.mjs';
import { Census } from './census.jsx';
import { Checklists } from './checklists.jsx';
import { checklistRoles } from '../../../shared/checklists.mjs';
import { meterRoles } from '../../../shared/meters.mjs';
import { AccessSettings, Enquiries, Messages } from './communications.jsx';
import { CollectionSettings } from './collections.jsx';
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
export const operationalProperties = (workspace, view) => (workspace?.properties ?? []).filter(row => allowed[view]?.includes(row.role));

export default function OperationsPage({ route, model, properties, go, openBook, send, busy, print, help }) {
  const { view, target } = route;
  const targetReady = view !== 'census' || target === 'new-unit-check' || model?.census?.some(check => check.id === target);
  useEffect(() => {
    if (!model || !target || !targetReady) return;
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(target);
      if (!element) return;
      const disclosure = element.closest('details');
      if (disclosure) disclosure.open = true;
      element.scrollIntoView({ block: 'nearest' });
      (element.querySelector('summary') ?? element).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [model?.id, view, target, route.tab, targetReady]);
  if (properties.length === 0) {
    if (view === 'payments' || view === 'owner-finance') return null;
    return <Panel title={view === 'portal' ? 'Property portal' : 'Property workspace'}>
      <p className="muted">This account has no matching property access. Ask the property operator to activate the relevant access.</p>
    </Panel>;
  }
  const selected = properties.some(row => row.id === route.scope) ? route.scope : properties[0]?.id;
  const content = model && allowed[view].includes(model.role);
  const financial = view === 'payments' || view === 'owner-finance';
  const props = { model, target, send, busy, go, openBook, help };
  return <div className="stack" id={'pilot-ops-' + view} tabIndex={-1}>
    {!financial && <div className="ops-filter-bar">
      <PropertyPicker properties={properties} selected={model?.id ?? selected} choose={scope => go({ view, scope })} />
      {model && view !== 'portal' && <Tag tone="blue" dot={false}>{roles[model.role]}</Tag>}
    </div>}
    {financial && properties.length > 1 && <PropertyPicker properties={properties} selected={model?.id ?? selected}
      choose={scope => go({ ...route, scope, target: null })} />}
    {content && guideFor[view] && <Button className="pilot-copy" tone="ghost" icon="help"
      onClick={() => help(guideFor[view], 'ops-' + view)}>{view === 'census' ? 'Help with unit checks' : 'Open workflow guide'}</Button>}
    {!content && route.scope && !properties.some(row => row.id === route.scope) &&
      <p className="muted">This property workspace is unavailable to your account.</p>}
    {content && view === 'units' && <Units {...props} />}
    {content && view === 'census' && <Census key={model.id} {...props} />}
    {content && view === 'checklists' && <Checklists key={model.id} {...props} />}
    {content && view === 'readings' && <MeterReadings key={model.id} {...props} />}
    {content && view === 'tenants' && <Tenancies {...props} />}
    {content && view === 'repairs' && <Repairs {...props} />}
    {content && view === 'messages' && <Messages key={model.id + ':' + (model.deliveries.some(row => row.id === target) ? 'notices' : 'inbox')} {...props} />}
    {content && view === 'settings' && <><CollectionSettings {...props} /><BillingSettings {...props} />{model.role === 'operator' && <AccessSettings {...props} />}</>}
    {content && view === 'payments' && <><Enquiries {...props} /><ArrearsDesk {...props} /></>}
    {content && view === 'owner-finance' && <><SpendingRequests {...props} /><Expenses {...props} /></>}
    {content && view === 'portal' && <Portal key={model.id} {...props} tab={route.tab} print={print} />}
  </div>;
}
