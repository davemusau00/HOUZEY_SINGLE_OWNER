import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openLocalDatabase } from '../server/db/sqlite.mjs';
import { apiRequest } from '../server/http.mjs';
import { digest } from '../server/books/commands.mjs';
import { dueState } from '../shared/due-intelligence.mjs';
import { todayInKenya } from '../shared/operations.mjs';
import { tenantDestination } from '../server/operations/collections.mjs';
import { noticeDeliveryTime } from '../shared/notices.mjs';

const origin = 'https://houzey.test';
const owner = 'acacia-operator';
const manager = 'acacia-manager';
const clerk = 'acacia-finance';
const checker = 'acacia-reviewer';
const firstTenant = 'tenant-jane';
const secondTenant = 'tenant-ali';
const caretaker = 'field-sam';
const delegated = 'owner-delegate';
const outsider = 'unrelated-account';
const propertyConfig = {
  property: 'Acacia Court', propertyCode: 'ACACIA', mode: 'owner_managed',
  owner: 'Acacia Owner', operator: 'Acacia Property Services', mandate: 'AUTH-2026',
  bankAlias: 'acacia-bank', paybillAlias: 'acacia-paybill', feeBps: 0,
};

test('notice delivery dates require a real delivery timestamp and never reuse draft creation time', () => {
  assert.equal(noticeDeliveryTime({ status: 'draft', at: '2026-12-01T08:00:00.000Z' }), null);
  assert.equal(noticeDeliveryTime({ status: 'delivered', at: '2026-12-01T08:00:00.000Z' }), null);
  assert.equal(noticeDeliveryTime({ status: 'delivered', deliveredAt: '2026-12-02T09:30:00.000Z', at: '2026-12-01T08:00:00.000Z' }),
    '2026-12-02T09:30:00.000Z');
  assert.equal(noticeDeliveryTime({ status: 'delivered', attempts: [{ at: '2026-12-03T10:00:00.000Z', result: 'delivered' }] }),
    '2026-12-03T10:00:00.000Z');
});

async function call(db, path, { subject = owner, body, status = 200, key = crypto.randomUUID() } = {}) {
  const request = new Request(origin + '/api/v1' + path, body === undefined ? {} : {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body),
  });
  const response = await apiRequest(request, db, { id: subject });
  const result = await response.json();
  assert.equal(response.status, status, JSON.stringify(result).slice(0, 550));
  return result;
}

const create = (db, config = propertyConfig) => call(db, '/properties', { body: config, status: 201 });
const opPath = p => '/properties/' + p.id + '/operations';
const view = (db, p, subject = owner) => call(db, opPath(p), { subject });
const leaseBody = (unit, name, reference) => ({ unit, name, reference, contact: 'VERIFIED-CONTACT-' + reference,
  locale: 'en', start: '2026-01-01', end: '', rent: 1_000_000, water: 0, deposit: 500_000, dueDay: 5 });

async function ops(db, property, action, input, options = {}) {
  const subject = options.subject ?? owner;
  const version = options.version ?? (await view(db, property, subject)).version;
  return call(db, opPath(property) + '/' + action, { ...options, subject, body: { version, input } });
}

async function grant(db, property, subject, role, scope, units) {
  await ops(db, property, 'draft-grant', { subject, role, name: subject, scope, units });
  const draft = (await view(db, property)).grants.find(row => row.subject === subject && !row.revoked);
  await ops(db, property, 'grant-activate', { id: draft.id });
  return draft.id;
}

const addUnit = (db, p, code) => ops(db, p, 'unit-save', { code, block: 'A', type: 'Apartment', rent: 1_000_000 });
const addLease = (db, p, unit, name, reference) => ops(db, p, 'lease-create', leaseBody(unit, name, reference));
const openBook = (db, p, period = '2026-06') => call(db, '/properties/' + p.id + '/books', { body: { period, version: p.version }, status: 201 });
const bookAction = (db, book, action, input, { subject, status } = {}) => call(db, '/books/' + book.id + '/commands/' + action, {
  subject, status, body: { version: book.version, input },
});

async function issue(db, p, book, preparer = owner, approver = owner) {
  const roll = await call(db, opPath(p) + '/rent-roll?period=' + book.config.period, { subject: preparer });
  const draft = await bookAction(db, book, 'rent-roll', roll, { subject: preparer });
  return bookAction(db, draft, 'issue-bills', { confirm: true }, { subject: approver });
}

const header = 'account_alias,value_date,transaction_key,reference,event_type,currency,amount_minor,transfer_id\n';
const statement = (db, book, rail, rows, opening, closing) => bookAction(db, book, rail, {
  name: rail + '.csv', csv: header + rows.map(row => row.join(',') + '\n').join(''), source: 'Official test evidence', opening, closing,
});
const closeBook = async (db, book) => {
  book = await bookAction(db, book, 'prepare-close', { confirm: true });
  return bookAction(db, book, 'approve-close', { confirm: true, digest: book.candidate.digest });
};
async function firstClosed(db, p, tenantReference = 'JANE01') {
  const book = await issue(db, p, await openBook(db, p));
  const paybill = await statement(db, book, 'paybill', [], 0, 0);
  const bank = await statement(db, paybill, 'bank', [
    ['acacia-bank', '2026-06-05', 'BNK-JUNE', tenantReference, 'credit', 'KES', 1_200_000, ''],
    ['acacia-bank', '2026-06-06', 'DEP-JUNE', tenantReference, 'deposit_credit', 'KES', 500_000, ''],
  ], 0, 1_700_000);
  return closeBook(db, bank);
}

test('assigned staff submit a durable unit check and reviewers publish it once', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'houzey-census-'));
  const filename = join(folder, 'records.sqlite');
  const desk = 'front-desk';
  let db = openLocalDatabase(filename);
  try {
    const p = await create(db);
    const other = await create(db, { ...propertyConfig, property: 'Jacaranda Court', propertyCode: 'JACARANDA' });
    const existing = (await addUnit(db, p, '101')).target;
    const elsewhere = (await addUnit(db, other, '102')).target;
    const lease = (await addLease(db, p, existing, 'First Tenant', 'TEST101')).target;
    await grant(db, p, desk, 'desk');
    await grant(db, p, manager, 'manager');
    await grant(db, p, firstTenant, 'tenant', lease);
    await grant(db, p, caretaker, 'caretaker', null, [existing]);

    const observed = { code: '102', block: 'A', floor: 'Ground', type: 'Bedsitter', observedOn: '2026-05-15',
      occupancy: 'occupied', condition: 'needs_repair', records: 'follow_up', note: 'Confirm tenancy start date.' };
    await ops(db, p, 'census-save', { ...observed, unitId: elsewhere }, { subject: desk, status: 404 });
    const { target } = await ops(db, p, 'census-save', observed, { subject: desk });
    assert.deepEqual((await view(db, p, manager)).census, []);
    assert.equal((await view(db, p, desk)).census[0].status, 'draft');
    assert.equal((await view(db, p, firstTenant)).census, undefined);
    assert.equal((await view(db, p, caretaker)).census, undefined);
    await ops(db, p, 'census-save', observed, { subject: caretaker, status: 403 });
    await call(db, opPath(other), { subject: desk, status: 404 });

    await ops(db, p, 'census-submit', { id: target }, { subject: desk });
    await ops(db, p, 'census-publish', { id: target }, { subject: desk, status: 403 });
    const handoff = await call(db, '/workspace', { subject: manager });
    assert.ok(handoff.tasks.some(row => row.target === target && row.view === 'census'));
    assert.ok(handoff.alerts.some(row => row.target === target && row.view === 'census'));
    await ops(db, p, 'census-return', { id: target, note: 'Please add the notebook reference.' }, { subject: manager });
    const returned = (await view(db, p, desk)).census[0];
    assert.equal(returned.status, 'returned');
    assert.match(returned.history.at(-1).note, /notebook/);
    assert.ok((await call(db, '/workspace', { subject: desk })).tasks.some(row => row.target === target));
    await ops(db, p, 'census-save', { ...observed, source: 'Notebook page 7', id: target }, { subject: desk });
    await ops(db, p, 'census-submit', { id: target }, { subject: desk });

    const reviewed = await view(db, p, manager);
    const options = { subject: manager, version: reviewed.version, key: 'checked-unit-publish-retry' };
    const [published, retry] = await Promise.all([
      ops(db, p, 'census-publish', { id: target }, options), ops(db, p, 'census-publish', { id: target }, options),
    ]);
    assert.deepEqual(published, retry);
    await ops(db, p, 'census-publish', { id: target }, { status: 409 });
    db.close();
    db = openLocalDatabase(filename);
    const saved = await view(db, p);
    const unit = saved.units.find(row => row.census?.id === target);
    assert.notEqual(unit.id, elsewhere);
    assert.equal(unit.floor, 'Ground');
    assert.equal(unit.rent, null);
    assert.equal(unit.census.records, 'follow_up');
    assert.equal(saved.tenancies.length, 1);
    assert.equal(saved.census[0].status, 'published');
    await ops(db, p, 'unit-save', { code: '102', block: 'a', floor: 'First', rent: null }, { status: 422 });
    const secondBlock = await ops(db, p, 'unit-save', { code: '102', block: 'B', floor: 'First', rent: null });
    assert.notEqual(secondBlock.target, unit.id);

    const roll = await call(db, opPath(p) + '/rent-roll?period=2026-06');
    assert.match(roll.source, /2 units still to check/);
    assert.ok(roll.csv.includes(existing));
    assert.ok(!roll.csv.includes(unit.id));
    const report = await call(db, '/portfolio?period=2026-06&property=' + p.id);
    assert.equal(report.occupancy[0].unconfirmed, 1);

    const nextLease = await addLease(db, p, unit.id, 'Second Tenant', 'TEST102');
    const book = await issue(db, p, await openBook(db, p));
    assert.equal(book.issued.bills.find(row => row.tenancy === nextLease.target).rent, 1_000_000);
    const events = await db.prepare('select action from erp_operations_event where property_id=? and target=?').bind(p.id, target).all();
    assert.equal(events.results.filter(row => row.action === 'census-publish').length, 1);
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('unit checks of an existing unit keep its ID and verified tenancy terms', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const lease = (await addLease(db, p, unit, 'A Tenant', 'TEST101')).target;
    const checked = { unitId: unit, observedOn: '2026-05-15', occupancy: 'vacant', condition: 'ready', records: 'none' };
    const newer = (await ops(db, p, 'census-save', { ...checked, observedOn: '2026-05-16' })).target;
    const earlier = (await ops(db, p, 'census-save', checked)).target;
    await ops(db, p, 'census-submit', { id: newer });
    await ops(db, p, 'census-submit', { id: earlier }, { status: 409 });
    await ops(db, p, 'census-publish', { id: newer });
    await ops(db, p, 'census-submit', { id: earlier });
    await ops(db, p, 'census-publish', { id: earlier });
    const after = await view(db, p);
    assert.equal(after.units.length, 1);
    assert.equal(after.units[0].id, unit);
    assert.equal(after.units[0].census.id, newer);
    assert.equal(after.tenancies[0].id, lease);
    assert.equal(after.tenancies[0].terms[0].rent, 1_000_000);
  } finally { db.close(); }
});

