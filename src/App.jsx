import { useCallback, useEffect, useRef, useState } from 'react';
import { learningStatus, orientation } from '../shared/help-content.mjs';
import { staffRoles, roles, todayInKenya } from '../shared/operations.mjs';
import { flushSync } from 'react-dom';
import { Brand, Button, Icon, Modal } from './components.jsx';
import BookView from './features/books/BookView.jsx';
import { DocumentSheet } from './features/documents.jsx';
import { GettingStarted, HelpCenter, OrientationDialog, showSection, TourCard } from './features/books/HelpCenter.jsx';
import SearchDialog from './features/books/SearchDialog.jsx';
import { BookList, PropertyForm, PropertyList, PropertyView } from './features/properties.jsx';
import OperationsPage, { operationalMemberships, operationalProperties, operationalViews } from './features/operations/OperationsPage.jsx';
import { Notifications } from './features/operations/communications.jsx';
import { Panel } from './features/operations/forms.jsx';
import { PortfolioPage, portfolioViews } from './features/operations/portfolio.jsx';
import { UnifiedQueue } from './features/work-queue.jsx';
import { WorkspaceNavigation } from './features/workspace-navigation.jsx';
import { request, sendJSON } from './lib/api.mjs';
import { useOnline, useResource } from './lib/useResource.js';
import { pruneFieldDrafts } from './lib/field-drafts.js';
import { messageNotificationId, messageNotificationRoute, unsubscribeDevicePush } from './lib/message-notifications.mjs';
import SignIn from './features/auth/SignIn.jsx';
import Accounts from './features/auth/Accounts.jsx';
import AccountMenu from './shell/AccountMenu.jsx';
import { useShellOverlay } from './shell/useShellOverlay.js';
import MessagePushSettings from './features/auth/MessagePushSettings.jsx';
import './features/books/books.css';
import './features/books/help.css';
import './features/operations/operations.css';
import './features/auth/auth.css';

const views = ['books', 'queue', 'add', 'invite', 'accounts', ...portfolioViews, ...operationalViews];
const bookPath = id => '/books/' + encodeURIComponent(id);
const propertyPath = id => '/properties/' + encodeURIComponent(id);
const operationsPath = (id, membership, action) => propertyPath(id) + '/operations' + (action ? '/' + action : '') + (membership ? '?membership=' + encodeURIComponent(membership) : '');

function locationRoute() {
  const params = new URLSearchParams(window.location.search);
  const notice = messageNotificationId(params.get('notice'));
  if (notice) return { view: 'today', notice };
  if (params.get('book')) return { view: 'book', id: params.get('book'), section: params.get('section'), target: params.get('target') };
  if (params.get('property')) return { view: params.get('edit') === '1' ? 'edit' : 'property', id: params.get('property') };
  const view = params.get('view');
  return { view: views.includes(view) ? view : 'today', scope: params.get('scope'), period: params.get('period'),
    owner: params.get('owner'), membership: params.get('membership'), target: params.get('target'), tab: params.get('tab') };
}

function routePath(route) {
  if (portfolioViews.includes(route.view)) {
    const query = new URLSearchParams();
    if (route.scope) query.set('property', route.scope);
    if (route.period) query.set('period', route.period);
    if (route.owner) query.set('owner', route.owner);
    return '/portfolio' + (query.size ? '?' + query : '');
  }
  switch (route.view) {
    case 'book': return bookPath(route.id);
    case 'edit':
    case 'property': return propertyPath(route.id);
    case 'books': return '/books';
    case 'queue': return '/work-queue';
    case 'properties': return '/properties';
    default: return null;
  }
}

function routeURL({ view, id, scope, period, target, tab, section, owner, membership }) {
  const params = new URLSearchParams();
  if (view === 'book') {
    params.set('book', id);
    if (section) params.set('section', section);
  } else if (view === 'property' || view === 'edit') {
    params.set('property', id);
    if (view === 'edit') params.set('edit', '1');
  } else if (view !== 'today') params.set('view', view);
  if (scope) params.set('scope', scope);
  if (period) params.set('period', period);
  if (owner) params.set('owner', owner);
  if (membership) params.set('membership', membership);
  if (target) params.set('target', target);
  if (tab) params.set('tab', tab);
  return params.size ? '/?' + params : '/';
}

