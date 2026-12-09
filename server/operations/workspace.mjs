import { digest } from '../books/commands.mjs';
import { PilotError, requireInput } from '../books/inputs.mjs';
import { readableBooks } from '../books/repository.mjs';
import { reviewQueue, taskKey } from '../review-queue.mjs';
import { all, one } from '../db/queries.mjs';
import { activeActor, actorValues } from '../auth/store.mjs';
import { censusReviewRoles, moneyRoles, portalRoles, roles, staffRoles, teamRoles, unitName, walkRoles } from '../../shared/operations.mjs';
import { accessibleProperties, canReadThread, emptyOperations, propertyContext, propertyMemberships, team, tenancyUnits, visibleRepair } from './access.mjs';
import { applyOperation } from './actions.mjs';
import { visibleUnitChecks } from './census.mjs';
import { checklistTasks, checklistView } from './checklists.mjs';
import { expenseRequests } from './expense-requests.mjs';
import { assertWorkspaceCollectionReferenceUniqueness, collectionView } from './collections.mjs';
import { integrationView, kcbOnboardingAction } from './integrations.mjs';
import { pushOutboxWrite } from '../push/store.mjs';
import { meterTasks, meterView } from './meters.mjs';
import { billingView } from './billing-policy.mjs';
import { financeAlerts } from './finance-alerts.mjs';
import { arrearsView, latestIssuedVersion } from './arrears.mjs';
import { attachedEvidence } from './evidence-files.mjs';
import { portalFinance, proofFor, propertyBooks, receiptSummary, receiptTenancy } from './book-data.mjs';
import { filedRegister, recentRegisterImports } from './register.mjs';
import { noticeCategory, noticeDeliveryTime, noticeReadState } from '../../shared/notices.mjs';

const publicUnit = ({ id, code, block, floor, type }) => ({ id, code, block, floor, type });
const leases = (data, id) => data.tenancies.filter(row => !id || row.id === id);
const messageView = (thread, subject) => ({
  id: thread.id, title: thread.title, updated: thread.updated, unread: thread.read[subject] !== thread.messages.at(-1).id,
  messages: thread.messages.map(message => ({ id: message.id, by: message.by, body: message.body, at: message.at, mine: subject === message.subject })),
});
const alertsFor = ({ data, member }) => data.alerts.filter(row => row.subject === member.subject).map(({ subject, campaignId, recipientId, ...row }) => row);