test('unit and tenancy history drives rent drafts with overlap, approval and archival controls', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db, { ...propertyConfig, mode: 'agency_managed', feeBps: 800 });
    const unit = (await addUnit(db, p, '101')).target;
    const lease = (await addLease(db, p, unit, 'Jane Tenant', 'JANE01')).target;
    await ops(db, p, 'lease-create', leaseBody(unit, 'Overlapping tenant', 'OTHER'), { status: 422 });
    await grant(db, p, clerk, 'finance');
    const book = await openBook(db, p);
    let draft = await bookAction(db, book, 'add-reviewer', { subject: checker });
    const roll = await call(db, opPath(p) + '/rent-roll?period=2026-06', { subject: clerk });
    assert.match(roll.csv, /JANE01/);
    draft = await bookAction(db, draft, 'rent-roll', roll, { subject: clerk });
    assert.equal(draft.role, 'maker');
    const bell = (await call(db, '/workspace', { subject: checker })).alerts.find(row => row.task?.bookId === draft.id);
    assert.equal(bell?.read, false);
    await call(db, '/work-queue/seen', { body: { id: bell.id }, subject: outsider, status: 404 });
    await call(db, '/work-queue/seen', { body: { id: bell.id }, subject: checker });
    assert.equal((await call(db, '/workspace', { subject: checker })).alerts.find(row => row.id === bell.id).read, true);
    await bookAction(db, draft, 'issue-bills', { confirm: true }, { subject: clerk, status: 403 });
    draft = await bookAction(db, draft, 'archive-rent-roll', { confirm: true }, { subject: clerk });
    assert.equal(draft.stage, 'setup');
    assert.equal(draft.audit.some(row => row.file === roll.name), true);
    const issued = await issue(db, p, draft, clerk, checker);
    assert.equal(issued.issued.bills[0].tenancy, lease);
    assert.equal((await call(db, '/search?q=JANE01', { subject: clerk })).results.some(row => row.kind === 'bill'), true);
    await ops(db, p, 'lease-renew', { id: lease, start: '2026-07-01', rent: 1_100_000 });
    await ops(db, p, 'lease-move-out', { id: lease, date: '2026-08-17', note: 'Keys accepted' });
    await call(db, opPath(p) + '/rent-roll?period=2026-08', { status: 422 });
    assert.equal((await call(db, '/workspace', { subject: clerk })).tasks.some(row => row.group === 'Move-outs'), true);
    await ops(db, p, 'move-out-review', { id: lease, note: 'Review the funded deposit on the next open book.' }, { subject: clerk });
    assert.equal((await view(db, p)).tenancies[0].terms.length, 2);
    const id = (await view(db, p)).grants.find(row => row.subject === clerk).id;
    await ops(db, p, 'grant-revoke', { id });
    await call(db, '/books/' + book.id, { subject: clerk, status: 404 });
    await call(db, opPath(p), { subject: outsider, status: 404 });
  } finally { db.close(); }
});

test('repairs, field notes, messages and notices persist across signed-in roles and restarts', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'houzey-operations-'));
  const file = join(folder, 'local.sqlite');
  let db = openLocalDatabase(file);
  try {
    const p = await create(db);
    const one = (await addUnit(db, p, '101')).target;
    const two = (await addUnit(db, p, '102')).target;
    const jane = (await addLease(db, p, one, 'Jane Tenant', 'JANE01')).target;
    const ali = (await addLease(db, p, two, 'Ali Tenant', 'ALI02')).target;
    await grant(db, p, manager, 'manager');
    await grant(db, p, firstTenant, 'tenant', jane);
    const aliGrant = await grant(db, p, secondTenant, 'tenant', ali);
    await grant(db, p, caretaker, 'caretaker', null, [one]);
    const repair = await ops(db, p, 'repair-create', { unit: two, title: 'Leaking tap', detail: 'Tap in kitchen', priority: 'urgent' }, { subject: firstTenant });
    assert.equal((await view(db, p, manager)).repairs[0].unit, one);
    assert.deepEqual((await view(db, p, secondTenant)).repairs, []);
    await ops(db, p, 'repair-update', { id: repair.target, status: 'assigned', assignee: caretaker }, { subject: manager });
    await ops(db, p, 'repair-update', { id: repair.target, status: 'done', note: 'Stockroom code: internal', tenantNote: 'Tap fixed' }, { subject: caretaker });
    await ops(db, p, 'field-note', { unit: one, kind: 'Inspection', note: 'Checked water pressure.' }, { subject: caretaker });
    await ops(db, p, 'repair-update', { id: repair.target, status: 'closed' }, { subject: manager });
    const version = (await view(db, p, manager)).version;
    const options = { subject: manager, version, key: 'team-message-retry-0001' };
    const message = { to: caretaker, title: 'Work order follow-up', body: 'Thanks for going on site.' };
    const sent = await ops(db, p, 'thread-create', message, options);
    const replay = await ops(db, p, 'thread-create', message, options);
    assert.deepEqual(sent, replay);
    await ops(db, p, 'thread-create', { ...message, title: 'New title' }, { ...options, status: 409 });
    const incoming = (await view(db, p, caretaker)).threads[0];
    assert.equal(incoming.unread, true);
    assert.deepEqual((await view(db, p, owner)).threads, []);
    await ops(db, p, 'thread-read', { id: sent.target }, { subject: caretaker });
    await ops(db, p, 'thread-reply', { id: sent.target, body: 'Done and inspected.' }, { subject: caretaker });
    await ops(db, p, 'grant-revoke', { id: aliGrant });
    await ops(db, p, 'notice-draft', { tenancy: ali, title: 'Rent reminder', body: 'Review your balance.', locale: 'en' }, { subject: manager });
    const notice = (await view(db, p, manager)).deliveries[0];
    await ops(db, p, 'notice-send', { id: notice.id }, { subject: manager });
    assert.equal((await view(db, p)).deliveries[0].status, 'failed');
    await grant(db, p, secondTenant, 'tenant', ali);
    await ops(db, p, 'notice-send', { id: notice.id }, { subject: manager });
    db.close();
    db = openLocalDatabase(file);
    const tenantView = await view(db, p, firstTenant);
    assert.equal(tenantView.repairs[0].status, 'closed');
    assert.equal(JSON.stringify(tenantView).includes('Stockroom code'), false);
    assert.equal(tenantView.fieldNotes.length, 0);
    assert.equal((await view(db, p, caretaker)).fieldNotes.length, 1);
    assert.equal((await view(db, p, secondTenant)).deliveries[0].status, 'delivered');
    assert.equal((await view(db, p, manager)).threads[0].messages.length, 2);
    const notification = (await call(db, '/workspace', { subject: manager })).alerts.find(row => row.target === sent.target);
    assert.equal(notification.read, false);
    await ops(db, p, 'alert-read', { id: notification.id }, { subject: manager });
    assert.equal((await call(db, '/workspace', { subject: manager })).alerts.find(row => row.id === notification.id).read, true);
    await ops(db, p, 'alert-read', { id: notification.id }, { subject: caretaker, status: 404 });
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('broadcasts snapshot a scoped audience, revalidate access, deliver privately once and report portal reads', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unitOne = (await addUnit(db, p, '201')).target;
    const unitTwo = (await addUnit(db, p, '202')).target;
    const first = (await addLease(db, p, unitOne, 'Broadcast Tenant One', 'BCAST01')).target;
    const second = (await addLease(db, p, unitTwo, 'Broadcast Tenant Two', 'BCAST02')).target;
    const otherProperty = await create(db, { ...propertyConfig, property: 'Other Broadcast Property', propertyCode: 'OTHER' });
    const otherUnit = (await addUnit(db, otherProperty, '999')).target;
    const elsewhere = (await addLease(db, otherProperty, otherUnit, 'Outside Tenant', 'OUTSIDE')).target;
    await grant(db, p, manager, 'manager');
    await grant(db, p, firstTenant, 'tenant', first);
    await grant(db, p, delegated, 'tenant', first);
    await grant(db, p, secondTenant, 'tenant', second);
    await grant(db, otherProperty, outsider, 'tenant', elsewhere);

    const audience = { mode: 'all', due: 'all', block: '', floor: '', unit: '', tenancyIds: [] };
    const draft = await ops(db, p, 'campaign-draft', { template: 'announcement', locale: 'tenant', audience }, { subject: manager });
    await ops(db, p, 'campaign-preview', { id: draft.target }, { subject: manager });
    const preview = await call(db, opPath(p) + '/campaigns/' + draft.target, { subject: manager });
    assert.equal(preview.campaign.intended, 2);
    assert.equal(preview.campaign.eligible, 2);
    assert.deepEqual(preview.recipients.map(row => row.status), ['eligible', 'eligible']);

    await ops(db, p, 'campaign-confirm', { id: draft.target }, { subject: manager });
    const delivered = await call(db, opPath(p) + '/campaigns/' + draft.target, { subject: manager });
    assert.equal(delivered.campaign.status, 'delivered');
    assert.equal(delivered.campaign.delivered, 2);
    assert.equal(delivered.campaign.opened, 0);
    assert.equal(delivered.campaign.notOpened, 2);
    const audit = (await db.prepare(`select actor,action,summary,target from erp_operations_event where property_id=? and action='campaign-confirm' and target=?`)
      .bind(p.id, draft.target).all()).results[0];
    assert.equal(audit.actor, manager);
    assert.match(audit.summary, /2 tenancies/);
    assert.equal((await view(db, p, firstTenant)).deliveries.filter(row => row.campaignId === undefined).length, 1);
    assert.equal((await view(db, p, delegated)).deliveries.length, 1);
    const tenantJson = JSON.stringify(await view(db, p, firstTenant));
    assert.equal(tenantJson.includes('Broadcast Tenant Two'), false);
    const unrelatedAlert = { id: crypto.randomUUID(), subject: firstTenant, title: 'Repair update', view: 'repairs', target: crypto.randomUUID(), at: new Date().toISOString(), read: false };
    const stored = await db.prepare('select data_json from erp_operations where property_id=?').bind(p.id).first();
    const storedData = JSON.parse(stored.data_json);
    storedData.alerts.push(unrelatedAlert);
    await db.prepare('update erp_operations set data_json=? where property_id=?').bind(JSON.stringify(storedData), p.id).run();
    const unrelatedBefore = (await view(db, p, firstTenant)).alerts.filter(row => row.id === unrelatedAlert.id);
    assert.equal(unrelatedBefore[0].read, false);
    const secondTenantNotice = (await view(db, p, secondTenant)).deliveries[0];
    await ops(db, p, 'notice-read', { id: secondTenantNotice.id }, { subject: firstTenant, status: 404 });
    await ops(db, p, 'notices-read-all', {}, { subject: manager, status: 403 });
    await ops(db, p, 'notices-read-all', {}, { subject: firstTenant });
    const firstNoticeAfterMarkAll = (await view(db, p, firstTenant)).deliveries[0];
    assert.equal(firstNoticeAfterMarkAll.read, true);
    assert.ok(firstNoticeAfterMarkAll.readAt);
    assert.equal(firstNoticeAfterMarkAll.openedAt, null);
    assert.deepEqual((await view(db, p, firstTenant)).alerts.find(row => row.id === unrelatedAlert.id).read, false);
    assert.equal((await call(db, opPath(p) + '/campaigns/' + draft.target, { subject: manager })).campaign.opened, 0);
    const sharedAlert = (await view(db, p, delegated)).alerts.find(row => row.title === 'Property announcement');
    await ops(db, p, 'alert-read', { id: sharedAlert.id }, { subject: delegated });
    const read = await call(db, opPath(p) + '/campaigns/' + draft.target, { subject: manager });
    assert.equal(read.campaign.opened, 1);
    assert.equal(read.campaign.notOpened, 1);
    assert.equal(read.recipients.find(row => row.tenancy === first).opened, true);
    assert.equal(read.recipients.find(row => row.tenancy === second).opened, false);
    assert.equal(read.recipients.find(row => row.tenancy === first).read, undefined);
    const repeatDraft = await ops(db, p, 'campaign-draft', { template: 'announcement', locale: 'tenant', audience }, { subject: manager });
    assert.equal((await view(db, p, firstTenant)).deliveries.length, 1);
    await ops(db, p, 'campaign-preview', { id: repeatDraft.target }, { subject: manager });
    await ops(db, p, 'campaign-confirm', { id: repeatDraft.target }, { subject: manager });
    const repeated = (await view(db, p, firstTenant)).deliveries.filter(row => row.title === 'Property announcement');
    assert.equal(repeated.length, 2);
    assert.equal(new Set(repeated.map(row => row.id)).size, 2);
    assert.ok(repeated.every(row => row.deliveredAt));
    await ops(db, p, 'campaign-confirm', { id: draft.target }, { subject: manager, status: 409 });
    await call(db, opPath(otherProperty) + '/campaigns/' + draft.target, { subject: outsider, status: 404 });
    await call(db, opPath(p) + '/campaigns', { subject: firstTenant, status: 404 });

    const financialDraft = await ops(db, p, 'campaign-draft', { template: 'overdue_balance', locale: 'tenant', audience }, { subject: manager });
    await ops(db, p, 'campaign-preview', { id: financialDraft.target }, { subject: manager });
    const financialPreview = await call(db, opPath(p) + '/campaigns/' + financialDraft.target, { subject: manager });
    assert.equal(financialPreview.campaign.eligible, 0);
    assert.equal(financialPreview.campaign.excluded, 2);
    assert.match(financialPreview.recipients[0].reason, /balance/);
    await ops(db, p, 'campaign-confirm', { id: financialDraft.target }, { subject: manager, status: 409 });

    await ops(db, p, 'campaign-draft', { template: 'custom', locale: 'en', title: 'Hello {{tenant_phone}}', body: 'Hello', audience },
      { subject: manager, status: 422 });
    await ops(db, p, 'campaign-draft', { template: 'announcement', locale: 'en', audience: { ...audience, mode: 'selected', tenancyIds: [elsewhere] } },
      { subject: manager, status: 404 });

    const raceDraft = await ops(db, p, 'campaign-draft', { template: 'announcement', locale: 'en', audience }, { subject: manager });
    await ops(db, p, 'campaign-preview', { id: raceDraft.target }, { subject: manager });
    const raceVersion = (await view(db, p, manager)).version;
    const racePath = opPath(p) + '/campaign-confirm';
    const race = await Promise.allSettled(['campaign-race-attempt-01', 'campaign-race-attempt-02'].map(key => call(db, racePath, {
      subject: manager, key, body: { version: raceVersion, input: { id: raceDraft.target } },
    })));
    assert.equal(race.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(race.filter(result => result.status === 'rejected').length, 1);
    assert.equal((await call(db, opPath(p) + '/campaigns/' + raceDraft.target, { subject: manager })).campaign.delivered, 2);

    const staleDraft = await ops(db, p, 'campaign-draft', { template: 'announcement', locale: 'en', audience }, { subject: manager });
    await ops(db, p, 'campaign-preview', { id: staleDraft.target }, { subject: manager });
    const grants = (await view(db, p)).grants;
    for (const recipient of [firstTenant, delegated, secondTenant]) {
      const grantRow = grants.find(row => row.subject === recipient && row.role === 'tenant' && !row.revoked);
      if (grantRow) await ops(db, p, 'grant-revoke', { id: grantRow.id });
    }
    const refreshed = await ops(db, p, 'campaign-confirm', { id: staleDraft.target }, { subject: manager });
    assert.match(refreshed.summary, /changed/);
    const refreshedDetail = await call(db, opPath(p) + '/campaigns/' + staleDraft.target, { subject: manager });
    assert.equal(refreshedDetail.campaign.eligible, 0);
    assert.equal(refreshedDetail.campaign.delivered, 0);
  } finally { db.close(); }
});