export default function App() {
  const [gate, setGate] = useState({ loading: true });
  const sequence = useRef(0);
  const checkSession = useCallback(async (message = '') => {
    const token = ++sequence.current;
    setGate({ loading: true, message });
    try {
      const account = await request('/session');
      if (sequence.current === token) setGate({ account });
    } catch (failure) {
      try {
        if (failure.status !== 401) throw failure;
        const options = await request('/auth/status');
        if (sequence.current === token) { pruneFieldDrafts(); setGate({ ...options, message }); }
      } catch (problem) {
        if (sequence.current === token) setGate({ error: problem.message, message });
      }
    }
  }, []);

  useEffect(() => {
    void checkSession();
    const required = () => { void checkSession('Your session ended. Sign in to continue.'); };
    const shared = event => { if (event.key === 'houzey.session.change') void checkSession(); };
    const restore = event => { if (event.persisted) void checkSession(); };
    window.addEventListener('houzey-auth-required', required);
    window.addEventListener('storage', shared);
    window.addEventListener('pageshow', restore);
    return () => {
      sequence.current++;
      window.removeEventListener('houzey-auth-required', required);
      window.removeEventListener('storage', shared);
      window.removeEventListener('pageshow', restore);
    };
  }, [checkSession]);

  useEffect(() => {
    if (!gate.account?.remainingMs) return;
    const timer = setTimeout(() => { void checkSession('Your session ended. Sign in to continue.'); },
      gate.account.remainingMs + 100);
    return () => clearTimeout(timer);
  }, [gate.account, checkSession]);

  function syncBrowser() {
    try { localStorage.setItem('houzey.session.change', crypto.randomUUID()); } catch { /* Storage may be disabled. */ }
  }
  function sessionEnded(message) {
    pruneFieldDrafts();
    history.replaceState(null, '', '/');
    syncBrowser();
    void checkSession(message);
  }
  async function signOut() {
    await sendJSON('/auth/logout', {});
    void unsubscribeDevicePush().catch(() => {});
    sessionEnded('You are signed out.');
  }

  const openAccessLink = ['activation','reset'].includes(new URLSearchParams(location.search).get('access'));
  if (!gate.account || openAccessLink) return <SignIn mode={gate.mode ?? gate.account?.mode} setup={gate.needsSetup} loading={gate.loading}
    error={gate.error} retry={() => checkSession()} sessionMessage={gate.message} sessionEnded={sessionEnded}
    signedIn={() => { syncBrowser(); void checkSession(); }} />;
  return <Workspace key={gate.account.id} account={gate.account} signOut={signOut} sessionEnded={sessionEnded} />;
}