export async function operationView(db, id, subject, { showIntegrations = false, membership = null } = {}) {
  const ctx = await propertyContext(db, id, subject, false, membership);
  requireInput(ctx.memberships.length <= 1 || membership, 'Select an authorised property role and tenancy context.', 409);
  const { role, scope } = ctx.member;
  const { config, data } = ctx;
  const internal = staffRoles.includes(role);
  const field = role === 'caretaker';
  const staffMoney = moneyRoles.includes(role);
  const collection = collectionView(ctx);
  const units = internal ? data.units : data.units.filter(unit => tenancyUnits(ctx).includes(unit.id)).map(publicUnit);
  const assigned = data.repairs.filter(repair => visibleRepair(ctx, repair));
  const repairs = role === 'tenant' ? assigned.map(({ id, title, detail, reporter, priority, status, at, updated, history }) => ({
    id, title, detail: reporter === subject ? detail : '', priority, status, at, updated,
    history: history.map(({ status, at, tenantNote }) => ({ status, at, tenantNote })),
  })) : assigned.map(({ reporter, tenancy, history, ...row }) => ({ ...row, ...(internal && { tenancy }), history }));
  const directory = teamRoles.includes(role) ? team(data, ctx.owner) : [];
  const people = directory.map(({ name, role, subject }) => ({ name, role, subject }));
  const contexts = propertyMemberships(ctx).map(item => {
    const lease = item.role === 'tenant' ? data.tenancies.find(row => row.id === item.scope) : null;
    const unit = lease && data.units.find(row => row.id === lease.unit);
    return { id: item.id, role: item.role, scope: item.scope ?? null,
      label: item.role === 'tenant' && lease ? [unitName(unit ?? {}), lease.terms.at(-1)?.reference].filter(Boolean).join(' · ') : roles[item.role] ?? item.role };
  });
  const view = { id, version: ctx.version, membership: ctx.member.id ?? null, contexts, property: config.property, role, mode: config.mode,
    units, repairs, alerts: alertsFor(ctx),
    tenancies: internal ? leases(data).map(lease => walkRoles.includes(role) ? lease : { ...lease, contact: undefined })
      : role === 'tenant' ? leases(data, scope).map(({ contact, collectionReferences, ...lease }) => lease) : [],
    fieldNotes: internal ? data.fieldNotes : field ? data.fieldNotes.filter(note => note.author === subject) : [],
    enquiries: staffMoney || role === 'desk' ? data.enquiries : role === 'tenant'
      ? data.enquiries.filter(row => row.tenancy === scope).map(({ origin, detail, channelVerified, history, ...row }) => ({
        ...row, channelVerified: channelVerified ? { label: channelVerified.label, paybill: channelVerified.paybill } : null,
        history: (history ?? [{ status: 'new', at: row.at }, ...(row.reviewed ? [{ status: row.status, at: row.reviewed, note: row.reply }] : [])])
          .map(({ status, at, note }) => ({ status, at, note })),
      })) : [],
    expenses: staffMoney || role === 'manager' ? data.expenses.map(({ maker, ...row }) => ({ ...row, mine: maker === subject })) : [],
    expenseRequests: expenseRequests(ctx).map(({ maker, ...row }) => row),
    deliveries: walkRoles.includes(role) ? data.deliveries : role === 'tenant'
      ? data.deliveries.filter(notice => notice.tenancy === scope && notice.status === 'delivered').map(({ campaignId, ...notice }) => ({
        ...notice, deliveredAt: noticeDeliveryTime(notice), category: noticeCategory(notice.category),
        ...noticeReadState(data, notice.id, ctx.member.subject, scope),
      })) : [],
    settings: internal || role === 'tenant' && !collection.configured ? data.settings : {},
    collection, billing: billingView(ctx),
    threads: data.threads.filter(row => canReadThread(ctx, row)).map(row => messageView(row, subject)).sort((a, b) => b.updated.localeCompare(a.updated)),
    people,
  };
  if (walkRoles.includes(role)) view.census = visibleUnitChecks(ctx).map(({ author, ...check }) => ({ ...check, mine: author === subject }));
  const [checklists, readings, arrears, files] = await Promise.all([checklistView(db, ctx), meterView(db, ctx), arrearsView(db, ctx), attachedEvidence(db, ctx)]);
  if (checklists) view.checklists = checklists;
  if (readings) view.readings = readings;
  if (arrears) view.arrears = arrears;
  if (role === 'caretaker') {
    const unitsById = new Map(data.units.map(unit => [unit.id, unit]));
    const leasesById = new Map(data.tenancies.map(lease => [lease.id, lease]));
    view.followUps = (data.promises ?? []).filter(row => row.assignedTo === subject && ['open', 'missed'].includes(row.status))
      .map(({ id: promiseId, tenancy, bill, promisedDate, followUpDue, status, contacts }) => {
        const lease = leasesById.get(tenancy), unit = unitsById.get(lease?.unit);
        return { id: promiseId, bill, tenant: lease?.name ?? 'Tenant', unit: unitName(unit ?? {}), promisedDate, followUpDue, status,
          visits: (contacts ?? []).filter(contact => contact.actor === subject).map(({ id, kind, note, at, by }) => ({ id, kind, note, at, by })) };
      });
  }
  view.files = files;
  if (role === 'operator') view.grants = data.grants.map(({ invitation, ...row }) => ({ ...row, inviteExpiresAt: invitation?.expiresAt }));
  if (showIntegrations && ctx.owner.subject === subject) view.integrations = integrationView(ctx);
  if (['operator', 'manager'].includes(role)) {
    const [file, imports] = await Promise.all([filedRegister(db, id), recentRegisterImports(db, ctx)]);
    view.registerImports = imports;
    view.filed = file && !file.rows.some(row => row.billingDetail) ? { period: file.period, bookId: file.bookId, count: file.rows.length } : null;
    if (role === 'operator') view.propertyCode = config.propertyCode;
    view.assignees = directory.filter(row => ['operator', 'manager', 'caretaker'].includes(row.role))
      .map(({ name, role, subject, units }) => ({ name, role, subject, units }));
  }
  if (staffMoney && data.enquiries.some(row => row.status === 'new')) {
    view.receipts = (await propertyBooks(db, id)).flatMap(book => {
      const proof = proofFor(book.state);
      return proof.receipts.filter(receipt => !receipt.reversed && data.enquiries.some(row => row.status === 'new' &&
        row.tenancy === receiptTenancy(receipt, book.state, proof) && row.reference.toUpperCase() === (receipt.externalKey ?? receipt.key).toUpperCase() && row.amount === receipt.amount && row.date === receipt.date))
        .map(receipt => ({ ...receiptSummary(book, receipt), tenancy: receiptTenancy(receipt, book.state, proof) }));
    });
  }
  if (portalRoles.includes(role)) view.finance = await portalFinance(db, ctx);
  if (staffMoney && data.expenses.some(row => row.status === 'approved')) {
    const books = await propertyBooks(db, id);
    view.postedExpenses = books.filter(({ state }) => state.close).flatMap(({ id, state }) =>
      (state.statements.bank?.rows ?? []).filter(row => row.type === 'repair_debit').map(row =>
        ({ id, reference: row.reference, date: row.date, amount: -row.amount })));
  }
  return view;
}