test('portals and document reports project approved records with isolated tenancy and property scope', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const jane = (await addLease(db, p, unit, 'Jane Tenant', 'JANE01')).target;
    const unitTwo = (await addUnit(db, p, '102')).target;
    const ali = (await addLease(db, p, unitTwo, 'Ali Tenant', 'ALI02')).target;
    await grant(db, p, firstTenant, 'tenant', jane);
    await grant(db, p, secondTenant, 'tenant', ali);
    await grant(db, p, delegated, 'delegate');
    await grant(db, p, 'front-desk', 'desk');
    const closed = await firstClosed(db, p);
    const receipt = closed.proof.receipts.find(row => row.key === 'BNK-JUNE');
    const enquiry = (await ops(db, p, 'payment-enquiry', { reference: 'BNK-JUNE', amount: 1_200_000, date: '2026-06-05' }, { subject: firstTenant })).target;
    const wrong = (await ops(db, p, 'payment-enquiry', { reference: 'BNK-JUNE', amount: 1_200_000, date: '2026-06-05' }, { subject: secondTenant })).target;
    await ops(db, p, 'payment-decision', { id: wrong, decision: 'verified', book: closed.id, receipt: receipt.id, reply: 'Wrong match' }, { status: 422 });
    await ops(db, p, 'payment-decision', { id: enquiry, decision: 'verified', book: closed.id, receipt: receipt.id, reply: 'Found your receipt.' });
    const aliBill = closed.proof.bills.find(row => row.tenancy === ali).id;
    await ops(db, p, 'dispute-open', { bill: aliBill, amount: 250_000, note: 'Check the utility line.' }, { subject: secondTenant });
    await grant(db, p, clerk, 'finance');
    const expiryUnit = (await addUnit(db, p, '103')).target;
    const today = todayInKenya();
    const expiry = new Date(Date.parse(today + 'T00:00:00Z') + 30 * 86_400_000).toISOString().slice(0, 10);
    await ops(db, p, 'lease-create', { ...leaseBody(expiryUnit, 'Expiry Fixture Tenant', 'EXPIRY103'), start: '2020-01-01', end: expiry });
    const tenant = await view(db, p, firstTenant);
    assert.equal(tenant.finance.bills.length, 1);
    assert.equal(tenant.finance.bills[0].verifiedApplied, 1_000_000);
    assert.equal(tenant.finance.bills[0].balance, 0);
    assert.equal(tenant.finance.receipts.length, 2);
    assert.equal(tenant.finance.statements[0].openingBalance, 0);
    assert.equal(tenant.finance.statements[0].billed, 1_000_000);
    assert.equal(tenant.finance.statements[0].verifiedApplied, 1_000_000);
    assert.equal(tenant.finance.statements[0].received, 1_700_000);
    assert.equal(tenant.finance.statements[0].due, 0);
    assert.equal(tenant.enquiries[0].receipt.id, receipt.id);
    assert.deepEqual(tenant.enquiries[0].history.map(row => row.status), ['new', 'verified']);
    assert.equal(tenant.enquiries[0].history.some(row => 'by' in row), false);
    assert.equal(tenant.tenancies.some(row => row.id === ali), false);
    assert.deepEqual((await view(db, p, secondTenant)).finance.receipts, []);
    const delegate = await view(db, p, delegated);
    assert.equal(delegate.finance.statements[0].statementId, closed.close.statementId);
    assert.deepEqual(delegate.tenancies, []);
    await call(db, '/books/' + closed.id, { subject: delegated, status: 404 });
    await call(db, '/books/' + closed.id + '/evidence/' + closed.rentFile.id, { subject: firstTenant, status: 404 });
    const report = await call(db, '/portfolio?period=2026-06');
    assert.equal(report.totals.billed, 2_000_000);
    assert.equal(report.totals.due, 1_000_000);
    assert.deepEqual(report.rentCollection, { issued: 2_000_000, applied: 1_000_000, proofBooks: 1, bookCount: 1, available: true });
    assert.equal(report.documents.some(row => row.id === receipt.id), true);
    assert.equal(report.occupancy[0].occupied, 2);
    const june = report.trend.find(row => row.period === '2026-06');
    const may = report.trend.find(row => row.period === '2026-05');
    assert.equal(report.trend.length, 12);
    assert.equal(june.available, true);
    assert.equal(june.collected, report.totals.collected);
    assert.equal(may.available, false);
    assert.equal(may.bookCount, 0);
    assert.equal(Object.hasOwn(may, 'collected'), false);
    assert.equal(report.unitHeatmap.length, 3);
    assert.equal(report.unitHeatmap.some(row => row.code === '101' && row.occupancy === 'occupied'), true);
    assert.equal(report.unitHeatmap.some(row => 'tenant' in row || 'name' in row), false);
    assert.equal(report.unitHeatmap.find(row => row.code === '101').paymentStatus, 'paid');
    assert.equal(report.unitHeatmap.find(row => row.code === '102').paymentStatus, 'review');
    assert.equal(report.unitHeatmap.find(row => row.code === '101').dueStatus, 'none');
    assert.equal(report.unitHeatmap.find(row => row.code === '103').paymentStatus, 'not_issued');
    assert.equal(report.unitHeatmap.find(row => row.code === '103').leaseExpiryDays, 30);
    const aliDueBill = closed.proof.bills.find(row => row.tenancy === ali);
    assert.equal(report.unitHeatmap.find(row => row.code === '102').dueStatus,
      dueState({ due: aliDueBill.due, issued: aliDueBill.issueDate, asOf: report.asOf, balance: aliDueBill.balance }).id);
    assert.deepEqual(report.propertyBreakdown, [{ property: 'Acacia Court', propertyId: p.id,
      rentIssued: 2_000_000, rentApplied: 1_000_000, rentDue: 1_000_000,
      utilityIssued: 0, utilityApplied: 0, utilityDue: 0, maintenancePaid: 0 }]);
    assert.deepEqual(report.leaseExpiries.map(row => ({ unit: row.unit, end: row.end, days: row.days })),
      [{ unit: 'A / 103', end: expiry, days: 30 }]);
    assert.equal('name' in report.leaseExpiries[0], false);
    const desk = await call(db, '/portfolio?period=2026-06', { subject: 'front-desk' });
    assert.ok(desk.documents.some(row => row.kind === 'Receipt' && row.print));
    assert.equal(desk.totals.protected, 0);
    assert.equal(desk.unitHeatmap.some(row => 'paymentStatus' in row), false);
    assert.equal(desk.unitHeatmap.some(row => 'dueStatus' in row), false);
    assert.deepEqual(desk.leaseExpiries, []);
    assert.deepEqual(desk.statements, []);
    const finance = await call(db, '/portfolio?period=2026-06', { subject: clerk });
    assert.equal(finance.unitHeatmap.find(row => row.code === '101').paymentStatus, 'paid');
    assert.equal(Object.hasOwn(finance.unitHeatmap.find(row => row.code === '103'), 'leaseExpiryDays'), false);
    const tenantReport = await call(db, '/portfolio?period=2026-06', { subject: firstTenant });
    assert.deepEqual(tenantReport.unitHeatmap, []);
    await call(db, '/books/' + closed.id, { subject: 'front-desk', status: 404 });
    const hidden = await call(db, '/portfolio?period=2026-06', { subject: outsider });
    assert.deepEqual(hidden.documents, []);
  } finally { db.close(); }
});

test('expense approval separates agency makers and finance checkers', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db, { ...propertyConfig, mode: 'agency_managed', feeBps: 800 });
    await grant(db, p, clerk, 'finance');
    const id = (await ops(db, p, 'expense-create', { title: 'Replace tap', reference: 'INVOICE-123', amount: 150_000 }, { subject: clerk })).target;
    await ops(db, p, 'expense-decision', { id, decision: 'approved', note: 'Supplier verified' }, { subject: clerk, status: 403 });
    await ops(db, p, 'expense-decision', { id, decision: 'returned', note: 'Check amount' });
    await ops(db, p, 'expense-resubmit', { id, amount: 140_000, title: 'Replace tap and washers' }, { subject: clerk });
    await ops(db, p, 'expense-decision', { id, decision: 'approved', note: 'Supplier verified' });
    assert.equal((await view(db, p, clerk)).expenses[0].status, 'approved');
  } finally { db.close(); }
});