function Workspace({ account, signOut, sessionEnded }) {
  const [route, setRoute] = useState(locationRoute);
  const [revision, setRevision] = useState(0);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const [documentToPrint, setDocumentToPrint] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [status, setStatus] = useState('');
  const overlay = useShellOverlay();
  const { dialog, setDialog } = overlay;
  const accountAnchor = useRef(null);
  const [focus, setFocus] = useState(null);
  const [tour, setTour] = useState(null);
  const [savedProgress, setSavedProgress] = useState([]);
  const [learningRevision, setLearningRevision] = useState(0);
  const [installPrompt, setInstallPrompt] = useState(null);
  const online = useOnline();
  const pending = useRef(null);
  const inFlight = useRef(false);
  const helpButton = useRef(null);
  const errorPanel = useRef(null);
  const mainContent = useRef(null);

  const desk = useResource(account ? '/workspace' : null, workspaceRevision + revision, { retain: true });
  const workspace = desk.value;
  const [simplePreference, setSimplePreference] = useState(() => {
    try { return localStorage.getItem('houzey.simple-owner.' + account.id) === '1'; } catch { return false; }
  });
  const simpleEligible = Boolean(workspace?.staff && (account.mode !== 'phone' || account.authority === 'owner'));
  const simpleOwner = simpleEligible && simplePreference;
  const requestedRoute = route.view === 'rent' && !simpleOwner ? { ...route, view: 'today', target: null } : route;
  const portalOnly = workspace && !workspace.staff && requestedRoute.view === 'today';
  const staffRoute = portalOnly && operationalProperties(workspace, 'portal').length > 0 ? { view: 'portal' } :
    portalOnly && workspace.accountsAdmin ? { view: 'accounts' } : simpleOwner && ['today', 'rent'].includes(requestedRoute.view) && !requestedRoute.period ? { ...requestedRoute, period: todayInKenya().slice(0,7) } : requestedRoute;
  const canCreate = account.mode !== 'phone' || account.authority === 'owner';
  const tenantOnly = !workspace?.staff && !workspace?.accountsAdmin && workspace?.properties.length > 0 &&
    workspace.properties.every(row => row.memberships?.length && row.memberships.every(item => item.role === 'tenant'));
  const tenantMobileNav = staffRoute.view === 'portal' && tenantOnly;
  const bottomNav = workspace && (workspace.staff || workspace.accountsAdmin || operationalProperties(workspace, 'portal').length > 0);
  const isPortfolio = portfolioViews.includes(staffRoute.view);
  const operationProperties = operationalProperties(workspace, staffRoute.view);
  const picked = staffRoute.scope ? operationProperties.find(row => row.id === staffRoute.scope) : operationProperties.length === 1 || staffRoute.view === 'portal' ? operationProperties[0] : null;
  const pickedMembership = staffRoute.membership ?? (staffRoute.view === 'portal' ? picked?.memberships?.[0]?.id : null);
  const requiresMembership = (picked?.memberships?.length ?? 0) > 1 && !pickedMembership;
  const operation = useResource(account && picked && !requiresMembership ? operationsPath(picked.id, pickedMembership) : null,
    workspaceRevision + revision, { retain: true });
  const page = useResource(account ? routePath(staffRoute) : null, isPortfolio ? revision + workspaceRevision : revision,
    { retain: isPortfolio || route.view === 'queue' });
  const portalModel = operation.value && { ...operation.value, subject: account.id };
  const [locale, setLocale] = useState(() => {
    try { return localStorage.getItem('houzey.locale.' + account.id) === 'sw' ? 'sw' : 'en'; }
    catch { return 'en'; }
  });
  useEffect(() => {
    try {
      const key = 'houzey.locale.' + account.id;
      const saved = localStorage.getItem(key);
      if (saved === 'en' || saved === 'sw') { setLocale(saved); return; }
      if (portalModel?.role !== 'tenant') return;
      const legacyKey = key + '.' + portalModel.id;
      const legacy = localStorage.getItem(legacyKey);
      if (legacy === 'en' || legacy === 'sw') setLocale(legacy);
      if (legacy === 'en' || legacy === 'sw') {
        localStorage.setItem(key, legacy);
        localStorage.removeItem(legacyKey);
      }
    } catch { /* Locale preference is optional when browser storage is unavailable. */ }
  }, [account.id, portalModel?.id, portalModel?.role]);
  const changeLocale = next => {
    if (!['en', 'sw'].includes(next)) return;
    setLocale(next);
    try { localStorage.setItem('houzey.locale.' + account.id, next); } catch { /* The setting still applies for this session. */ }
  };
  const learning = useResource(account ? '/learning' : null, learningRevision);
  const progress = [...(learning.value ?? []).filter(row => !savedProgress.some(saved => saved.key === row.key)), ...savedProgress];
  const intro = learningStatus(progress, orientation);
  const book = route.view === 'book' ? page.value : null;
  const error = failure || page.error || operation.error || desk.error;

  useEffect(() => {
    if (!route.notice || !workspace || desk.loading || desk.error) return;
    const alert = workspace.alerts.find(item => item.id === route.notice);
    const destination = messageNotificationRoute(route.notice, workspace);
    const next = destination ?? { view: 'today' };
    window.history.replaceState(null, '', routeURL(next));
    setRoute(next);
    setStatus(destination ? '' : 'This notification is unavailable for your account. Open Notifications to see your current alerts.');
    overlay.reset();
    if (destination && alert && !alert.read && alert.view === 'portal') {
      void submitOperation(alert.propertyId, alert.version, 'alert-read', { id: alert.id }, undefined, { membership: alert.membership });
    }
  }, [route.notice, workspace, desk.loading, desk.error]);

  useEffect(() => {
    const ready = event => { event.preventDefault(); setInstallPrompt(event); };
    const installed = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  useEffect(() => {
    if (route.view === 'census' && failure) errorPanel.current?.focus();
  }, [route.view, failure]);

  useEffect(() => {
    if (account && workspace) pruneFieldDrafts(account.id, workspace.properties.filter(row => row.role === 'caretaker').map(row => row.id));
  }, [account, workspace]);

  useEffect(() => {
    const restore = () => {
      if (overlay.handlePop()) return;
      const next = locationRoute();
      setRoute(next);
      setStatus('');
      setFailure(null);
      setFocus(next.view === 'book' && next.section ? { bookId: next.id, section: next.section, record: next.target } : null);
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    if (!account) return;
    const update = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) setWorkspaceRevision(value => value + 1);
    };
    const timer = setInterval(update, 20_000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, [account?.id]);

  useEffect(() => {
    const initial = locationRoute();
    if (initial.view === 'book' && initial.section) setFocus({ bookId: initial.id, section: initial.section, record: initial.target });
  }, []);

  useEffect(() => {
    if (!focus || dialog || focus.bookId && focus.bookId !== book?.id) return;
    const frame = requestAnimationFrame(() => {
      if (focus.procedure) setDialog({ kind: 'help', view: 'procedures', record: focus.procedure });
      else if (focus.section) showSection(focus.section, focus.record);
      else if (focus.main) {
        mainContent.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
      else helpButton.current?.focus();
      setFocus(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, dialog, book?.id]);

  function go(next, { keepStatus = false, target = null } = {}) {
    const url = routeURL(next);
    if (!overlay.navigate(url)) return;
    setRoute(next);
    setFailure(null);
    if (!keepStatus) setStatus('');
    setFocus(target);
    setDocumentToPrint(null);
  }

  function navigateWorkspace(view) {
    const selectedProperty = staffRoute.scope ?? book?.propertyId ??
      (['property', 'edit'].includes(route.view) ? route.id : null) ??
      (operationalViews.includes(staffRoute.view) ? portalModel?.id : null);
    const available = operationalViews.includes(view) ? operationalProperties(workspace, view) :
      portfolioViews.includes(view) ? workspace.properties.filter(property => staffRoles.includes(property.role)) : [];
    const scope = available.some(property => property.id === selectedProperty) ? selectedProperty : available.length === 1 ? available[0].id : null;
    const membership = operationalMemberships(available.find(row => row.id === scope), view).some(item => item.id === staffRoute.membership)
      ? staffRoute.membership : null;
    go({ view, scope, membership }, { target: { main: true } });
  }

  const refresh = () => {
    setFailure(null);
    setWorkspaceRevision(value => value + 1);
    setRevision(value => value + 1);
  };
  const openBook = (id, section, record) => go({ view: 'book', id, section, target: record },
    { target: section ? { bookId: id, section, record } : null });
  const openTask = task => {
    if (task.bookId) go({ view: 'book', id: task.bookId, section: task.section }, {
      target: { bookId: task.bookId, section: task.section, procedure: task.kind === 'procedure' ? task.id : null },
    });
    else go({ view: task.view, scope: task.propertyId, target: task.target });
  };
  const openProperty = id => go({ view: 'property', id });
  const help = (id, section) => setDialog({ kind: 'help', id, section });
  const closeDialog = () => setDialog(null);
  const openPushSettings = () => setDialog({ kind: 'push-settings' });
  const orientationDialog = () => setDialog({ kind: 'orientation' });

  async function saveLearning(item, action, position) {
    const saved = await sendJSON('/learning', { key: item.id, version: item.version, action, position });
    setSavedProgress(rows => [...rows.filter(row => row.key !== saved.key), saved]);
    return saved;
  }

  async function submit(path, input, complete, method = 'POST', { key, onError, retryInput = input } = {}) {
    if (inFlight.current) return false;
    if (!navigator.onLine) {
      setFailure(new Error('You’re offline. Reconnect before sending changes.'));
      return false;
    }
    inFlight.current = true;
    setBusy(true);
    setStatus('');
    setFailure(null);
    const signature = method + path + JSON.stringify(retryInput);
    const sourceURL = location.href;
    if (!key && pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() };
    try {
      const result = await sendJSON(path, input, { method, key: key ?? pending.current.key });
      if (!key) pending.current = null;
      if (location.href === sourceURL) complete(result);
      else setRevision(value => value + 1);
      return true;
    } catch (error) {
      if (!key && error.status && error.status < 500) pending.current = null;
      if (location.href === sourceURL) setFailure(navigator.onLine ? error : new Error('You’re offline. Reconnect and try again.'));
      onError?.(error);
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function showBook(result) {
    go({ view: 'book', id: result.id }, { keepStatus: true });
    setStatus(result.audit[0]?.summary ?? 'Book updated.');
    setRevision(value => value + 1);
  }

  const send = (command, input = {}) => submit(bookPath(book.id) + '/commands/' + command, { version: book.version, input }, showBook);
  const saveProperty = input => {
    const editing = route.view === 'edit';
    return submit(editing ? propertyPath(route.id) : '/properties', editing ? { version: page.value.version, input } : input, next => {
      go({ view: 'property', id: next.id }, { keepStatus: true });
      setStatus('Property setup saved.');
      setRevision(value => value + 1);
    }, editing ? 'PUT' : 'POST');
  };
  async function submitOperation(id, version, action, input = {}, done, options) {
    let output;
    const membership = options?.membership ?? (id === portalModel?.id ? staffRoute.membership : null);
    await submit(operationsPath(id, membership, action), { version, input, ...(membership && { membership }) }, result => {
      output = result;
      if (!['thread-read', 'alert-read'].includes(action)) setStatus(result.summary);
      setRevision(value => value + 1);
      done?.(result);
    }, 'POST', options);
    return output;
  }

  const sendOperation = (action, input, options) => submitOperation(
    portalModel.id, options?.version ?? portalModel.version, action, input, undefined, { ...options, membership: staffRoute.membership });
  const saveKcbOnboarding = ({ currentPassword, ...input }) => {
    const command = { version: portalModel.version, ...(staffRoute.membership && { membership: staffRoute.membership }), ...input };
    return submit(propertyPath(portalModel.id) + '/integrations/kcb-buni', { ...command, currentPassword }, result => {
      setStatus(result.summary);
      setRevision(value => value + 1);
    }, 'POST', { retryInput: command });
  };
  async function markAllAlerts() {
    const unread = (workspace?.alerts ?? []).filter(item => !item.read);
    for (const item of unread.filter(row => row.finance)) {
      await submit('/finance-alerts/' + item.id + '/read', {}, () => setWorkspaceRevision(value => value + 1));
    }
    for (const item of unread.filter(row => row.task)) {
      await submit('/work-queue/seen', { id: item.id }, () => setWorkspaceRevision(value => value + 1));
    }
    const grouped = new Map();
    for (const item of unread.filter(row => !row.finance && !row.task)) {
      if (!grouped.has(item.propertyId)) grouped.set(item.propertyId, item);
    }
    for (const item of grouped.values()) {
      await submitOperation(item.propertyId, item.version, 'alerts-read-all', {}, undefined, { membership: item.membership });
    }
  }

  const print = model => {
    flushSync(() => setDocumentToPrint(model));
    window.print();
  };
  const portalContexts = operationalProperties(workspace, 'portal').flatMap(property => operationalMemberships(property, 'portal').map(item => ({
    value: property.id + '::' + (item.id ?? ''), propertyId: property.id, property: property.name, membership: item.id ?? null,
    role: item.role, label: item.label,
  })));
  const operationPage = <OperationsPage route={staffRoute} model={portalModel} properties={operationProperties} go={go}
    openBook={openBook} send={sendOperation} saveKcbOnboarding={saveKcbOnboarding} busy={busy} print={print} help={help}
    canCreate={canCreate} tenantMobileNav={tenantMobileNav} tenantOnly={tenantOnly} locale={locale} contexts={portalContexts} simpleOwner={simpleOwner} />;
  const openAlert = item => {
    if (item.accountReset) {
      go({ view: 'accounts', target: item.target });
      return;
    }
    if (item.finance) {
      const jump = () => go({ view: 'portal', scope: item.propertyId, membership: item.membership, tab: item.tab, target: item.target });
      if (item.read) jump();
      else void submit('/finance-alerts/' + item.id + '/read', {}, () => {
        setWorkspaceRevision(value => value + 1);
        jump();
      });
      return;
    }
    if (item.task) {
      if (item.read) openTask(item.task);
      else void submit('/work-queue/seen', { id: item.id }, () => {
        setWorkspaceRevision(value => value + 1);
        openTask(item.task);
      });
      return;
    }
    const property = workspace.properties.find(row => row.id === item.propertyId);
    const role = property?.memberships?.find(row => row.id === item.membership)?.role ?? property?.role;
    const field = role === 'caretaker';
    const view = field && !['checklists', 'readings'].includes(item.view) ? 'portal' : item.view === 'inbox' ? 'messages' : item.view;
    const tab = field && item.view === 'inbox' ? 'Messages' : field && item.view === 'repairs' ? 'Repairs' : undefined;
    const jump = () => go({ view, scope: item.propertyId, membership: item.membership, tab, target: item.target });
    if (item.read) jump();
    else void submitOperation(item.propertyId, item.version, 'alert-read', { id: item.id }, jump, { membership: item.membership });
  };
  const unread = workspace?.alerts.filter(alert => !alert.read).length ?? 0;
  const changeFilters = changes => go({ ...staffRoute, ...changes, target: null });
  const queueProperties = new Map((workspace?.properties ?? []).map(row => [row.id, row]));
  if (route.view === 'queue') for (const row of page.value ?? []) queueProperties.set(row.propertyId, { id: row.propertyId, name: row.property });
  const extraProperties = route.view === 'properties' && page.value
    ? workspace?.properties.filter(row => ['manager', 'finance', 'desk'].includes(row.role) && !page.value.some(property => property.id === row.id)) ?? [] : [];
  const quick = [
    ['Add property', { view: 'add' }, workspace?.staff && canCreate],
    ['Add a tenancy', { view: 'tenants', target: 'new-tenancy' }, operationalProperties(workspace, 'tenants').some(row => ['operator', 'manager', 'desk'].includes(row.role))],
    ['Request a repair', { view: 'repairs', target: 'new-repair' }, operationalProperties(workspace, 'repairs').length],
    ['Record payment evidence', { view: 'payments', target: 'new-payment' }, operationalProperties(workspace, 'payments').length],
  ];
  const recommend = book?.role === 'reviewer' ? 'reviewer-tour' : book?.config.mode === 'agency_managed' ? 'agency-tour' : 'owner-tour';

  return <div className={'pilot-app' + (tour ? ' pilot-tour-active' : '')}>
    <a className="skip-link" href="#pilot-main">Skip to content</a>
    <header className="pilot-top"><div className="pilot-top-inner">
      <a className="pilot-brand" href="/" aria-label="HOUZEY ERP home"><Brand /></a>
      {account && <div className="pilot-top-actions">
        {workspace?.staff && <Button className="pilot-tool-button" tone="ghost" icon="search" aria-label="Search workspace" onClick={() => setDialog({ kind: 'search' })}><span className="pilot-toolbar-label">Search</span></Button>}
        {quick.some(row => row[2]) && <Button className="pilot-tool-button ops-quick-button" tone="ghost" icon="plus" aria-label="Quick actions"
          onClick={() => setDialog({ kind: 'quick' })} />}
        <Button className="pilot-tool-button ops-bell" tone="ghost" icon="bell" aria-label={unread ? unread + ' unread notifications' : 'Notifications'} onClick={() => setDialog({ kind: 'alerts' })}>
          {unread > 0 && <span className="ops-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</Button>
        <Button className="pilot-tool-button" icon="help" ref={helpButton} aria-label="Help Center" onClick={() => help()}><span className="pilot-toolbar-label">Help</span></Button>
        <Button ref={accountAnchor} className="pilot-account-button" icon="user" aria-label="My HOUZEY account" aria-haspopup="dialog" aria-expanded={dialog?.kind === 'account'}
          onClick={() => setDialog(dialog?.kind === 'account' ? null : { kind: 'account', section: 'menu' })}><span className="pilot-toolbar-label">{account.name || 'My account'}</span></Button>
      </div>}
    </div></header>

    <main className={'pilot-layout' + (bottomNav ? ' pilot-layout--bottom-nav' : '') + (tenantOnly ? ' pilot-layout--tenant-only' : '')} id="pilot-main">
      <WorkspaceNavigation view={staffRoute.view} workspace={workspace} canCreate={canCreate} navigate={navigateWorkspace}
        busy={busy} tenantMobileNav={tenantMobileNav} tenantOnly={tenantOnly} moreOpen={dialog?.kind === 'navigation'}
        openMore={() => setDialog({ kind: 'navigation' })} closeMore={closeDialog} simpleOwner={simpleOwner} />
      <div className="pilot-main stack" tabIndex={-1} ref={mainContent}>
        {!online && <p className="pilot-info" role="status">You’re offline. Displayed records may be out of date. Reconnect before sending changes.</p>}
        {error && <div className="pilot-alert" role="alert" tabIndex={-1} ref={errorPanel}><Icon name="alert" /><div><strong>{error.message}</strong>
          {Array.isArray(error.details) && <ul>{error.details.map(message => <li key={message}>{message}</li>)}</ul>}
          <Button icon="retry" onClick={refresh} disabled={busy}>Refresh</Button>
        </div></div>}
        {status && <p className="pilot-info" role="status">{status}</p>}
        {busy && route.view === 'census' && <p className="muted" role="status">Saving changes…</p>}
        {(page.loading && !page.value || desk.loading && !desk.value || operation.loading && !operation.value) && <p className="muted" role="status">Loading workspace…</p>}
        {staffRoute.view === 'accounts' && workspace?.accountsAdmin && <Accounts account={account} target={route.target} updated={workspaceRevision} help={help}
          refreshAlerts={() => setWorkspaceRevision(value => value + 1)} />}
        {staffRoute.view === 'accounts' && workspace && !workspace.accountsAdmin && <Panel title="Login accounts" subtitle="This view is available to the owner and technical administrators." />}
        {portalOnly && staffRoute.view === 'today' && <Panel title="Property access pending" subtitle="You are signed in. Contact your property team to activate your access." />}
        {account && route.view === 'invite' && <Panel title="Accept property access" subtitle={'Signed in as ' + (account.name || account.id)}>
          <p>Accept this invitation to activate the property role prepared for your account.</p>
          <Button tone="primary" icon="check" disabled={busy || !online} onClick={() => submit(propertyPath(route.scope) + '/accept-invitation',
            { token: window.location.hash.slice(1) }, () => {
              history.replaceState(null, '', '/');
              go({ view: 'today' }, { keepStatus: true });
              setStatus('Property access activated.');
              setWorkspaceRevision(value => value + 1);
            })}>Accept invitation</Button>
        </Panel>}
        {account && route.view === 'properties' && page.value && <>
          {!simpleOwner && !tour && (learning.value || savedProgress.length > 0) && !intro?.completed && (!intro?.snoozedUntil || Date.parse(intro.snoozedUntil) <= Date.now()) &&
            <GettingStarted start={orientationDialog} postpone={() => saveLearning(orientation, 'postpone', intro?.position ?? 0)} status={intro} />}
          <PropertyList properties={page.value} simpleOwner={simpleOwner} open={id => simpleOwner && operationalProperties(workspace, 'units').some(prop => prop.id === id)
            ? go({ view: 'units', scope: id }) : openProperty(id)} add={canCreate ? () => go({ view: 'add' }) : null}
            extra={extraProperties} openOperations={id => go({ view: 'units', scope: id })} />
        </>}
        {account && (route.view === 'add' && canCreate || route.view === 'edit' && page.value) &&
          <PropertyForm key={route.id ?? 'new'} property={route.view === 'edit' ? page.value : null} save={saveProperty} busy={busy} help={help}
            cancel={() => route.id ? openProperty(route.id) : go({ view: 'properties' })} />}
        {page.value && route.view === 'property' &&
          <PropertyView property={page.value} busy={busy} openBook={openBook} help={help}
            startEditing={() => go({ view: 'edit', id: route.id })}
            openSettings={operationalProperties(workspace, 'settings').some(prop => prop.id === route.id)
              ? () => go({ view: 'settings', scope: route.id }, { target: { main: true } }) : null}
            manage={operationalProperties(workspace, 'units').some(prop => prop.id === route.id)
              ? () => go({ view: 'units', scope: route.id }) : null}
            checkUnits={operationalProperties(workspace, 'census').some(prop => prop.id === route.id)
              ? () => go({ view: 'census', scope: route.id }) : null}
            openFirst={input => submit(propertyPath(route.id) + '/books', input, showBook)} />}
        {page.value && route.view === 'books' && <section className="stack">
          <header className="pilot-book-head"><div><h1>Property books</h1><p>Rent, reconciliation and approved closes for your reporting months.</p></div></header>
          <div className="card card-pad stack">{page.value.length ? <BookList books={page.value} open={openBook} />
            : <><h2>No reporting books yet</h2><Button className="pilot-copy" icon="right" onClick={() => go({ view: 'properties' })}>Open Properties</Button></>}</div>
        </section>}
        {page.value && route.view === 'queue' && <UnifiedQueue books={page.value} tasks={workspace?.tasks ?? []} properties={[...queueProperties.values()]}
          filters={route} change={changeFilters} open={openTask} refresh={refresh} />}
        {staffRoute.view === 'today' && workspace?.staff && !simpleOwner && !tour && (learning.value || savedProgress.length > 0) &&
          !intro?.completed && (!intro?.snoozedUntil || Date.parse(intro.snoozedUntil) <= Date.now()) &&
          <GettingStarted start={orientationDialog} postpone={() => saveLearning(orientation, 'postpone', intro?.position ?? 0)} status={intro} />}
        {staffRoute.view === 'today' && workspace?.staff && canCreate && workspace.properties.length === 0 && !tour &&
          <Panel title="Register your first property"
            subtitle="Property settings and tenant access are available after you save a property."
            action={<Button tone="primary" icon="plus" onClick={() => navigateWorkspace('add')}>Add property</Button>} />}
        {simpleEligible && ['today', 'rent'].includes(staffRoute.view) && <div className="inline">
          <Button tone="ghost" disabled={busy} onClick={() => {
            const next = !simpleOwner;
            if (staffRoute.view === 'rent') go({ view: 'today', scope: staffRoute.scope });
            setSimplePreference(next);
            try { localStorage.setItem('houzey.simple-owner.' + account.id, next ? '1' : '0'); } catch { /* optional display preference */ }
          }}>{simpleOwner ? 'Return to existing workspace' : 'Try simpler owner view'}</Button>
          {simpleOwner && <small className="muted">Pilot view. Finance setup is unchanged.</small>}
        </div>}
        {isPortfolio && page.value && !(portalOnly && staffRoute.view === 'today') && <PortfolioPage view={staffRoute.view} model={page.value} scope={staffRoute.scope} owner={staffRoute.owner}
          change={changeFilters} go={go} openBook={openBook} workspace={workspace} openTask={openTask} print={print} simpleOwner={simpleOwner} canCreate={canCreate}>
          {['payments', 'owner-finance'].includes(staffRoute.view) && operationPage}
        </PortfolioPage>}
        {workspace && operationalViews.includes(staffRoute.view) && operationPage}
        {book && <>
          <Button className="pilot-copy" tone="ghost" icon="left" disabled={busy} onClick={() => openProperty(book.propertyId)}>Property overview</Button>
          <BookView key={book.id} book={book} send={send} open={openBook} busy={busy} account={account} help={help} printDocument={print}
            stageRegister={async () => {
              try { return await send('rent-roll', await request(operationsPath(book.propertyId) + '/rent-roll?period=' + book.config.period)); }
              catch (error) { setFailure(error); return false; }
            }}
            openUnits={operationalProperties(workspace, 'units').some(row => row.id === book.propertyId)
              ? () => go({ view: 'units', scope: book.propertyId }) : null}
            procedures={() => setDialog({ kind: 'help', view: 'procedures' })} />
        </>}
        <DocumentSheet model={documentToPrint} />
      </div>
    </main>

    {tour && <TourCard key={tour.id} tour={tour} progress={progress} save={saveLearning} book={book}
      close={() => { setTour(null); setFocus({}); }} openGuide={help} />}
    {dialog?.kind === 'account' && <AccountMenu key={dialog.section} account={account} anchor={accountAnchor} section={dialog.section}
      locale={locale} onLocaleChange={changeLocale}
      context={picked ? [roles[picked.role], picked.name].filter(Boolean).join(' � ') : workspace?.staff ? 'Management workspace' : undefined}
      open={section => setDialog({ kind: 'account', section })} close={closeDialog} closeMenu={overlay.closeAccountMenu}
      setDirty={overlay.setDirty} setLocked={overlay.setLocked} signOut={signOut} sessionEnded={sessionEnded}
      openPushSettings={openPushSettings} help={() => help()} install={installPrompt && (async () => {
        try { await installPrompt.prompt(); } finally { setInstallPrompt(null); }
      })} />}
    {dialog?.kind === 'help' && <HelpCenter initial={dialog} close={closeDialog} book={book} progress={progress} recommend={recommend} save={saveLearning}
      jump={section => { closeDialog(); setFocus({ section }); }} onTour={selected => { setTour(selected); closeDialog(); }} onOrientation={orientationDialog}
      learningError={learning.error} retry={() => setLearningRevision(value => value + 1)} />}
    {dialog?.kind === 'alerts' && <Notifications items={workspace?.alerts ?? []} close={closeDialog} open={openAlert} markAll={markAllAlerts}
      pushSettings={account.mode === 'phone' ? openPushSettings : undefined} />}
    {dialog?.kind === 'push-settings' && <Modal title="Message push notifications" icon="bell" onClose={closeDialog}
      subtitle="Get an alert on this device when you receive a team message or tenant notice. Message contents stay inside HOUZEY.">
      <MessagePushSettings />
    </Modal>}
    {dialog?.kind === 'quick' && <Modal title="Quick actions" icon="plus" onClose={closeDialog}>
      <div className="stack-tight">{quick.filter(row => row[2]).map(([label, next]) => <Button key={label} onClick={() => go(next)} endIcon="chevronRight">{label}</Button>)}</div>
    </Modal>}
    {dialog?.kind === 'orientation' && <OrientationDialog progress={progress} save={saveLearning} close={closeDialog} />}
    {dialog?.kind === 'search' && <SearchDialog close={closeDialog} open={result => {
      if (result.propertyId) go({ view: result.view, scope: result.propertyId, target: result.id });
      else openBook(result.bookId, result.section, result.kind === 'book' ? null : result.kind + '-' + result.id);
      return true;
    }} />}
  </div>;
}