async function ensureState(db, ctx) {
  if (ctx.legacy) {
    await db.prepare('insert into erp_property(id,owner_subject,created_at,settings_json) values(?,?,?,?) on conflict(id) do nothing')
      .bind(ctx.id, ctx.owner.subject, ctx.legacy.created_at, JSON.stringify(ctx.config)).run();
  }
  if (ctx.version === 0) {
    await db.prepare('insert into erp_operations(property_id,data_json) values(?,?) on conflict(property_id) do nothing')
      .bind(ctx.id, JSON.stringify(emptyOperations())).run();
  }
}

const pushMessageActions = new Set(['thread-create', 'thread-reply', 'notice-send', 'campaign-confirm']);

export async function updateOperations(db, id, subject, action, body, key, { actor, pushEnabled = false, continuousEvent = false } = {}) {
  requireInput(action !== 'continuous-portal-notice' || continuousEvent === true && !pushEnabled, 'Internal isolated delivery only.', 403);
  const changesIntegration = action === kcbOnboardingAction;
  if (changesIntegration) {
    requireInput(actor?.authority === 'owner' && actor.id === subject && actor.scope === subject,
      'Use the verified owner settings to change this integration.', 403);
  }
  const accepting = action === 'grant-accept';
  const membership = body.membership ?? null;
  const ctx = await propertyContext(db, id, subject, accepting, membership);
  requireInput(accepting || ctx.memberships.length <= 1 || membership, 'Select an authorised property role and tenancy context.', 409);
  const { input = {} } = body;
  const version = accepting ? ctx.version : body.version;
  requireInput(Number.isInteger(version) && version >= 0 && input && typeof input === 'object' && !Array.isArray(input),
    'Include an operation and the version you reviewed.', 400);
  const fingerprint = await digest(JSON.stringify({ action, ...(accepting ? {} : { version }), ...(membership && { membership }), input }));
  const saved = () => one(db, 'select fingerprint, revision, summary, target from erp_operations_event where property_id=? and actor=? and client_key=?', id, subject, key);
  const replay = row => {
    requireInput(row.fingerprint === fingerprint, 'This request key belongs to a different action.', 409);
    return { version: row.revision, summary: row.summary, target: row.target };
  };
  const existing = await saved();
  if (existing) return replay(existing);
  requireInput(version === ctx.version, 'The property changed. Refresh, review the update and try again.', 409);
  const at = new Date().toISOString();
  const priorAlerts = ctx.data.alerts.length;
  const { summary, target = null, writes = [], bookVersion } = await applyOperation(db, ctx, action, input, at);
  if (['collection-propose', 'collection-review', 'collection-reference-propose', 'collection-migration-propose', 'lease-create', 'lease-renew']
    .includes(action)) await assertWorkspaceCollectionReferenceUniqueness(db, ctx);
  const newMessages = pushEnabled && pushMessageActions.has(action) ? ctx.data.alerts.slice(0, ctx.data.alerts.length - priorAlerts) : [];
  const json = JSON.stringify(ctx.data);
  requireInput(new TextEncoder().encode(json).length <= 1_500_000, 'This property has reached its operations storage limit.', 409);
  await ensureState(db, ctx);
  const next = version + 1;
  const statements = [
    db.prepare('insert into erp_operations_event(property_id,revision,actor,action,client_key,fingerprint,event_at,summary,target) select property_id,?,?,?,?,?,?,?,? from erp_operations where property_id=? and version=?' +
      (bookVersion ? ' and ' + latestIssuedVersion + '=?' : '') + (changesIntegration ? ' and ' + activeActor : ''))
      .bind(next, subject, action, key, fingerprint, at, summary, target, id, version,
        ...(bookVersion ? [id, bookVersion.period, bookVersion.id + ':' + bookVersion.revision] : []),
        ...(changesIntegration ? actorValues(actor) : [])),
    ...writes,
    ...(newMessages.length ? pushOutboxWrite(db, {
      property: id, next, previous: version, actor: subject, key, fingerprint, at, alerts: newMessages,
    }) : []),
    db.prepare('update erp_operations set version=?, data_json=? where property_id=? and version=? and exists (select 1 from erp_operations_event where property_id=? and revision=? and actor=? and client_key=?)')
      .bind(next, json, id, version, id, next, subject, key),
  ];
  try {
    const result = await db.batch(statements);
    if (result.at(-1).meta.changes === 1) return { version: next, summary, target };
  } catch (error) {
    const prior = await saved();
    if (prior) return replay(prior);
    throw error;
  }
  const prior = await saved();
  if (prior) return replay(prior);
  throw new PilotError(409, 'The property changed. Refresh, review the update and try again.');
}

