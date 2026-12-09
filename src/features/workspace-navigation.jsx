import { useEffect } from 'react';
import { Icon, Modal } from '../components.jsx';
import { operationalProperties, operationalViews } from './operations/OperationsPage.jsx';
import './workspace-navigation.css';

const management = [
  ['Workspace', [['today', 'Today', 'overview'], ['queue', 'Work queue', 'checklist'], ['properties', 'Properties', 'buildings'], ['tenants', 'Tenants', 'users']]],
  ['Finance', [['books', 'Property books', 'calendar'], ['billing', 'Billing', 'receipt'], ['payments', 'Payments', 'wallet'],
    ['owner-finance', 'Owner accounting', 'bank'], ['reports', 'Reports', 'chart']]],
  ['Operations', [['checklists', 'Checklists', 'checklist'], ['readings', 'Meter readings', 'document'], ['repairs', 'Repairs', 'wrench'],
    ['documents', 'Documents', 'folder'], ['messages', 'Messages', 'message'], ['settings', 'Property settings', 'settings']]],
];

function navigationGroups(workspace, canCreate) {
  const groups = workspace.staff ? [...management] : [];
  if (workspace.accountsAdmin) groups.push(['Access', [['accounts', 'Login accounts', 'users']]]);
  const portalProperties = operationalProperties(workspace, 'portal');
  if (portalProperties.length) {
    const portalLabel = portalProperties.every(property => (property.memberships ?? [{ role: property.role }]).every(item => item.role === 'tenant'))
      ? 'Tenant portal' : 'Property portal';
    const links = [['portal', portalLabel, 'users']];
    if (!workspace.staff) links.push(['checklists', 'Checklists', 'checklist'], ['readings', 'Meter readings', 'document']);
    groups.push(['Portals', links]);
  }
  return groups.map(([section, links]) => [section, links.filter(([view]) =>
    !operationalViews.includes(view) || view === 'settings' && canCreate || operationalProperties(workspace, view).length > 0,
  )]).filter(([, links]) => links.length > 0);
}

function activeDestination(view) {
  if (view === 'book') return 'books';
  if (['property', 'edit', 'add', 'units', 'census'].includes(view)) return 'properties';
  if (['reconciliation', 'deposits'].includes(view)) return 'payments';
  return view;
}

export function WorkspaceNavigation({ view, workspace, canCreate, navigate, busy, tenantMobileNav, tenantOnly,
  moreOpen, openMore, closeMore, simpleOwner }) {
  useEffect(() => {
    if (!moreOpen) return;
    const phone = window.matchMedia('(max-width: 820px)');
    const closeOnDesktop = event => { if (!event.matches) closeMore(); };
    phone.addEventListener('change', closeOnDesktop);
    return () => phone.removeEventListener('change', closeOnDesktop);
  }, [moreOpen, closeMore]);

  if (!workspace || tenantOnly) return null;
  const groups = navigationGroups(workspace, canCreate);
  const byView = new Map(groups.flatMap(([, links]) => links.map(link => [link[0], link])));
  if (simpleOwner) byView.set('rent', ['rent', 'Rent', 'wallet']);
  const simplePrimary = ['today', 'properties', 'rent', 'repairs', 'owner-finance', 'messages'];
  const simpleNames = {today: 'Home', 'owner-finance': 'Expenses'};
  const shortcutViews = simpleOwner ? simplePrimary.slice(0,4) : workspace.staff ? ['today', 'properties', 'payments', 'queue'] : ['portal', 'checklists', 'readings', 'accounts'];
  const shortcuts = shortcutViews.flatMap(key => byView.has(key) ? [byView.get(key)] : []);
  const settingsViews = ['settings', 'accounts'];
  const moreLinks = groups.map(([section, links]) => [section, links.filter(([key]) =>
    !shortcutViews.includes(key) && !settingsViews.includes(key),
  )]).filter(([, links]) => links.length > 0);
  const settingsLinks = settingsViews.filter(key => byView.has(key) && !shortcutViews.includes(key)).map(key => byView.get(key));
  if (settingsLinks.length) moreLinks.unshift(['Settings and access', settingsLinks]);
  const active = activeDestination(view);
  const moreActive = moreLinks.some(([, links]) => links.some(([key]) => key === active));
  const item = ([key, name, icon], compact = false) => (
    <button key={key} type="button" aria-current={active === key ? 'page' : undefined} disabled={busy} onClick={() => navigate(key)}>
      <Icon name={icon} size={compact ? 20 : 18} />
      <span>{simpleOwner ? simpleNames[key] ?? (key === 'payments' ? 'Payment review' : name) : compact && key === 'queue' ? 'Queue' : name}</span>
    </button>
  );

  return <>
    <nav className="workspace-nav" aria-label="Workspace">
      {simpleOwner ? <div className="ops-nav-group"><span>Your properties</span>
        {simplePrimary.flatMap(key => byView.has(key) ? [item(byView.get(key))] : [])}
        <button type="button" aria-haspopup="dialog" aria-expanded={moreOpen} disabled={busy} onClick={openMore}><Icon name="more" size={18}/><span>More</span></button>
      </div> : groups.map(([section, links]) => <div className="ops-nav-group" key={section}>
        <span>{section}</span>
        {links.map(link => item(link))}
      </div>)}
    </nav>
    {!tenantMobileNav && shortcuts.length > 0 && <nav className="pilot-bottom-nav" aria-label="Workspace shortcuts">
      {shortcuts.map(link => item(link, true))}
      {moreLinks.length > 0 && <button type="button" aria-haspopup="dialog" aria-expanded={moreOpen}
        data-section-active={moreActive || undefined} disabled={busy} onClick={openMore}>
        <Icon name="more" size={20} /><span>More</span>
      </button>}
    </nav>}
    {moreOpen && <Modal title="More" onClose={closeMore}>
      <nav className="workspace-more-menu" aria-label="More workspace destinations">
        {moreLinks.map(([section, links]) => <section key={section}>
          <h3>{section}</h3>
          {links.map(link => item(link))}
        </section>)}
      </nav>
    </Modal>}
  </>;
}