test('transcriptions, deposit refunds, reversals and credit applications reconcile with held cash', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const tenancy = (await addLease(db, p, unit, 'Jane Tenant', 'JANE01')).target;
    const june = await firstClosed(db, p);
    const digest = june.close.digest;
    let july = await bookAction(db, june, 'start-next-month', { confirm: true });
    july = await issue(db, p, july);
    july = await statement(db, july, 'paybill', [], 0, 0);
    july = await statement(db, july, 'bank', [
      ['acacia-bank', '2026-07-04', 'REFUND-JULY', 'JANE01', 'deposit_refund_debit', 'KES', -100_000, ''],
      ['acacia-bank', '2026-07-09', 'COLL-JULY', 'JANE01', 'credit', 'KES', 500_000, ''],
    ], 1_700_000, 2_100_000);
    const refundEvidence = july.proof.refunds[0].evidence.id;
    july = await bookAction(db, july, 'record-statement-row', {
      confirm: true, rail: 'bank', type: 'reversal_debit', key: 'REV-JULY', date: '2026-07-10', reference: 'Reversed by bank',
      amount: -500_000, original: 'COLL-JULY', opening: 1_700_000, closing: 1_600_000, source: 'Bank July page 1',
    });
    assert.equal(july.proof.refunds[0].evidence.id, refundEvidence);
    assert.equal(july.proof.receipts.find(row => row.key === 'COLL-JULY').reversed.key, 'REV-JULY');
    await bookAction(db, july, 'apply-held-credit', { tenancy, amount: 210_000, reason: 'Verified tenant instruction' }, { status: 422 });
    july = await bookAction(db, july, 'apply-held-credit', { tenancy, amount: 100_000, reason: 'Verified tenant instruction' });
    const closed = await closeBook(db, july);
    assert.equal(closed.proof.totals.available, 1_100_000);
    assert.equal(closed.proof.totals.credit, 100_000);
    assert.equal(closed.proof.totals.deposit, 400_000);
    assert.equal(closed.proof.totals.bank, 1_600_000);
    assert.equal((await call(db, '/books/' + june.id)).close.digest, digest);
  } finally { db.close(); }
});

test('a linked month can reverse an earlier receipt and reopen its bill without rewriting the approved close', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    await addLease(db, p, unit, 'Jane Tenant', 'JANE01');
    const june = await firstClosed(db, p);
    let july = await bookAction(db, june, 'start-next-month', { confirm: true });
    july = await issue(db, p, july);
    july = await statement(db, july, 'paybill', [], 0, 0);
    july = await statement(db, july, 'bank', [
      ['acacia-bank', '2026-07-04', 'REVERSE-PREVIOUS', 'Bank reversal', 'reversal_debit', 'KES', -1_200_000, 'BNK-JUNE'],
    ], 1_700_000, 500_000);
    assert.deepEqual(july.proof.blockers, []);
    assert.equal(july.proof.totals.available, 0);
    assert.equal(july.proof.totals.due, 2_000_000);
    assert.equal(july.proof.outstandingBills.some(row => row.id === june.issued.bills[0].id), true);
    july = await closeBook(db, july);
    const next = await bookAction(db, july, 'start-next-month', { confirm: true });
    assert.equal(next.opening.reversible.some(row => row.key === 'BNK-JUNE'), false);
    assert.equal((await call(db, '/books/' + june.id)).close.digest, june.close.digest);
  } finally { db.close(); }
});

test('register import previews every valid row and retains source evidence exactly once', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const other = await create(db, { ...propertyConfig, property: 'Other court', propertyCode: 'OTHER' });
    await grant(db, p, manager, 'manager');
    await grant(db, p, clerk, 'finance');
    const headers = 'source_unit_id,source_lease_id,property_code,block_code,unit_code,unit_status,lease_start,lease_end_exclusive,tenant_contact_alias,verified_contact_record_ref,preferred_locale,currency,rent_minor,utility_minor,deposit_required_minor,due_day,old_collection_reference,owner_mandate_ref';
    const occupied = 'u1,l1,ACACIA,A,101,occupied,2026-01-01,,First Tenant,FILE-1,en,KES,1500000,0,0,5,AC-101,AUTH-2026';
    const vacant = 'u2,,ACACIA,A,102,vacant,,,,,,KES,1000000,0,0,,,';
    const file = { period: '2026-06', name: 'opening-register.csv', csv: [headers, occupied, vacant].join('\n') };
    const preview = csv => call(db, opPath(p) + '/register-preview', { subject: manager, body: { ...file, csv } });
    const mixed = await preview([headers, occupied, occupied, vacant.replace('KES', 'USD'), vacant].join('\n'));
    assert.deepEqual(mixed.issues.map(row => row.line), [3, 4]);
    assert.equal((await view(db, p)).units.length, 0);
    await call(db, opPath(p) + '/register-preview', { subject: clerk, body: file, status: 403 });

    let plan = await preview(file.csv);
    assert.deepEqual([plan.unitsAdded, plan.leasesAdded], [2, 1]);
    await ops(db, p, 'import-register', { ...file, previewHash: mixed.hash }, { subject: manager, status: 409 });
    await addUnit(db, p, '105');
    await ops(db, p, 'import-register', { ...file, previewHash: plan.hash }, { subject: manager, version: plan.version, status: 409 });
    plan = await preview(file.csv);
    const key = crypto.randomUUID();
    const commit = () => ops(db, p, 'import-register', { ...file, previewHash: plan.hash }, { subject: manager, version: plan.version, key });
    const [first, retry] = await Promise.all([commit(), commit()]);
    assert.deepEqual(first, retry);
    const repeated = await preview(file.csv);
    assert.equal(repeated.prior.id, first.target);
    assert.deepEqual([repeated.unitsAdded, repeated.leasesAdded], [0, 0]);
    await ops(db, p, 'import-register', { ...file, previewHash: repeated.hash }, { subject: manager });
    const model = await view(db, p, manager);
    assert.equal(model.units.length, 3);
    assert.equal(model.tenancies.length, 1);
    assert.equal(model.registerImports.length, 1);
    const sourcePath = property => '/api/v1/properties/' + property.id + '/register-imports/' + first.target;
    const download = (property, subject) => apiRequest(new Request(origin + sourcePath(property)), db, { id: subject });
    assert.equal(await (await download(p, manager)).text(), file.csv);
    assert.equal((await download(p, clerk)).status, 403);
    assert.equal((await download(other, owner)).status, 404);
  } finally { db.close(); }
});

test('recurring checklists enforce unit scope, survive restart and open one repair across review retries', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'houzey-checklist-'));
  const filename = join(folder, 'operations.sqlite');
  let db = openLocalDatabase(filename);
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const otherUnit = (await addUnit(db, p, '102')).target;
    const tenant = (await addLease(db, p, unit, 'Jane Tenant', 'JANE01')).target;
    await grant(db, p, manager, 'manager');
    await grant(db, p, firstTenant, 'tenant', tenant);
    await grant(db, p, caretaker, 'caretaker', null, [unit]);
    const unassigned = 'different-caretaker';
    await grant(db, p, unassigned, 'caretaker', null, [otherUnit]);
    const today = (await view(db, p)).checklists.today;
    const templateInput = { title: 'Morning water check', unit, assignee: caretaker, start: today, cadence: 'weekly',
      items: [{ label: 'Tank connection', critical: true }, { label: 'Supply reading', critical: false }] };
    await ops(db, p, 'checklist-create', { ...templateInput, assignee: unassigned }, { subject: manager, status: 422 });
    await ops(db, p, 'checklist-create', templateInput, { subject: caretaker, status: 403 });
    const { target: template } = await ops(db, p, 'checklist-create', templateInput, { subject: manager });
    const field = await view(db, p, caretaker);
    assert.equal(field.checklists.runs.length, 2);
    const due = field.checklists.runs.find(row => row.due === today);
    assert.ok((await call(db, '/workspace', { subject: caretaker })).tasks.some(row => row.target === due.id));
    assert.deepEqual((await view(db, p, unassigned)).checklists.runs, []);
    assert.equal((await view(db, p, firstTenant)).checklists, undefined);
    const submission = { template, due: today, responses: [
      { id: '1', result: 'fail', note: 'Connection leaking into the shared yard.', evidence: 'Inspect log 207' },
      { id: '2', result: 'pass' },
    ] };
    await ops(db, p, 'checklist-save', { ...submission, responses: [] }, { subject: caretaker });
    await ops(db, p, 'checklist-submit', { ...submission, due: field.checklists.runs[0].due }, { subject: caretaker, status: 422 });
    await ops(db, p, 'checklist-submit', submission, { subject: unassigned, status: 404 });
    const { version } = await view(db, p, caretaker);
    const key = crypto.randomUUID();
    const submit = () => ops(db, p, 'checklist-submit', submission, { subject: caretaker, version, key });
    const [done, replay] = await Promise.all([submit(), submit()]);
    assert.deepEqual(done, replay);
    let workspace = await call(db, '/workspace', { subject: manager });
    assert.ok(workspace.tasks.some(row => row.target === due.id && row.view === 'checklists'));
    assert.equal(workspace.alerts.filter(row => row.title.startsWith('Urgent checklist issue')).length, 1);
    assert.equal((await view(db, p, firstTenant)).repairs.length, 0);
    await ops(db, p, 'checklist-review', { template, due: today, decision: 'approved' }, { subject: caretaker, status: 403 });
    await ops(db, p, 'checklist-review', { template, due: today, decision: 'returned', note: 'Confirm that the area is marked off.' }, { subject: manager });
    await ops(db, p, 'checklist-submit', submission, { subject: caretaker });
    await ops(db, p, 'checklist-review', { template, due: today, decision: 'approved' }, { subject: manager });
    db.close();
    db = openLocalDatabase(filename);
    const saved = await view(db, p, caretaker);
    assert.equal(saved.checklists.runs.find(row => row.id === due.id).status, 'approved');
    assert.equal(saved.repairs.length, 1);
    assert.equal(saved.repairs[0].priority, 'urgent');
    assert.equal((await db.prepare('select count(*) as count from erp_checklist_run').first()).count, 1);
    await ops(db, p, 'checklist-stop', { template }, { subject: manager });
    assert.deepEqual((await view(db, p, caretaker)).checklists.runs.map(row => row.status), ['approved']);
    workspace = await call(db, '/workspace', { subject: caretaker });
    assert.ok(workspace.alerts.some(row => row.target === due.id && row.title === 'Checklist approved'));
    const grantId = (await view(db, p)).grants.find(row => row.subject === caretaker).id;
    await ops(db, p, 'grant-assign-units', { id: grantId, units: [] });
    assert.deepEqual((await view(db, p, caretaker)).checklists.runs, []);
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('caretaker spending and actual invoice follow separate reviews and match approved bank evidence', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const otherUnit = (await addUnit(db, p, '102')).target;
    await addLease(db, p, unit, 'Jane Tenant', 'JANE01');
    await grant(db, p, caretaker, 'caretaker', null, [unit]);
    await grant(db, p, clerk, 'finance');
    const details = { unit, title: 'Repair a tap', supplier: 'Plumbing supplier', quote: 'QUOTE1', amount: 90_000, detail: 'Tap leaks.' };
    await ops(db, p, 'spend-request', { ...details, unit: otherUnit }, { subject: caretaker, status: 403 });
    const { target: id } = await ops(db, p, 'spend-request', details, { subject: caretaker });
    await ops(db, p, 'spend-review', { id, decision: 'approved', note: 'Approved' }, { subject: caretaker, status: 403 });
    await ops(db, p, 'spend-review', { id, decision: 'returned', note: 'Update the supplier quote.' }, { subject: clerk });
    await ops(db, p, 'spend-resubmit', { ...details, id, quote: 'QUOTE2', amount: 100_000 }, { subject: caretaker });
    await ops(db, p, 'spend-review', { id, decision: 'approved', note: 'Updated quote reviewed.' }, { subject: clerk });
    const invoice = { id, date: '2026-06-05', reference: 'PLUMB-4', amount: 100_001, evidence: 'Supplier PDF held in file D8' };
    await ops(db, p, 'spend-incur', invoice, { subject: caretaker, status: 422 });
    await ops(db, p, 'spend-incur', { ...invoice, amount: 95_000 }, { subject: caretaker });
    assert.equal((await view(db, p)).expenses.length, 0);
    assert.ok((await call(db, '/workspace', { subject: clerk })).tasks.some(row => row.target === id && row.detail === 'Verify invoice'));
    await ops(db, p, 'spend-verify', { id, decision: 'verified', note: 'Verified' }, { subject: caretaker, status: 403 });
    await ops(db, p, 'spend-verify', { id, decision: 'verified', note: 'Invoice file checked.' }, { subject: clerk });
    await ops(db, p, 'spend-verify', { id, decision: 'verified', note: 'Retry under a new key' }, { subject: clerk, status: 409 });
    let model = await view(db, p, caretaker);
    assert.equal(model.expenseRequests[0].status, 'recorded');
    assert.deepEqual(model.expenses, []);
    let book = await issue(db, p, await openBook(db, p));
    book = await statement(db, book, 'paybill', [], 0, 0);
    book = await statement(db, book, 'bank', [
      ['acacia-bank', '2026-06-05', 'BNK-PAY', 'JANE01', 'credit', 'KES', 1_000_000, ''],
      ['acacia-bank', '2026-06-06', 'PLUMB-PAY', 'PLUMB-4', 'repair_debit', 'KES', -95_000, ''],
    ], 0, 905_000);
    await closeBook(db, book);
    model = await view(db, p, clerk);
    assert.equal(model.expenses.filter(row => row.requestId === id).length, 1);
    assert.ok(model.postedExpenses.some(row => row.reference === 'PLUMB-4' && row.amount === 95_000));
  } finally { db.close(); }
});