export function operationTasks(ctx) {
  const { id: propertyId, config, member, data } = ctx;
  const { role, subject } = member;
  const task = (row, view, group, label, mine, detail) => ({ propertyId, property: config.property, target: row.id,
    view, group, label, mine, detail, at: row.updated ?? row.at });
  const tasks = [];
  for (const check of visibleUnitChecks(ctx)) {
    const label = unitName(check.details);
    if (check.status === 'review' && censusReviewRoles.includes(role)) tasks.push(task(check, 'census', 'Unit checks', 'Review ' + label, true));
    if (check.status === 'returned' && check.author === subject) tasks.push(task(check, 'census', 'Unit checks', 'Update ' + label, true, 'Needs changes'));
  }
  if (['operator', 'manager', 'desk', 'caretaker'].includes(role)) {
    tasks.push(...data.repairs.filter(row => visibleRepair(ctx, row) && row.status !== 'closed').map(row =>
      task(row, role === 'caretaker' ? 'portal' : 'repairs', 'Repairs', row.title, row.assignee === subject || !row.assignee && (row.reporter === subject || ['operator', 'manager'].includes(role)), row.priority)));
  }
  if (role === 'caretaker') tasks.push(...(data.promises ?? []).filter(row => row.assignedTo === subject && ['open', 'missed'].includes(row.status) &&
    row.followUpDue <= todayInKenya()).map(row => task(row, 'portal', 'Collections', 'Follow up payment promise', true, row.status === 'missed' ? 'Promise missed' : 'Contact due')));
  if (moneyRoles.includes(role)) {
    tasks.push(...(data.disputes ?? []).filter(row => row.status === 'open').map(row =>
      task(row, 'payments', 'Bill disputes', 'Review bill dispute', true, row.bill)));
    tasks.push(...data.enquiries.filter(row => row.status === 'new').map(row =>
      task(row, 'payments', 'Payment enquiries', 'Review ' + row.reference, true)));
    tasks.push(...data.expenses.filter(row => row.status === 'review' || row.status === 'returned' && row.maker === subject).map(row =>
      task(row, 'owner-finance', 'Expenses', row.title, row.status === 'returned' || config.mode !== 'agency_managed' || row.maker !== subject, row.status)));
    tasks.push(...expenseRequests(ctx).filter(row => ['review', 'incurred'].includes(row.status)).map(row =>
      task(row, 'owner-finance', 'Expenses', row.title, true, row.status === 'review' ? 'Approve spending' : 'Verify invoice')));
    tasks.push(...(data.collection?.proposals ?? []).filter(row => row.status === 'review' && row.maker !== subject).map(row =>
      task(row, 'settings', 'Payment channels', 'Review ' + row.channel.label, true, 'PayBill instructions')));
    if (data.billing?.pending && data.billing.pending.maker !== subject) {
      tasks.push(task(data.billing.pending, 'settings', 'Billing policy', 'Review billing policy', true));
    }
    tasks.push(...data.tenancies.filter(row => row.movedOut && !row.movedOut.financeReviewed).map(row =>
      task({ ...row, at: row.movedOut.at }, 'tenants', 'Move-outs', 'Review move-out', true, row.name)));
  }
  if (walkRoles.includes(role)) tasks.push(...data.deliveries.filter(row => row.status === 'failed').map(row =>
    task(row, 'messages', 'Notices', 'Retry ' + row.title, true)));
  return tasks;
}

