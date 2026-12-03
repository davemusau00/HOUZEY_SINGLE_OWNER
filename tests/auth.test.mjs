import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { phoneFetch } from '../server/auth/http.mjs';
import { provision } from '../server/auth/store.mjs';
import { openLocalDatabase } from '../server/db/sqlite.mjs';
import { apiRequest } from '../server/http.mjs';

const origin = 'https://rental-test.example';
const ownerPassword = 'Rivers through quiet markets 5';
const memberPassword = 'A lantern near Jacaranda trees';
const nextPassword = 'Coffee leaves and afternoon light';
const ownerPhone = '0700000001';
const config = { property: 'Acacia', propertyCode: 'TEST', mode: 'owner_managed', owner: 'Acacia Owner', operator: 'Acacia Office',
  mandate: 'SAMPLE-01', bankAlias: 'sample-bank', paybillAlias: 'sample-paybill', feeBps: 0 };

async function call(db, route, { body, cookie, status = 200, headers = {}, ip = '127.0.0.1' } = {}) {
  const request = new Request(origin + '/api/v1' + route, { ...(body !== undefined && {
    method: 'POST', body: JSON.stringify(body),
  }), headers: { ...(body !== undefined && { origin, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }),
    ...(cookie && { cookie }), ...headers } });
  const response = await phoneFetch(request, db, undefined, { ip });
  const json = await response.json();
  assert.equal(response.status, status, JSON.stringify(json));
  return { json, headers: response.headers, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

const login = (db, phone, password, options = {}) => call(db, '/auth/login', { body: { phone, password, shared: options.shared }, ...options });
const activate = (db, token, password = memberPassword) => call(db, '/auth/redeem', { body: { kind: 'activation', token, password, confirmation: password } });

async function ownerAccount(db, subject = 'owner-identity') {
  const owner = await provision(db, { subject, name: 'Property Operator', phone: ownerPhone, authority: 'owner' });
  await activate(db, owner.token, ownerPassword);
  return (await login(db, ownerPhone, ownerPassword)).cookie;
}

async function invite(db, owner, name, phone, authority = 'member', legacySubject) {
  const { json } = await call(db, '/auth/admin/invite', { status: 201, cookie: owner,
    body: { name, phone, authority, legacySubject, currentPassword: ownerPassword } });
  return json;
}

async function op(db, property, action, input, cookie, status = 200) {
  const path = '/properties/' + property + '/operations';
  const { json: latest } = await call(db, path, { cookie });
  return (await call(db, path + '/' + action, { cookie, body: { input, version: latest.version }, status })).json;
}

test('phone sign-in preserves owner and tenancy identity while excluding unauthenticated and unassigned viewers', async () => {
  const db = openLocalDatabase();
  try {
    const { json: state } = await call(db, '/auth/status');
    assert.deepEqual(state, { mode: 'phone', needsSetup: true });
    await call(db, '/session', { headers: { 'oai-authenticated-user-id': 'owner-identity' }, status: 401 });
    const imported = await apiRequest(new Request(origin + '/api/v1/properties', { method: 'POST', body: JSON.stringify(config),
      headers: { origin, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() } }), db, { id: 'existing-operator' });
    assert.equal(imported.status, 201);
    const { id: property } = await imported.json();
    const owner = await ownerAccount(db, 'existing-operator');
    const who = await call(db, '/session', { cookie: owner });
    assert.equal(who.json.id, 'existing-operator');
    assert.equal(who.json.authority, 'owner');
    assert.equal((await call(db, '/properties/' + property, { cookie: owner })).json.id, property);

    const unit = await op(db, property, 'unit-save', { code: '101', block: 'A', type: 'Apartment', rent: 1_000_000 }, owner);
    const lease = await op(db, property, 'lease-create', { unit: unit.target, name: 'Tenant One', contact: 'FIXTURE-101', reference: 'TEST-101',
      start: '2026-01-01', end: '', locale: 'en', rent: 1_000_000, water: 0, deposit: 0, dueDay: 5 }, owner);
    const person = await invite(db, owner, 'Tenant One', '0100 000 002');
    await login(db, '0100000002', memberPassword, { status: 401 });
    await activate(db, person.token);
    await call(db, '/auth/redeem', { body: { kind: 'activation', token: person.token, password: memberPassword, confirmation: memberPassword }, status: 404 });
    const signIn = await login(db, '+254 100 000 002', memberPassword, { shared: true });
    assert.match(signIn.headers.get('set-cookie'), /^__Host-houzey_session=.*; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const tenant = signIn.cookie;
    assert.equal((await call(db, '/workspace', { cookie: tenant })).json.staff, false);
    await call(db, '/properties/' + property + '/operations', { cookie: tenant, status: 404 });
    await call(db, '/properties', { cookie: tenant, body: config, status: 403 });
    await call(db, '/auth/admin', { cookie: tenant, status: 403 });
    const draft = await op(db, property, 'draft-grant', { role: 'tenant', scope: lease.target, subject: person.subject, name: 'ignored' }, owner);
    await op(db, property, 'grant-activate', { id: draft.target }, owner);
    const { json: portal } = await call(db, '/properties/' + property + '/operations', { cookie: tenant });
    assert.equal(portal.role, 'tenant');
    assert.equal(portal.tenancies.length, 1);
    assert.equal(portal.tenancies[0].id, lease.target);
    assert.equal(portal.tenancies[0].contact, undefined);
    await op(db, property, 'grant-revoke', { id: draft.target }, owner);
    await call(db, '/properties/' + property + '/operations', { cookie: tenant, status: 404 });
    await call(db, '/auth/logout', { body: {}, cookie: tenant, headers: { origin: 'https://other.example' }, status: 403 });
    await call(db, '/session', { cookie: tenant });
    const logout = await call(db, '/auth/logout', { cookie: tenant, body: {} });
    assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
    await call(db, '/session', { cookie: tenant, status: 401 });
  } finally { db.close(); }
});

test('only a reauthenticated owner can record BUNI onboarding for an approved channel', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'houzey-integrations-'));
  const filename = join(folder, 'workspace.sqlite');
  let db = openLocalDatabase(filename);
  try {
    const owner = await ownerAccount(db);
    const { json: { id: property } } = await call(db, '/properties', { cookie: owner, body: config, status: 201 });
    const path = '/properties/' + property;
    const settings = cookie => call(db, path + '/operations', { cookie }).then(row => row.json);
    const write = (body, options = {}) => call(db, path + '/integrations/kcb-buni', { cookie: owner, body, ...options });

    const initial = await settings(owner);
    assert.deepEqual(initial.integrations.sms, { status: 'disabled', providers: [] });
    assert.deepEqual(initial.integrations.kcb.channels, []);
    const person = await invite(db, owner, 'Finance Operator', '0700000002');
    await activate(db, person.token);
    const finance = (await login(db, '0700000002', memberPassword)).cookie;
    const grant = await op(db, property, 'draft-grant', { role: 'finance', subject: person.subject }, owner);
    await op(db, property, 'grant-activate', { id: grant.target }, owner);

    async function addChannel(label, paybill, account) {
      const { target } = await op(db, property, 'collection-propose', { change: 'publish', label, paybill, account,
        referenceMode: 'lease', accountLabel: 'Receiving account', holder: 'Verified account holder', accountHint: '…0001',
        reason: 'Confirmed bank statement' }, owner);
      assert.equal((await settings(owner)).integrations.kcb.channels.some(row => row.label === label), false);
      await op(db, property, 'collection-review', { id: target, decision: 'approved', note: 'Verified instructions' }, finance);
    }
    await addChannel('First PayBill', '100001', 'new');
    await addChannel('Second PayBill', '100002', (await settings(owner)).collection.accounts[0].id);
    const before = await settings(owner);
    const [first, second] = before.integrations.kcb.channels;
    assert.equal(first.mode, 'manual');
    assert.equal(second.mode, 'manual');
    assert.equal((await settings(finance)).integrations, undefined);

    const change = { version: before.version, channelId: first.id, mode: 'pending', currentPassword: ownerPassword };
    await write(change, { cookie: undefined, status: 401 });
    await write(change, { cookie: finance, status: 403 });
    await write(change, { status: 403, headers: { origin: 'https://another-site.example' } });
    await write({ ...change, currentPassword: memberPassword }, { status: 403 });
    await write({ ...change, channelId: crypto.randomUUID() }, { status: 404 });
    await write({ ...change, mode: 'live' }, { status: 422 });
    await write({ ...change, endpoint: 'https://unapproved.example' }, { status: 422 });
    const internal = await apiRequest(new Request(origin + '/api/v1' + path + '/operations/kcb-onboarding', {
      method: 'POST', headers: { origin, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ version: before.version, input: { channelId: first.id, mode: 'pending' } }),
    }), db, { id: 'owner-identity' });
    assert.equal(internal.status, 403);

    const headers = { 'idempotency-key': crypto.randomUUID() };
    const saved = await write(change, { headers });
    assert.deepEqual((await write(change, { headers })).json, saved.json);
    await write({ ...change, channelId: second.id }, { headers, status: 409 });
    await write({ ...change, channelId: second.id }, { status: 409 });
    const events = await db.prepare("select revision, actor, target, summary from erp_operations_event where action='kcb-onboarding'").all();
    assert.deepEqual(events.results.map(row => ({ ...row })), [{ revision: saved.json.version, actor: 'owner-identity', target: first.id,
      summary: 'BUNI onboarding marked pending for First PayBill' }]);

    db.close();
    db = openLocalDatabase(filename);
    const after = await settings(owner);
    assert.deepEqual(after.collection, before.collection);
    assert.deepEqual(after.integrations.kcb.channels.map(({ mode }) => mode), ['pending', 'manual']);
    assert.match(after.integrations.kcb.channels[0].updatedAt, /^\d{4}-\d{2}-\d{2}T/);
    const reset = await write({ ...change, version: after.version, mode: 'manual' });
    assert.equal(reset.json.target, first.id);
    assert.deepEqual((await settings(owner)).integrations.kcb.channels.map(({ mode }) => mode), ['manual', 'manual']);
    await call(db, '/integrations/kcb-buni/callback', { body: {}, cookie: owner, status: 404 });
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('requests alert only eligible administrators and a single approved link changes the password and revokes all sessions', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'houzey-auth-'));
  const filename = join(folder, 'workspace.sqlite');
  let db = openLocalDatabase(filename);
  try {
    const owner = await ownerAccount(db);
    const technical = await invite(db, owner, 'Technology Administrator', '0700000002', 'tech');
    const beneficiary = await invite(db, owner, 'Owner Portal Member', '0700000003');
    await activate(db, technical.token);
    await activate(db, beneficiary.token);
    const tech = (await login(db, '0700000002', memberPassword)).cookie;
    const oldOne = (await login(db, '0700000003', memberPassword)).cookie;
    const oldTwo = (await login(db, '0700000003', memberPassword)).cookie;
    const unknown = await call(db, '/auth/request-reset', { body: { phone: '0700000099' } });
    const requested = await call(db, '/auth/request-reset', { body: { phone: '0700000003' } });
    assert.deepEqual(unknown.json, requested.json);
    await call(db, '/auth/request-reset', { body: { phone: '+254700000003' } });
    await call(db, '/auth/admin', { cookie: oldOne, status: 403 });
    assert.equal((await call(db, '/workspace', { cookie: oldOne })).json.alerts.length, 0);
    const a = (await call(db, '/workspace', { cookie: owner })).json.alerts.filter(row => row.accountReset);
    assert.equal(a.length, 1);
    assert.deepEqual((await call(db, '/workspace', { cookie: tech })).json.alerts.filter(row => row.accountReset), a);
    const path = '/auth/admin/resets/' + a[0].target;
    const review = { decision: 'approve', note: 'Confirmed identity using the contact held by the property.', confirmed: true, currentPassword: memberPassword };
    await call(db, path, { cookie: oldOne, body: review, status: 403 });
    await call(db, path, { cookie: tech, body: { ...review, confirmed: false }, status: 422 });
    const { json: approval } = await call(db, path, { cookie: tech, body: review });
    await call(db, path, { cookie: owner, body: { ...review, currentPassword: ownerPassword }, status: 409 });
    assert.equal((await call(db, '/workspace', { cookie: owner })).json.alerts.some(row => row.accountReset), false);
    assert.equal((await call(db, '/auth/admin', { cookie: owner })).json.requests[0].token, undefined);
    const stored = await db.prepare("select token_hash from erp_login_recovery where kind='reset' and status='issued'").first();
    assert.notEqual(stored.token_hash, approval.token);
    db.close();
    db = openLocalDatabase(filename);
    await call(db, '/session', { cookie: oldOne });
    const payload = { kind: 'reset', token: approval.token, password: nextPassword, confirmation: nextPassword };
    const redeemed = await Promise.allSettled([1, 2].map(async () => {
      const request = new Request(origin + '/api/v1/auth/redeem', { method: 'POST', body: JSON.stringify(payload),
        headers: { origin, 'content-type': 'application/json' } });
      return (await phoneFetch(request, db)).status;
    }));
    assert.deepEqual(redeemed.map(row => row.value).sort(), [200, 404]);
    for (const cookie of [oldOne, oldTwo]) await call(db, '/session', { cookie, status: 401 });
    await login(db, '0700000003', memberPassword, { status: 401 });
    const now = (await login(db, '0700000003', nextPassword)).cookie;
    assert.equal((await call(db, '/session', { cookie: now })).json.id, beneficiary.subject);
    const second = (await login(db, '0700000003', nextPassword)).cookie;
    const sessions = (await call(db, '/auth/sessions', { cookie: now })).json;
    assert.equal(sessions.length, 2);
    assert.equal(sessions.filter(row => row.current).length, 1);
    await call(db, '/auth/logout-all', { cookie: now, body: { currentPassword: nextPassword } });
    await call(db, '/session', { cookie: now, status: 401 });
    await call(db, '/session', { cookie: second, status: 401 });
    const audit = (await call(db, '/auth/admin', { cookie: owner })).json.audit;
    assert.equal(audit.filter(row => row.action === 'password-reset').length, 1);
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('sign-in throttling shares a limit across Kenyan number variants', async () => {
  const db = openLocalDatabase();
  try {
    for (let index = 0; index < 10; index++) {
      await login(db, index % 2 ? '+254 700 000 111' : '0700000111', 'An incorrect password here', { status: 401, ip: 'fixture-one' });
    }
    await login(db, '254700000111', 'An incorrect password here', { status: 429, ip: 'fixture-two' });
    const stored = (await db.prepare('select bucket from erp_login_throttle').all()).results;
    assert.ok(stored.every(row => /^[a-f0-9]{64}$/.test(row.bucket)));
  } finally { db.close(); }
});

test('expired links, denied resets, verified phone changes and suspension enforce the latest account state', async () => {
  const db = openLocalDatabase();
  try {
    const owner = await ownerAccount(db);
    const account = await invite(db, owner, 'Staff Member', '0700000004');
    db.prepare("update erp_login_recovery set expires_at='2020-01-01' where subject=?").bind(account.subject).run();
    await call(db, '/auth/redeem', { body: { kind: 'activation', token: account.token, password: memberPassword, confirmation: memberPassword }, status: 404 });
    const path = '/auth/admin/accounts/' + account.subject;
    const { json: renewed } = await call(db, path + '/activation', { cookie: owner, body: { currentPassword: ownerPassword } });
    await activate(db, renewed.token);
    const current = (await login(db, '0700000004', memberPassword)).cookie;
    await call(db, '/auth/request-reset', { body: { phone: '0700000004' } });
    const list = (await call(db, '/auth/admin', { cookie: owner })).json.requests;
    await call(db, '/auth/admin/resets/' + list[0].id, { cookie: owner, body: { currentPassword: ownerPassword, decision: 'decline', note: 'Could not verify identity.' } });
    await call(db, '/session', { cookie: current });
    await call(db, path + '/details', { cookie: owner, body: { currentPassword: ownerPassword, action: 'change-phone', phone: '0100000005', note: 'Verified replacement contact.' } });
    await call(db, '/session', { cookie: current, status: 401 });
    await login(db, '0700000004', memberPassword, { status: 401 });
    const matched = (await login(db, '0100000005', memberPassword)).cookie;
    await call(db, path + '/details', { cookie: owner, body: { currentPassword: ownerPassword, action: 'suspend', note: 'Access ended after handover.' } });
    await call(db, '/session', { cookie: matched, status: 401 });
    await login(db, '0100000005', memberPassword, { status: 401 });
    const noReset = await call(db, '/auth/request-reset', { body: { phone: '0100000005' } });
    assert.match(noReset.json.message, /If that phone number/);
    assert.equal((await call(db, '/auth/admin', { cookie: owner })).json.requests.length, 0);
    const local = new Request('http://localhost:8788/api/v1/auth/status');
    assert.equal((await phoneFetch(local, db)).status, 200);
    assert.equal((await phoneFetch(new Request('http://rental-test.example/api/v1/auth/status'), db)).status, 503);
  } finally { db.close(); }
});