test('two PayBill channels can share a receiving account and tenant claims remain scoped and unposted', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const first = (await addUnit(db, p, '101')).target;
    const second = (await addUnit(db, p, '102')).target;
    const jane = (await ops(db, p, 'lease-create', { ...leaseBody(first, 'Jane Tenant', 'JANE01'), rent: 1_500_000 })).target;
    const ali = (await addLease(db, p, second, 'Ali Tenant', 'ALI01')).target;
    await grant(db, p, firstTenant, 'tenant', jane);
    await grant(db, p, secondTenant, 'tenant', ali);
    await grant(db, p, clerk, 'finance');
    const base = { change: 'publish', label: 'Acacia primary', paybill: '100001', referenceMode: 'lease', primary: true,
      reason: 'Use the confirmed instructions.', account: 'new', accountLabel: 'Rent collections', accountHint: 'Ends 4210', holder: 'Acacia Owner' };
    const approve = id => ops(db, p, 'collection-review', { id, decision: 'approved', note: 'Checked the official instructions.' }, { subject: clerk });
    const a = (await ops(db, p, 'collection-propose', base)).target;
    await ops(db, p, 'collection-review', { id: a, decision: 'approved', note: 'Unauthorized self-review' }, { status: 403 });
    assert.equal((await view(db, p, firstTenant)).collection.destination, null);
    await approve(a);
    const firstConfiguration = (await view(db, p)).collection;
    const b = (await ops(db, p, 'collection-propose', { ...base, label: 'Acacia alternative', paybill: '100002',
      primary: false, referenceMode: 'fixed', fixedReference: 'AA-FIXED', tenancies: [ali], account: firstConfiguration.accounts[0].id })).target;
    await approve(b);
    const aTenant = await view(db, p, firstTenant);
    const bTenant = await view(db, p, secondTenant);
    assert.equal(aTenant.collection.accounts, undefined);
    assert.equal(aTenant.collection.destination.fields, 'JANE01');
    assert.equal(bTenant.collection.destination.fields, 'AA-FIXED');
    assert.equal(JSON.stringify(aTenant.collection).includes('AA-FIXED'), false);
    const configured = (await view(db, p)).collection;
    assert.equal(configured.accounts.length, 1);
    assert.equal(configured.channels[0].accountId, configured.channels[1].accountId);

    const claim = (await ops(db, p, 'payment-enquiry', { channel: configured.channels[1].id,
      amount: 1_000_000, reference: 'PB-ALTERNATE', date: '2026-06-05' }, { subject: firstTenant })).target;
    const after = await view(db, p, firstTenant);
    assert.equal(after.finance.position, null);
    assert.equal(after.enquiries[0].reported.paybill, '100002');
    assert.equal((await view(db, p, secondTenant)).enquiries.length, 0);
    await ops(db, p, 'payment-decision', { id: claim, decision: 'verified', book: 'unknown', receipt: 'unknown', reply: 'Claim only.' },
      { subject: clerk, status: 422 });
    let book = await issue(db, p, await openBook(db, p));
    book = await statement(db, book, 'paybill', [
      ['acacia-paybill', '2026-06-05', 'PB-ALTERNATE', 'JANE01', 'credit', 'KES', 1_000_000, ''],
      ['acacia-paybill', '2026-06-06', 'PB-OUT', 'SETTLEMENT', 'settlement_debit', 'KES', -1_000_000, 'PB-TRANSFER'],
    ], 0, 0);
    book = await statement(db, book, 'bank', [
      ['acacia-bank', '2026-06-06', 'BNK-IN', 'SETTLEMENT', 'settlement_credit', 'KES', 1_000_000, 'PB-TRANSFER'],
    ], 0, 1_000_000);
    await closeBook(db, book);
    const receipt = (await view(db, p, clerk)).receipts[0];
    await ops(db, p, 'payment-decision', { id: claim, decision: 'verified', book: receipt.bookId, receipt: receipt.id, reply: 'Confirmed.',
      verifiedChannel: configured.channels[1].id, channelEvidence: 'Bank record 5' }, { subject: clerk });
    const verified = await view(db, p, firstTenant);
    assert.equal(verified.finance.position.due, 500_000);
    assert.equal(verified.enquiries[0].status, 'verified');
    assert.equal(verified.enquiries[0].channelVerified.paybill, '100002');
    assert.equal(verified.enquiries[0].channelVerified.source, undefined);
    const tomorrow = new Date(Date.parse(todayInKenya() + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
    const retirement = (await ops(db, p, 'collection-propose', { id: configured.channels[1].id,
      change: 'retire', effectiveFrom: tomorrow, reason: 'Legacy instructions replaced.' })).target;
    await approve(retirement);
    assert.equal((await view(db, p, secondTenant)).collection.destination.paybill, '100002', 'Scheduled retirement keeps current instructions until its effective date.');
    const ownerView = await view(db, p);
    const secondLease = ownerView.tenancies.find(row => row.id === configured.channels[1].tenancies[0]);
    const secondUnit = ownerView.units.find(row => row.id === secondLease.unit);
    assert.equal(tenantDestination(ownerView.collection, secondLease, secondUnit, p.config.property, tomorrow), null,
      'An assigned retired channel must not silently fall back to another PayBill.');
    assert.equal((await view(db, p, firstTenant)).enquiries[0].reported.paybill, '100002');
  } finally { db.close(); }
});

test('structured collection references generate at onboarding and migrate only after independent review', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const legacyUnit = (await ops(db, p, 'unit-save', { code: 'UNIT-0012', block: 'A', houseNumber: '0012', rent: 1_000_000 })).target;
    const newUnit = (await ops(db, p, 'unit-save', { code: 'UNIT-0013', block: 'A', houseNumber: '0013', rent: 1_000_000 })).target;
    const missingHouseUnit = (await ops(db, p, 'unit-save', { code: 'UNIT-EMPTY', block: 'A', rent: 1_000_000 })).target;
    const duplicateUnit = (await ops(db, p, 'unit-save', { code: 'UNIT-DUP', block: 'A', houseNumber: '0012', rent: 1_000_000 })).target;
    const legacy = (await addLease(db, p, legacyUnit, 'Legacy Tenant', 'LEGACY-0012')).target;
    await addLease(db, p, duplicateUnit, 'Duplicate Candidate Tenant', 'LEGACY-DUP');
    await grant(db, p, firstTenant, 'tenant', legacy);
    await grant(db, p, clerk, 'finance');
    await ops(db, p, 'lease-create', { ...leaseBody(legacyUnit, 'Invalid Reference Tenant', 'INVALID:REF') }, { status: 422 });

    const channelProposal = (await ops(db, p, 'collection-propose', { change: 'publish', label: 'Synthetic structured channel',
      paybill: '7123000', referenceMode: 'structured', account: 'new', accountLabel: 'Synthetic receiving account',
      accountHint: 'SYNTH-0001', holder: 'Synthetic Owner', accountPrefix: '5551234',
      template: '{account_prefix}#{building_code}{house_number}', buildingCodeSource: 'unit.block',
      houseNumberSource: 'unit.houseNumber', buildingCodes: [{ block: 'A', code: 'NORTH' }], effectiveFrom: todayInKenya(),
      primary: false, tenancies: [], reason: 'Synthetic configuration for a reference workflow test.' })).target;
    assert.equal((await view(db, p, firstTenant)).collection.destination, null);
    await ops(db, p, 'collection-review', { id: channelProposal, decision: 'approved', note: 'Synthetic test destination reviewed.' }, { subject: clerk });
    const channel = (await view(db, p)).collection.channels[0];
    await ops(db, p, 'lease-create', { ...leaseBody(missingHouseUnit, 'Missing House Tenant', 'MISSING-01'), channel: channel.id }, { status: 422 });

    const previewPath = opPath(p) + '/collection-migration-preview';
    const migrationPreview = await call(db, previewPath, { body: { channel: channel.id, block: 'A', buildingCode: 'NORTH',
      effectiveFrom: todayInKenya(), tenancies: [legacy] } });
    const legacyRow = migrationPreview.rows.find(row => row.tenancy === legacy);
    assert.equal(legacyRow.proposedReference, '5551234#NORTH0012');
    assert.equal(legacyRow.included, true);
    assert.equal(migrationPreview.rows.find(row => row.unit === newUnit).status, 'vacant');
    assert.equal(migrationPreview.rows.find(row => row.unit === missingHouseUnit).status, 'missing-house-number');
    assert.equal(migrationPreview.rows.find(row => row.unit === duplicateUnit).status, 'conflict');
    assert.equal((await view(db, p, firstTenant)).collection.destination, null);

    await ops(db, p, 'unit-save', { id: duplicateUnit, code: 'UNIT-DUP', block: 'A', houseNumber: '0014', rent: 1_000_000 });
    await ops(db, p, 'collection-migration-propose', { channel: channel.id, block: 'A', buildingCode: 'NORTH',
      effectiveFrom: todayInKenya(), tenancies: [legacy], previewHash: migrationPreview.hash,
      reason: 'Stale preview must be rejected.' }, { status: 409 });
    const freshPreview = await call(db, previewPath, { body: { channel: channel.id, block: 'A', buildingCode: 'NORTH',
      effectiveFrom: todayInKenya(), tenancies: [legacy] } });

    const migration = await ops(db, p, 'collection-migration-propose', { channel: channel.id, block: 'A', buildingCode: 'NORTH',
      effectiveFrom: todayInKenya(), tenancies: [legacy], previewHash: freshPreview.hash,
      reason: 'Synthetic reference migration for the structured-reference workflow test.' });
    await ops(db, p, 'collection-review', { id: migration.target, decision: 'approved', note: 'Maker cannot review own migration.' }, { status: 403 });
    await ops(db, p, 'collection-review', { id: migration.target, decision: 'approved', note: 'Synthetic preview rechecked.' }, { subject: clerk });
    const migrated = await view(db, p, firstTenant);
    assert.equal(migrated.collection.destination.fields, '5551234#NORTH0012');
    assert.equal((await view(db, p)).tenancies.find(row => row.id === legacy).collectionReferences.at(-1).status, 'approved');

    const effectiveDate = todayInKenya();
    const currentPeriod = effectiveDate.slice(0, 7);
    const dueDate = currentPeriod + '-05'; // leaseBody assigns the fifth as the due day
    let billingPeriod = currentPeriod;
    if (dueDate < effectiveDate) {
      const [year, month] = currentPeriod.split('-').map(Number);
      billingPeriod = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
    }
    const book = await issue(db, p, await openBook(db, p, billingPeriod));
    const immutableBill = structuredClone(book.issued.bills.find(row => row.tenancy === legacy));
    assert.equal(immutableBill.reference, '5551234#NORTH0012');
    assert.equal(immutableBill.collectionPaybill, '7123000');
    assert.ok(immutableBill.collectionReferenceMappings.some(row => row.reference === '5551234#NORTH0012'));

    const created = await ops(db, p, 'lease-create', { ...leaseBody(newUnit, 'New Structured Tenant', 'IGNORED-NEW-REF'), channel: channel.id,
      start: '2027-01-01' });
    await grant(db, p, secondTenant, 'tenant', created.target);
    const newTenantView = await view(db, p, secondTenant);
    assert.equal(newTenantView.tenancies[0].terms[0].reference, '5551234#NORTH0013');
    assert.equal(newTenantView.collection.destination, null, 'Future instructions must not appear before their effective date.');
    assert.equal(JSON.stringify(newTenantView.collection).includes('accountId'), false);

    const override = await ops(db, p, 'collection-reference-propose', { tenancy: legacy, channel: channel.id,
      reference: 'MANUAL#A0012', effectiveFrom: todayInKenya(), reason: 'Synthetic reviewed account-reference exception.' });
    assert.equal((await view(db, p, firstTenant)).collection.destination.fields, '5551234#NORTH0012');
    await ops(db, p, 'collection-review', { id: override.target, decision: 'approved', note: 'Synthetic exception reviewed.' }, { subject: clerk });
    assert.equal((await view(db, p, firstTenant)).collection.destination.fields, 'MANUAL#A0012');
    assert.deepEqual(book.issued.bills.find(row => row.tenancy === legacy), immutableBill);
    await ops(db, p, 'lease-renew', { ...leaseBody(legacyUnit, 'Legacy Tenant', 'MANUAL#CHANGED'), id: legacy,
      start: '2027-01-01' }, { status: 422 });
  } finally { db.close(); }
});