export async function workspace(db, subject) {
  const [properties, books] = await Promise.all([accessibleProperties(db, subject), readableBooks(db, subject)]);
  const active = properties.map(ctx => ({ id: ctx.id, name: ctx.config.property, role: ctx.member.role,
    memberships: propertyMemberships(ctx).map(item => {
      const lease = item.role === 'tenant' ? ctx.data.tenancies.find(row => row.id === item.scope) : null;
      const unit = lease && ctx.data.units.find(row => row.id === lease.unit);
      return { id: item.id, role: item.role, scope: item.scope ?? null,
        label: item.role === 'tenant' && lease ? [unitName(unit ?? {}), lease.terms.at(-1)?.reference].filter(Boolean).join(' · ') : roles[item.role] ?? item.role };
    }) }));
  const staff = !active.length || active.some(row => row.memberships.some(item => staffRoles.includes(item.role))) || books.length > 0;
  const [financeTasks, reads, routineTasks, readingTasks, financeInbox] = await Promise.all([
    reviewQueue(db, subject, books), all(db, 'select task_key from erp_queue_seen where subject=?', subject),
    Promise.all(properties.map(ctx => checklistTasks(db, ctx))),
    Promise.all(properties.map(ctx => meterTasks(db, ctx))),
    financeAlerts(db, subject),
  ]);
  const seen = new Set(reads.map(row => row.task_key));
  const activityEntries = await Promise.all(properties.filter(ctx => staffRoles.includes(ctx.member.role)).map(async ctx => {
    const recent = await all(db, "select revision, summary, event_at as at from erp_operations_event where property_id=? and action not in ('thread-create','thread-reply','thread-read','alert-read','census-save','census-discard') order by revision desc limit 8", ctx.id);
    return recent.map(row => ({ ...row, property: ctx.config.property, propertyId: ctx.id }));
  }));
  const alerts = properties.flatMap(ctx => alertsFor(ctx).map(alert => {
    const memberships = propertyMemberships(ctx);
    const delivery = ctx.data.deliveries.find(row => row.id === alert.target);
    const repair = ctx.data.repairs.find(row => row.id === alert.target);
    const dispute = ctx.data.disputes?.find(row => row.id === alert.target);
    const enquiry = (ctx.data.enquiries ?? []).find(row => row.id === alert.target);
    const promise = (ctx.data.promises ?? []).find(row => row.id === alert.target);
    const thread = ctx.data.threads.find(row => row.id === alert.target);
    const grant = ctx.data.grants.find(row => row.id === alert.target && row.subject === subject && row.active);
    const tenancy = delivery?.tenancy ?? repair?.tenancy ?? dispute?.tenancy ?? enquiry?.tenancy ?? promise?.tenancy;
    const tenantMembership = alert.view === 'portal' && tenancy
      ? memberships.find(row => row.role === 'tenant' && row.scope === tenancy) : null;
    const targetMembership = grant ? memberships.find(row => row.id === grant.id) : null;
    const rolesForView = alert.view === 'inbox' ? teamRoles
      : alert.view === 'payments' ? [...moneyRoles, 'desk']
        : alert.view === 'owner-finance' ? ['operator', 'finance', 'manager']
          : alert.view === 'repairs' ? ['operator', 'manager', 'desk', 'caretaker']
            : alert.view === 'settings' ? ['operator']
              : alert.view === 'tenants' ? staffRoles
                : alert.view === 'portal' ? ['tenant', 'owner', 'delegate', 'caretaker'] : staffRoles;
    const selected = tenantMembership ?? targetMembership ?? memberships.find(row => rolesForView.includes(row.role)) ??
      (memberships.length === 1 ? memberships[0] : null);
    const category = alert.view === 'payments' || dispute || enquiry || promise ? 'payments'
      : delivery ? 'notices' : repair || thread ? 'support'
        : grant || alert.view === 'settings' ? 'access' : 'operations';
    return { ...alert, category, propertyId: ctx.id, version: ctx.version, property: ctx.config.property,
      ...(selected?.id && { membership: selected.id }) };
  }));
  const names = new Map(active.filter(row => row.role === 'tenant').map(row => [row.id, row.name]));
  alerts.push(...financeInbox.filter(row => names.has(row.propertyId)).map(row => ({ ...row, category: 'payments', property: names.get(row.propertyId) })));
  alerts.push(...financeTasks.map(task => ({ task, id: taskKey(task), property: task.property, title: task.title,
    at: task.since, read: seen.has(taskKey(task)) })));
  return { properties: active, alerts: alerts.sort((a, b) => b.at.localeCompare(a.at)),
    staff, books: books.length, financeTasks, tasks: [...properties.flatMap(operationTasks), ...routineTasks.flat(), ...readingTasks.flat()]
      .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')),
    activity: activityEntries.flat().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12),
  };
}