test('collection reference uniqueness follows an explicitly shared receiving account across properties', async () => {
  const db = openLocalDatabase();
  try {
    const firstProperty = await create(db);
    const secondProperty = await create(db, { ...propertyConfig, property: 'Jacaranda Court', propertyCode: 'JACARANDA' });
    const configure = async (property, unitCode, tenantName, reference) => {
      const unit = (await ops(db, property, 'unit-save', { code: unitCode, block: 'A', houseNumber: unitCode.slice(-2), rent: 1_000_000 })).target;
      const tenancy = (await addLease(db, property, unit, tenantName, reference)).target;
      await grant(db, property, clerk, 'finance');
      const channelProposal = (await ops(db, property, 'collection-propose', { change: 'publish', label: 'Synthetic shared account',
        paybill: '7123456', referenceMode: 'lease', account: 'new', accountLabel: 'Synthetic shared receiving account',
        accountHint: 'SYNTH-0099', holder: 'Synthetic Owner', accountScopeKey: 'SYNTHETIC-OWNER-COLLECTION-ACCOUNT',
        primary: false, tenancies: [], reason: 'Synthetic cross-property scope fixture.' })).target;
      await ops(db, property, 'collection-review', { id: channelProposal, decision: 'approved', note: 'Synthetic account reviewed.' }, { subject: clerk });
      return { unit, tenancy, channel: (await view(db, property)).collection.channels[0] };
    };
    const a = await configure(firstProperty, 'UNIT-01', 'First Synthetic Tenant', 'LEASE-001');
    const b = await configure(secondProperty, 'UNIT-02', 'Second Synthetic Tenant', 'LEASE-002');
    const firstOverride = (await ops(db, firstProperty, 'collection-reference-propose', { tenancy: a.tenancy, channel: a.channel.id,
      reference: 'SYNTH#DUPLICATE', effectiveFrom: todayInKenya(), reason: 'Synthetic collision fixture.' })).target;
    await ops(db, firstProperty, 'collection-review', { id: firstOverride, decision: 'approved', note: 'First reference approved.' }, { subject: clerk });
    const secondOverride = (await ops(db, secondProperty, 'collection-reference-propose', { tenancy: b.tenancy, channel: b.channel.id,
      reference: 'SYNTH#DUPLICATE', effectiveFrom: todayInKenya(), reason: 'Synthetic collision fixture.' })).target;
    await ops(db, secondProperty, 'collection-review', { id: secondOverride, decision: 'approved', note: 'Duplicate must be blocked.' },
      { subject: clerk, status: 409 });
    assert.equal((await view(db, secondProperty)).collection.proposals.find(row => row.id === secondOverride).status, 'review');
  } finally { db.close(); }
});

test('meter readings validate exact usage, unit access, duplicate periods and approval order', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const outside = (await addUnit(db, p, '102')).target;
    await grant(db, p, caretaker, 'caretaker', null, [unit]);
    await grant(db, p, manager, 'manager');
    const june = { unit, kind: 'water', code: 'W101', period: '2026-06', observed: '2026-06-24',
      previous: '21.019', current: '24.101', evidence: 'Meter register p. 10' };
    await ops(db, p, 'meter-submit', { ...june, unit: outside }, { subject: caretaker, status: 403 });
    await ops(db, p, 'meter-submit', { ...june, current: '18.4' }, { subject: caretaker, status: 422 });
    const { target: first } = await ops(db, p, 'meter-submit', june, { subject: caretaker });
    await ops(db, p, 'meter-submit', june, { subject: caretaker, status: 409 });
    await ops(db, p, 'meter-review', { id: first, decision: 'approved' }, { subject: caretaker, status: 403 });
    await ops(db, p, 'meter-review', { id: first, decision: 'approved' }, { subject: manager });
    const july = { ...june, period: '2026-07', observed: '2026-07-24', previous: '24.101', current: '29.342' };
    await ops(db, p, 'meter-submit', { ...july, previous: '24.1' }, { subject: caretaker, status: 422 });
    const { target: second } = await ops(db, p, 'meter-submit', july, { subject: caretaker });
    assert.ok((await call(db, '/workspace', { subject: manager })).tasks.some(row => row.target === second));
    await ops(db, p, 'meter-review', { id: second, decision: 'returned', note: 'Confirm the meter photo.' }, { subject: manager });
    await ops(db, p, 'meter-submit', { ...july, id: second, evidence: 'Verified photo M-002' }, { subject: caretaker });
    await ops(db, p, 'meter-review', { id: second, decision: 'approved' }, { subject: manager });
    const { readings } = await view(db, p, caretaker);
    assert.equal(readings.length, 2);
    assert.equal(readings[0].current_value - readings[0].previous_value, 5241);
    assert.equal(readings[0].history.length, 4);
  } finally { db.close(); }
});

test('migrated opening balances, both receiving accounts and split verified receipts agree through close', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'houzey-daily-finance-'));
  const file = join(directory, 'records.sqlite');
  let db = openLocalDatabase(file);
  try {
    const p = await create(db);
    const first = (await addUnit(db, p, '101')).target;
    const second = (await addUnit(db, p, '102')).target;
    const jane = (await addLease(db, p, first, 'Jane Tenant', 'JANE01')).target;
    const ali = (await addLease(db, p, second, 'Ali Tenant', 'ALI01')).target;
    await grant(db, p, firstTenant, 'tenant', jane);
    await grant(db, p, secondTenant, 'tenant', ali);
    await grant(db, p, clerk, 'finance');

    const propose = channel => ops(db, p, 'collection-propose', { change: 'publish', paybill: '10000' + channel, referenceMode: 'lease',
      label: 'PayBill ' + channel, account: 'new', accountLabel: 'Receiving ' + channel, accountHint: 'Sample ' + channel,
      holder: 'Acacia Owner', reason: 'Verified fictional external account' });
    for (const channel of [1, 2]) {
      const proposal = (await propose(channel)).target;
      await ops(db, p, 'collection-review', { id: proposal, decision: 'approved', note: 'Verified destination' }, { subject: clerk });
    }
    const channels = (await view(db, p)).collection.channels;
    let book = await openBook(db, p);
    const command = async (name, input, options) => book = await bookAction(db, book, name, input, options);
    const openingColumns = 'tenancy_id,bill_reference,issued_date,due_date,rent_arrears_minor,utility_arrears_minor,deposit_held_minor,credit_held_minor,evidence_reference\n';
    const source = { name: 'approved-opening.csv', source: 'Handover file and verified bank balances', bank: 1_000_000, paybill: 0, waterHeld: 0,
      csv: openingColumns + jane + ',MAY-101,2026-05-01,2026-05-05,500000,0,200000,100000,HANDOVER-10\n' };
    await bookAction(db, book, 'stage-opening', { ...source, bank: 299_999 }, { status: 422 });
    await command('stage-opening', source, { subject: clerk });
    const verify = { decision: 'approve', digest: book.openingDraft.file.hash, reason: 'Compared against signed register', confirm: true };
    await bookAction(db, book, 'review-opening', verify, { subject: clerk, status: 403 });
    await command('review-opening', verify);
    assert.equal(book.opening.available, 700_000);
    await command('configure-receiving-accounts', { confirm: true, accounts: channels.map((row, i) =>
      ({ id: row.accountId, rail: 'bank', opening: i === 0 ? 1_000_000 : 0 })) });
    book = await issue(db, p, book);
    assert.equal((await call(db, '/portfolio?period=2026-06')).totals.due, 2_500_000);
    const newBill = (await call(db, '/workspace', { subject: firstTenant })).alerts.find(row => row.finance);
    assert.equal(newBill.tab, 'Balance');
    await call(db, '/finance-alerts/' + newBill.id + '/read', { body: {}, subject: secondTenant, status: 404 });
    await call(db, '/finance-alerts/' + newBill.id + '/read', { body: {}, subject: firstTenant });
    await call(db, '/finance-alerts/' + newBill.id + '/read', { body: {}, subject: firstTenant });

    const accounts = book.accountPlan;
    const payment = (account, key, closing, amount, reference) => command('account-entry', { account, type: 'credit', key, closing, amount, reference,
      date: '2026-06-05', source: 'External signed statement page 3', confirm: true });
    await payment(accounts[0].id, 'P1-RENT', 1_600_000, 600_000, 'JANE01');
    await payment(accounts[1].id, 'P2-RENT', 200_000, 200_000, 'JANE01');
    assert.equal((await view(db, p, firstTenant)).finance.receipts.length, 0);
    const stagedReport = await call(db, '/portfolio?period=2026-06&property=' + p.id + '&owner=Acacia+Owner');
    assert.equal(stagedReport.totals.received, 0);
    assert.deepEqual(stagedReport.accounts.map(row => [row.verified, row.ledger, row.difference]), [[1_000_000, 1_600_000, 0], [0, 200_000, 0]]);
    await command('verify-payment', { rail: 'bank', key: accounts[0].id + '/P1-RENT', channel: channels[0].id, confirm: true,
      note: 'Verified the actual receiving credit and allocation with the statement.',
      parts: [{ tenancy: jane, amount: 400_000 }, { tenancy: ali, amount: 150_000 }] }, { subject: clerk });
    assert.equal(book.verified.totals.unallocated, 50_000);
    const firstReceipt = (await view(db, p, firstTenant)).finance.receipts[0];
    assert.equal(firstReceipt.amount, 400_000);
    const firstInbox = (await call(db, '/workspace', { subject: firstTenant })).alerts.filter(row => row.finance);
    assert.deepEqual(firstInbox.map(row => row.target).sort(), [newBill.target, 'finance-' + firstReceipt.id].sort());
    assert.equal(firstInbox.find(row => row.id === newBill.id).read, true);
    assert.equal(firstReceipt.destination.paybill, '100001');
    assert.equal(firstReceipt.allocations[0].bill, 'MAY-101');
    assert.equal((await view(db, p, secondTenant)).finance.receipts[0].amount, 150_000);
    await bookAction(db, book, 'prepare-close', { confirm: true }, { status: 422 });

    await command('verify-payment', { rail: 'bank', key: accounts[1].id + '/P2-RENT', channel: channels[1].id,
      confirm: true, note: 'Verified direct credit in account B.', parts: [{ tenancy: jane, amount: 200_000 }] }, { subject: clerk });
    await command('verify-payment', { rail: 'bank', key: accounts[0].id + '/P1-RENT', channel: channels[0].id,
      confirm: true, note: 'Confirmed the remaining amount belongs to Ali.', parts: [{ tenancy: ali, amount: 50_000 }] }, { subject: clerk });
    assert.equal((await view(db, p, firstTenant)).finance.position.due, 900_000);
    assert.equal((await view(db, p, secondTenant)).finance.position.due, 800_000);

    const printPath = '/properties/' + p.id + '/receipt-prints';
    const request = { bookId: book.id, receipt: firstReceipt.id, format: 'a4' };
    await call(db, printPath, { body: request, subject: secondTenant, status: 404 });
    const printKey = crypto.randomUUID();
    const a = await call(db, printPath, { body: request, subject: firstTenant, key: printKey, status: 201 });
    assert.equal(a.copy, false);
    assert.deepEqual(a, await call(db, printPath, { body: request, key: printKey, subject: firstTenant, status: 201 }));
    const thermal = await call(db, printPath, { body: { ...request, format: 'thermal' }, subject: firstTenant, status: 201 });
    assert.equal(thermal.copy, true);
    assert.equal(a.id, thermal.id);

    const duplicate = { account: accounts[1].id, closing: 600_000, name: 'duplicate.csv', source: 'Overlapping bank evidence',
      csv: header + [accounts[1].alias, '2026-06-05', 'P1-RENT', 'JANE01', 'credit', 'KES', 600_000, ''].join(',') + '\n' };
    await bookAction(db, book, 'account-statement', duplicate, { status: 409 });
    await command('prepare-close', { confirm: true });
    await command('approve-close', { confirm: true, digest: book.candidate.digest });
    const report = await call(db, '/portfolio?period=2026-06');
    assert.equal(report.totals.due, 1_700_000);
    assert.equal(report.totals.received, 800_000);
    assert.deepEqual(report.accounts.map(row => row.difference), [0, 0]);
    assert.deepEqual(report.channels.map(row => row.amount), [600_000, 200_000]);
    const after = await view(db, p, firstTenant);
    assert.deepEqual(after.finance.receipts.find(row => row.id === firstReceipt.id), firstReceipt);
    assert.equal(after.finance.opening[0].id, 'MAY-101');

    const successor = await bookAction(db, book, 'start-next-month', { confirm: true });
    assert.deepEqual(successor.accountPlan.map(row => row.opening), [1_600_000, 200_000]);
    db.close();
    db = openLocalDatabase(file);
    const stable = (await call(db, '/books/' + book.id)).proof.receipts.find(row => row.id === firstReceipt.id);
    assert.equal(stable.balanceAfter, firstReceipt.balanceAfter);
    assert.equal((await call(db, '/workspace', { subject: firstTenant })).alerts.filter(row => row.finance).length, 3);
    const grantId = (await view(db, p)).grants.find(row => row.subject === firstTenant).id;
    await ops(db, p, 'grant-revoke', { id: grantId });
    assert.equal((await call(db, '/workspace', { subject: firstTenant })).alerts.length, 0);
  } finally { db.close(); rmSync(directory, { force: true, recursive: true }); }
});

test('a reviewed partial reversal of a split receipt affects only its tenancy and carries the remainder forward', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const a = (await addUnit(db, p, '101')).target;
    const b = (await addUnit(db, p, '102')).target;
    const jane = (await addLease(db, p, a, 'Jane Tenant', 'JANE01')).target;
    const ali = (await addLease(db, p, b, 'Ali Tenant', 'ALI01')).target;
    await grant(db, p, firstTenant, 'tenant', jane);
    await grant(db, p, secondTenant, 'tenant', ali);
    await grant(db, p, clerk, 'finance');
    let june = await issue(db, p, await openBook(db, p));
    june = await statement(db, june, 'paybill', [], 0, 0);
    june = await statement(db, june, 'bank', [['acacia-bank', '2026-06-05', 'SHARED', 'JANE01', 'credit', 'KES', 600_000, '']], 0, 600_000);
    june = await bookAction(db, june, 'verify-payment', { rail: 'bank', key: 'SHARED', confirm: true, note: 'Independent statement evidence',
      parts: [{ tenancy: jane, amount: 400_000 }, { tenancy: ali, amount: 200_000 }] });
    june = await closeBook(db, june);
    const original = (await view(db, p, firstTenant)).finance.receipts[0];
    let july = await issue(db, p, await bookAction(db, june, 'start-next-month', { confirm: true }));
    july = await statement(db, july, 'paybill', [], 0, 0);
    july = await statement(db, july, 'bank', [['acacia-bank', '2026-07-06', 'RETURN-ONE', 'BANK-REV', 'reversal_debit', 'KES', -100_000, 'SHARED']], 600_000, 500_000);
    july = await bookAction(db, july, 'request-reversal', { rail: 'bank', key: 'RETURN-ONE', receipt: original.id, note: 'Bank debit and reference verified.' });
    const pending = july.reversalRequests.at(-1);
    const approve = { id: pending.id, confirm: true, decision: 'approve', note: 'Matched to the original receipt and funded debit.' };
    await bookAction(db, july, 'review-reversal', approve, { status: 403 });
    assert.equal((await view(db, p, firstTenant)).finance.position.due, 1_600_000);
    july = await bookAction(db, july, 'review-reversal', approve, { subject: clerk });
    const after = (await view(db, p, firstTenant)).finance;
    assert.equal(after.position.due, 1_700_000);
    assert.equal(after.receipts[0].amount, 400_000);
    assert.equal(after.receipts[0].balanceAfter, original.balanceAfter);
    assert.equal(after.receipts[0].reversedAmount, 100_000);
    assert.equal(after.receipts[0].corrections.length, 1);
    assert.equal((await view(db, p, secondTenant)).finance.receipts[0].reversedAmount, 0);
    assert.ok((await call(db, '/workspace', { subject: firstTenant })).alerts.some(row => row.tab === 'Statements' && row.finance));
    const actualPrint = await call(db, '/properties/' + p.id + '/receipt-prints', { status: 201, subject: firstTenant,
      body: { bookId: june.id, receipt: original.id, format: 'thermal' } });
    assert.equal(actualPrint.reversedAmount, 100_000);
    assert.equal(actualPrint.id, original.id);
    july = await closeBook(db, july);
    const august = await bookAction(db, july, 'start-next-month', { confirm: true });
    assert.equal(august.opening.reversible.find(row => row.receiptNumber === original.id).amount, 300_000);
    assert.equal((await call(db, '/books/' + june.id)).close.digest, june.close.digest);
  } finally { db.close(); }
});

test('approved billing policies prorate both occupancies and pin the staged calculation', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    await ops(db, p, 'lease-create', { ...leaseBody(unit, 'Departing Tenant', 'OLD-101'), end: '2026-06-16' });
    await ops(db, p, 'lease-create', { ...leaseBody(unit, 'New Tenant', 'NEW-101'), start: '2026-06-16', rent: 1_200_000 });
    await grant(db, p, clerk, 'finance');
    const url = opPath(p) + '/rent-roll?period=2026-06';
    await call(db, url, { status: 422 });
    const policy = await ops(db, p, 'billing-propose', { prorate: true, note: 'Signed lease terms require daily proration.' });
    const review = { id: policy.target, decision: 'approve', note: 'Confirmed both terms against the signed leases.' };
    await ops(db, p, 'billing-review', review, { status: 403 });
    await ops(db, p, 'billing-review', review, { subject: clerk });
    let june = await openBook(db, p);
    const roll = await call(db, url);
    await bookAction(db, june, 'rent-roll', { ...roll, csv: roll.csv.replace('"500000"', '"500001"') }, { status: 409 });
    june = await bookAction(db, june, 'rent-roll', roll);
    assert.deepEqual(june.rentFile.rows.map(row => row.rent), [500_000, 600_000]);
    assert.equal(june.rentFile.rows[1].due, '2026-06-16');
    june = await bookAction(db, june, 'issue-bills', { confirm: true });
    assert.equal(june.issued.bills[1].billingDetail, 'Prorated across 15 of 30 days');
    assert.equal(june.issued.bills[0].rent, 500_000);
  } finally { db.close(); }
});

test('only approved prior-period meter readings affect the next issue at the approved rate', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '201')).target;
    await addLease(db, p, unit, 'Metered Tenant', 'METER201');
    await grant(db, p, clerk, 'finance');
    const policy = await ops(db, p, 'billing-propose', { water: 12_345, note: 'Owner water rate' });
    await ops(db, p, 'billing-review', { id: policy.target, decision: 'approve', note: 'Checked against the approved tariff.' }, { subject: clerk });
    const date = '/rent-roll?period=2026-06';
    const reading = await ops(db, p, 'meter-submit', { unit, kind: 'water', code: 'W201', period: '2026-05', observed: '2026-05-25',
      previous: '5.000', current: '8.082', evidence: 'Signed May reading card' });
    await call(db, opPath(p) + date, { status: 422 });
    await ops(db, p, 'meter-review', { id: reading.target, decision: 'approved' }, { subject: clerk });
    const june = await issue(db, p, await openBook(db, p));
    assert.equal(june.issued.bills[0].water, 38_047);
    assert.match(june.issued.bills[0].billingDetail, /water 2026-05 .* 3\.082 units .* W201/);
  } finally { db.close(); }
});

test('bill disputes suppress the disputed portion of reminders and adjustments preserve issued amounts', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, '101')).target;
    const lease = (await addLease(db, p, unit, 'Jane Tenant', 'JANE01')).target;
    await grant(db, p, firstTenant, 'tenant', lease);
    await grant(db, p, clerk, 'finance');
    let book = await issue(db, p, await openBook(db, p));
    const bill = book.issued.bills[0].id;
    const dispute = await ops(db, p, 'dispute-open', { bill, amount: 350_000, note: 'Compare the signed lease and invoice.' }, { subject: firstTenant });
    const tenantWithDispute = await view(db, p, firstTenant);
    assert.equal(tenantWithDispute.finance.position.due, 1_000_000);
    assert.equal(tenantWithDispute.arrears.disputedTotal, 350_000);
    assert.equal(tenantWithDispute.arrears.disputes[0].history[0].status, 'open');
    assert.equal('by' in tenantWithDispute.arrears.disputes[0].history[0], false);
    assert.equal((await view(db, p, clerk)).arrears.bills[0].disputed, 350_000);
    await ops(db, p, 'arrears-remind', { bill, amount: 1_000_000 }, { subject: clerk, status: 409 });
    await ops(db, p, 'arrears-remind', { bill, amount: 650_000 }, { subject: clerk });
    await ops(db, p, 'arrears-remind', { bill, amount: 650_000 }, { subject: clerk, status: 409 });
    assert.match((await view(db, p, firstTenant)).deliveries[0].body, /6,500\.00/);
    book = await bookAction(db, book, 'request-adjustment', { bill, date: '2026-06-08', component: 'rent', direction: 'credit',
      amount: 350_000, note: 'Verified signed rent correction.' });
    const approval = { id: book.adjustmentReviews[0].id, confirm: true, decision: 'approve', note: 'Checked signed terms and current balance.' };
    await bookAction(db, book, 'review-adjustment', approval, { status: 403 });
    book = await bookAction(db, book, 'review-adjustment', approval, { subject: clerk });
    await ops(db, p, 'dispute-review', { id: dispute.target, decision: 'resolved', note: 'The approved correction is in your statement.' }, { subject: clerk });
    const position = (await view(db, p, firstTenant)).finance;
    assert.equal(position.position.due, 650_000);
    assert.equal(position.bills[0].amount, 1_000_000);
    assert.equal(position.adjustments[0].amount, -350_000);
    const resolvedDispute = (await view(db, p, firstTenant)).arrears.disputes[0];
    assert.equal(resolvedDispute.history.at(-1).status, 'resolved');
    assert.equal((await view(db, p, firstTenant)).arrears.disputedTotal, 0);
    const report = await call(db, '/portfolio?period=2026-06');
    assert.equal(report.totals.billed, 1_000_000);
    assert.equal(report.totals.adjustments, -350_000);
    assert.equal(book.verified.totals.bank, 0);
    assert.equal(book.verified.netAdjustments, -350_000);
    book = await statement(db, book, 'paybill', [], 0, 0);
    book = await statement(db, book, 'bank', [], 0, 0);
    const closed = await closeBook(db, book);
    const july = await bookAction(db, closed, 'start-next-month', { confirm: true });
    assert.equal(july.opening.arrears[0].rent, 650_000);
  } finally { db.close(); }
});

test('collection promises are scoped, audited, revisable and never change the issued balance', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const unit = (await addUnit(db, p, 'PROMISE-1')).target;
    const tenancy = (await ops(db, p, 'lease-create', { ...leaseBody(unit, 'Promise Tenant', 'PROMISE1'), dueDay: 1 })).target;
    await grant(db, p, firstTenant, 'tenant', tenancy);
    await grant(db, p, caretaker, 'caretaker', null, [unit]);
    await grant(db, p, delegated, 'caretaker', null, []);
    const issued = await issue(db, p, await openBook(db, p, todayInKenya().slice(0, 7)));
    const before = await view(db, p);
    const bill = before.arrears.bills.find(row => row.tenancy === tenancy);
    assert.ok(bill);
    const addDate = amount => new Date(Date.parse(todayInKenya() + 'T00:00:00Z') + amount * 86_400_000).toISOString().slice(0, 10);
    const amount = bill.amount - bill.disputed;
    const campaignDraft = await ops(db, p, 'campaign-draft', { template: 'overdue_balance', locale: 'tenant',
      audience: { mode: 'all', due: 'all', block: '', floor: '', unit: '', tenancyIds: [] } });
    await ops(db, p, 'campaign-preview', { id: campaignDraft.target });
    const campaignPreview = await call(db, opPath(p) + '/campaigns/' + campaignDraft.target);
    assert.equal(campaignPreview.campaign.eligible, 1);
    assert.ok(campaignPreview.recipients[0].body.includes(bill.id));
    assert.match(campaignPreview.recipients[0].body, /Ksh/);
    const promise = await ops(db, p, 'promise-create', { tenancy, bill: bill.id, amount,
      promisedDate: addDate(6), followUpDue: addDate(3), assignedTo: caretaker, note: 'Private finance note' });
    const afterCreate = await view(db, p);
    assert.equal(afterCreate.arrears.bills.find(row => row.id === bill.id).amount, bill.amount);
    assert.equal(afterCreate.arrears.promises[0].status, 'open');
    assert.equal((await view(db, p, firstTenant)).arrears.promises[0].amount, amount);
    assert.equal(JSON.stringify((await view(db, p, firstTenant)).arrears.promises[0]).includes('Private finance note'), false);
    assert.equal((await view(db, p, caretaker)).followUps[0].amount, undefined);
    await ops(db, p, 'promise-contact', { id: promise.target, kind: 'visit', note: 'Tenant requested a receipt copy.', followUpDue: addDate(4) }, { subject: caretaker });
    await ops(db, p, 'promise-contact', { id: promise.target, kind: 'visit', note: 'Unauthorized visit.' }, { subject: delegated, status: 403 });
    await ops(db, p, 'promise-revise', { id: promise.target, amount, promisedDate: addDate(8), followUpDue: addDate(5),
      assignedTo: caretaker, note: 'Tenant changed the agreed date.' });
    const revised = (await view(db, p)).arrears.promises[0];
    assert.equal(revised.promisedDate, addDate(8));
    assert.equal(revised.history.length, 3);
    assert.equal(revised.contacts[0].note, 'Tenant requested a receipt copy.');
    await ops(db, p, 'promise-cancel', { id: promise.target, note: 'Tenant paid outside the recorded channel; review separately.' });
    assert.equal((await view(db, p)).arrears.promises[0].status, 'cancelled');
    await ops(db, p, 'promise-cancel', { id: promise.target, note: 'Second cancellation.' }, { status: 409 });
    await ops(db, p, 'promise-create', { tenancy, bill: bill.id, amount, promisedDate: addDate(6), followUpDue: addDate(3), assignedTo: caretaker },
      { subject: caretaker, status: 403 });
    const verifiedPromise = await ops(db, p, 'promise-create', { tenancy, bill: bill.id, amount, promisedDate: addDate(6), followUpDue: addDate(3), assignedTo: caretaker });
    const paybill = await statement(db, issued, 'paybill', [], 0, 0);
    const bank = await statement(db, paybill, 'bank', [[ 'acacia-bank', addDate(1), 'PROMISE-PAY', 'PROMISE1', 'credit', 'KES', amount, '' ]], 0, amount);
    await closeBook(db, bank);
    await ops(db, p, 'promise-fulfill', { id: verifiedPromise.target });
    assert.equal((await view(db, p)).arrears.promises.find(row => row.id === verifiedPromise.target).status, 'fulfilled');
    assert.ok(issued.id);
  } finally { db.close(); }
});

test('repair photo and invoice evidence downloads follow record scope and current grants', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const a = (await addUnit(db, p, '101')).target;
    const b = (await addUnit(db, p, '102')).target;
    const jane = (await addLease(db, p, a, 'Jane Tenant', 'JANE01')).target;
    const ali = (await addLease(db, p, b, 'Ali Tenant', 'ALI01')).target;
    const tenantGrant = await grant(db, p, firstTenant, 'tenant', jane);
    await grant(db, p, secondTenant, 'tenant', ali);
    const repair = await ops(db, p, 'repair-create', { title: 'Cracked fitting', detail: 'Evidence for the assigned repair', priority: 'normal' }, { subject: firstTenant });
    const contents = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+nLsAAAAASUVORK5CYII=';
    const attachment = { kind: 'repair', recordId: repair.target, name: 'tap condition.png', type: 'image/png', contents };
    await ops(db, p, 'attach-evidence', attachment, { subject: secondTenant, status: 404 });
    await ops(db, p, 'attach-evidence', { ...attachment, contents: btoa('<svg/>') }, { subject: firstTenant, status: 415 });
    await ops(db, p, 'attach-evidence', attachment, { subject: firstTenant });
    await ops(db, p, 'attach-evidence', attachment, { subject: firstTenant });
    const files = (await view(db, p, firstTenant)).files;
    assert.equal(files.length, 1);
    assert.deepEqual((await view(db, p, secondTenant)).files, []);
    const read = async (id, subject) => apiRequest(new Request(origin + '/api/v1/properties/' + p.id + '/files/' + id), db, { id: subject });
    const download = await read(files[0].id, firstTenant);
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-disposition'), 'attachment; filename="tap-condition.png"');
    assert.equal(download.headers.get('cache-control'), 'private, no-store');
    assert.equal(Buffer.from(await download.arrayBuffer()).toString('base64'), contents);
    assert.equal((await read(files[0].id, secondTenant)).status, 404);
    const expense = await ops(db, p, 'expense-create', { title: 'Fitting invoice', amount: 55_000, reference: 'INV-SAMPLE-01', repair: repair.target });
    await ops(db, p, 'attach-evidence', { ...attachment, kind: 'expense', recordId: expense.target, name: 'invoice.pdf',
      type: 'application/pdf', contents: btoa('%PDF-1.4\n%%EOF') });
    const invoice = (await view(db, p)).files.find(row => row.kind === 'expense');
    assert.equal((await read(invoice.id, firstTenant)).status, 404);
    await ops(db, p, 'grant-revoke', { id: tenantGrant });
    assert.equal((await read(files[0].id, firstTenant)).status, 404);
  } finally { db.close(); }
});

test('a property invitation expires, binds to the intended identity and activates only once', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const draft = await ops(db, p, 'draft-grant', { subject: firstTenant, role: 'manager', name: 'Practice manager' });
    const link = '/properties/' + p.id + '/accept-invitation';
    const token = 'ab'.repeat(32);
    await ops(db, p, 'grant-link', { id: draft.target, hash: await digest(token) });
    const visible = (await view(db, p)).grants[0];
    assert.ok(visible.inviteExpiresAt);
    assert.equal(visible.invitation, undefined);
    await call(db, opPath(p), { subject: firstTenant, status: 404 });
    await call(db, link, { body: { token }, subject: secondTenant, status: 404 });
    await call(db, link, { body: { token: 'cd'.repeat(32) }, subject: firstTenant, status: 404 });
    db.prepare("update erp_operations set data_json=json_set(data_json,'$.grants[0].invitation.expiresAt','2020-01-01') where property_id=?").bind(p.id).run();
    await call(db, link, { body: { token }, subject: firstTenant, status: 404 });
    const newToken = 'ef'.repeat(32);
    await ops(db, p, 'grant-link', { id: draft.target, hash: await digest(newToken) });
    await call(db, link, { body: { token }, subject: firstTenant, status: 404 });
    const input = { body: { token: newToken }, subject: firstTenant, key: crypto.randomUUID() };
    const accepted = await call(db, link, input);
    assert.equal((await view(db, p, firstTenant)).role, 'manager');
    assert.deepEqual(accepted, await call(db, link, input));
    await call(db, link, { ...input, key: crypto.randomUUID(), status: 404 });
    await ops(db, p, 'grant-revoke', { id: draft.target });
    await call(db, opPath(p), { subject: firstTenant, status: 404 });
  } finally { db.close(); }
});

test('multiple tenancy memberships require explicit context on reads and writes', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    const a = (await addUnit(db, p, '101')).target;
    const b = (await addUnit(db, p, '102')).target;
    const leaseA = (await addLease(db, p, a, 'First Tenant', 'MULTI101')).target;
    const leaseB = (await addLease(db, p, b, 'Second Tenant', 'MULTI102')).target;
    const household = 'multi-tenancy-account';
    const addMembership = async scope => {
      const draft = await ops(db, p, 'draft-grant', { subject: household, role: 'tenant', scope, name: 'Household' });
      await ops(db, p, 'grant-activate', { id: draft.target });
      return draft.target;
    };
    const membershipA = await addMembership(leaseA);
    const membershipB = await addMembership(leaseB);
    await ops(db, p, 'draft-grant', { subject: household, role: 'tenant', scope: leaseA, name: 'Duplicate' }, { status: 409 });

    await call(db, opPath(p), { subject: household, status: 409 });
    const first = await call(db, opPath(p) + '?membership=' + membershipA, { subject: household });
    const second = await call(db, opPath(p) + '?membership=' + membershipB, { subject: household });
    assert.equal(first.role, 'tenant');
    assert.deepEqual(first.tenancies.map(row => row.id), [leaseA]);
    assert.deepEqual(second.tenancies.map(row => row.id), [leaseB]);

    const submitted = await call(db, opPath(p) + '/repair-create?membership=' + membershipA, { subject: household, body: {
      version: first.version, membership: membershipA, input: { title: 'Leaking tap', priority: 'normal', detail: 'Kitchen tap is leaking.' },
    } });
    const afterA = await call(db, opPath(p) + '?membership=' + membershipA, { subject: household });
    const afterB = await call(db, opPath(p) + '?membership=' + membershipB, { subject: household });
    assert.ok(afterA.repairs.some(row => row.id === submitted.target));
    assert.equal(afterB.repairs.some(row => row.id === submitted.target), false);

    const other = await create(db, { ...propertyConfig, property: 'Jacaranda Court', propertyCode: 'JACARANDA' });
    await call(db, opPath(other) + '?membership=' + membershipA, { subject: household, status: 404 });
  } finally { db.close(); }
});

test('mark-all notification action reads scoped alerts and team threads without exposing another account', async () => {
  const db = openLocalDatabase();
  try {
    const p = await create(db);
    await grant(db, p, manager, 'manager');
    await grant(db, p, caretaker, 'caretaker', null, []);
    const thread = await ops(db, p, 'thread-create', { to: caretaker, title: 'Pump check', body: 'Please share the inspection result.' }, { subject: manager });
    await ops(db, p, 'thread-reply', { id: thread.target, body: 'Inspection completed; no leak found.' }, { subject: caretaker });
    const before = await view(db, p, manager);
    assert.ok(before.alerts.some(row => !row.read && row.view === 'inbox'));
    assert.equal(before.threads[0].unread, true);
    await ops(db, p, 'alerts-read-all', {}, { subject: manager });
    const after = await view(db, p, manager);
    assert.equal(after.alerts.some(row => !row.read), false);
    assert.equal(after.threads[0].unread, false);
    await ops(db, p, 'alerts-read-all', {}, { subject: manager });
    await call(db, opPath(p) + '/alerts-read-all', { subject: outsider, status: 404, body: { version: after.version, input: {} } });
  } finally { db.close(); }
});
