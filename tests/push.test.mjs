import assert from 'node:assert/strict';
import { randomBytes, createECDH } from 'node:crypto';
import test from 'node:test';
import { phoneFetch } from '../server/auth/http.mjs';
import { provision } from '../server/auth/store.mjs';
import { all } from '../server/db/queries.mjs';
import { openLocalDatabase } from '../server/db/sqlite.mjs';
import { dispatchPushJobs } from '../server/push/dispatch.mjs';

const origin = 'https://push-test.example';
const ownerPassword = 'Rivers through quiet markets 5';
const memberPassword = 'A lantern near Jacaranda trees';
const propertyConfig = { property: 'Push Test Court', propertyCode: 'PUSH-TEST', mode: 'owner_managed',
  owner: 'Test Owner', operator: 'Test Office', mandate: 'PUSH-TEST-01', bankAlias: 'test-bank',
  paybillAlias: 'test-paybill', feeBps: 0 };
const push = { publicKey: Buffer.concat([Buffer.from([4]), randomBytes(64)]).toString('base64url') };

async function call(db, route, { method = 'GET', body, cookie, status = 200 } = {}) {
  const headers = { ...(method !== 'GET' && { origin, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }),
    ...(cookie && { cookie }) };
  const response = await phoneFetch(new Request(origin + '/api/v1' + route, {
    method, headers, ...(body !== undefined && { body: JSON.stringify(body) }),
  }), db, undefined, { ip: '127.0.0.1', push });
  const json = await response.json();
  assert.equal(response.status, status, JSON.stringify(json));
  return { json, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

const createOwner = async db => {
  const account = await provision(db, { subject: 'push-owner', name: 'Test Owner', phone: '0700000011', authority: 'owner' });
  await call(db, '/auth/redeem', { method: 'POST', body: { kind: 'activation', token: account.token,
    password: ownerPassword, confirmation: ownerPassword } });
  return (await call(db, '/auth/login', { method: 'POST', body: { phone: '0700000011', password: ownerPassword } })).cookie;
};

const operation = async (db, property, action, input, cookie) => {
  const path = '/properties/' + property + '/operations';
  const model = (await call(db, path, { cookie })).json;
  return (await call(db, path + '/' + action, { method: 'POST', cookie, body: { version: model.version, input } })).json;
};

function subscription() {
  const curve = createECDH('prime256v1');
  curve.generateKeys();
  return { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/push-fixture-01', expirationTime: null,
    keys: { p256dh: curve.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
}

test('message push queues transactionally, sends an opaque alert ID, retries temporary failures, and drops read alerts', async () => {
  const db = openLocalDatabase();
  try {
    const owner = await createOwner(db);
    const property = (await call(db, '/properties', { method: 'POST', cookie: owner, body: propertyConfig, status: 201 })).json.id;
    const invited = (await call(db, '/auth/admin/invite', { method: 'POST', cookie: owner,
      body: { name: 'Message Recipient', phone: '0700000012', authority: 'member', currentPassword: ownerPassword }, status: 201 })).json;
    await call(db, '/auth/redeem', { method: 'POST', body: { kind: 'activation', token: invited.token,
      password: memberPassword, confirmation: memberPassword } });
    const recipient = (await call(db, '/auth/login', { method: 'POST', body: { phone: '0700000012', password: memberPassword } })).cookie;
    await operation(db, property, 'draft-grant', { subject: invited.subject, role: 'manager', name: 'Message Recipient' }, owner);
    const draft = (await call(db, '/properties/' + property + '/operations', { cookie: owner })).json.grants[0];
    await operation(db, property, 'grant-activate', { id: draft.id }, owner);

    await call(db, '/push/subscriptions', { method: 'POST', cookie: recipient, body: { ...subscription(),
      endpoint: 'https://example.com/not-a-push-endpoint' }, status: 422 });
    const device = subscription();
    await call(db, '/push/subscriptions', { method: 'POST', cookie: recipient, body: device, status: 200 });
    assert.equal((await call(db, '/push/subscriptions/status', { method: 'POST', cookie: recipient,
      body: { endpoint: device.endpoint } })).json.subscribed, true);

    await operation(db, property, 'thread-create', { to: invited.subject, title: 'Private thread title',
      body: 'Private message body must never be sent to the push service.' }, owner);
    const queued = await all(db, 'select * from erp_push_job where endpoint=?', device.endpoint);
    assert.equal(queued.length, 1);
    assert.equal(queued[0].subject, invited.subject);
    assert.equal(queued[0].view, 'inbox');
    const alertId = queued[0].alert_id;
    assert.equal((await all(db, 'select * from erp_push_delivery where alert_id=? and endpoint=?', alertId, device.endpoint))[0].status, 'queued');
    const workspaceAlert = (await call(db, '/workspace', { cookie: recipient })).json.alerts.find(row => row.id === alertId);
    assert.ok(workspaceAlert);
    assert.equal(workspaceAlert.read, false);

    let base = Date.now() + 2_000;
    const sent = [];
    const send = async (_device, id, ttl) => {
      sent.push({ payload: JSON.stringify({ alertId: id }), ttl });
      return { status: 503 };
    };
    await dispatchPushJobs(db, send, { clock: () => base });
    let pending = await all(db, 'select * from erp_push_job where alert_id=?', alertId);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].attempts, 1);
    assert.equal(pending[0].claimed_at, null);
    const retried = (await all(db, 'select * from erp_push_delivery where alert_id=? and endpoint=?', alertId, device.endpoint))[0];
    assert.equal(retried.status, 'queued');
    assert.equal(retried.provider_status, 503);
    assert.equal(retried.attempts, 1);
    assert.deepEqual(JSON.parse(sent[0].payload), { alertId });
    assert.ok(!sent[0].payload.includes('Private'));

    base += 25_000;
    await dispatchPushJobs(db, async (_device, id) => {
      sent.push({ payload: JSON.stringify({ alertId: id }) });
      return { status: 201 };
    }, { clock: () => base });
    assert.equal((await all(db, 'select * from erp_push_job where alert_id=?', alertId)).length, 0);
    const accepted = (await all(db, 'select * from erp_push_delivery where alert_id=? and endpoint=?', alertId, device.endpoint))[0];
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.provider_status, 201);
    assert.equal(JSON.parse(sent[1].payload).alertId, alertId);

    await operation(db, property, 'thread-reply', { id: queued[0].target, body: 'Reply to create the next message alert.' }, recipient);
    await operation(db, property, 'thread-reply', { id: queued[0].target, body: 'A new unread message.' }, owner);
    const next = await all(db, 'select * from erp_push_job where endpoint=?', device.endpoint);
    assert.equal(next.length, 1);
    const alert = (await call(db, '/workspace', { cookie: recipient })).json.alerts.find(row => row.id === next[0].alert_id);
    await operation(db, property, 'alert-read', { id: alert.id }, recipient);
    let unnecessarySends = 0;
    await dispatchPushJobs(db, async () => { unnecessarySends++; return { status: 201 }; }, { clock: () => base + 30_000 });
    assert.equal(unnecessarySends, 0);
    assert.equal((await all(db, 'select * from erp_push_job where endpoint=?', device.endpoint)).length, 0);
    assert.equal((await all(db, 'select status from erp_push_delivery where alert_id=?', next[0].alert_id))[0].status, 'expired');

    await call(db, '/push/subscriptions', { method: 'DELETE', cookie: recipient, body: { endpoint: device.endpoint } });
    assert.equal((await all(db, 'select * from erp_push_subscription where endpoint=?', device.endpoint)).length, 0);
  } finally { db.close(); }
});

test('a private campaign uses the existing generic push outbox and reports provider acceptance separately', async () => {
  const db = openLocalDatabase();
  try {
    const owner = await createOwner(db);
    const property = (await call(db, '/properties', { method: 'POST', cookie: owner, body: propertyConfig, status: 201 })).json.id;
    const managerInvite = (await call(db, '/auth/admin/invite', { method: 'POST', cookie: owner,
      body: { name: 'Campaign Manager', phone: '0700000022', authority: 'member', currentPassword: ownerPassword }, status: 201 })).json;
    await call(db, '/auth/redeem', { method: 'POST', body: { kind: 'activation', token: managerInvite.token,
      password: memberPassword, confirmation: memberPassword } });
    const manager = (await call(db, '/auth/login', { method: 'POST', body: { phone: '0700000022', password: memberPassword } })).cookie;
    const tenantInvite = (await call(db, '/auth/admin/invite', { method: 'POST', cookie: owner,
      body: { name: 'Campaign Tenant', phone: '0700000023', authority: 'member', currentPassword: ownerPassword }, status: 201 })).json;
    await call(db, '/auth/redeem', { method: 'POST', body: { kind: 'activation', token: tenantInvite.token,
      password: memberPassword, confirmation: memberPassword } });
    const tenant = (await call(db, '/auth/login', { method: 'POST', body: { phone: '0700000023', password: memberPassword } })).cookie;
    await operation(db, property, 'draft-grant', { subject: managerInvite.subject, role: 'manager', name: 'Campaign Manager' }, owner);
    let model = (await call(db, '/properties/' + property + '/operations', { cookie: owner })).json;
    await call(db, '/properties/' + property + '/operations/grant-activate', { method: 'POST', cookie: owner,
      body: { version: model.version, input: { id: model.grants.find(row => row.subject === managerInvite.subject).id } } });
    const unit = (await operation(db, property, 'unit-save', { code: 'PUSH-101', block: 'A', rent: 100_000 }, owner)).target;
    const tenancy = (await operation(db, property, 'lease-create', { unit, name: 'Campaign Tenant', contact: 'TEST-CONTACT-PUSH',
      reference: 'PUSHTENANT', locale: 'en', start: '2026-01-01', dueDay: 5, rent: 100_000, water: 0, deposit: 0 }, owner)).target;
    await operation(db, property, 'draft-grant', { subject: tenantInvite.subject, role: 'tenant', scope: tenancy, name: 'Campaign Tenant' }, owner);
    model = (await call(db, '/properties/' + property + '/operations', { cookie: owner })).json;
    await call(db, '/properties/' + property + '/operations/grant-activate', { method: 'POST', cookie: owner,
      body: { version: model.version, input: { id: model.grants.find(row => row.subject === tenantInvite.subject).id } } });
    const device = subscription();
    await call(db, '/push/subscriptions', { method: 'POST', cookie: tenant, body: device });
    const audience = { mode: 'all', due: 'all', block: '', floor: '', unit: '', tenancyIds: [] };
    const draft = await operation(db, property, 'campaign-draft', { template: 'announcement', locale: 'tenant', audience }, manager);
    await operation(db, property, 'campaign-preview', { id: draft.target }, manager);
    await operation(db, property, 'campaign-confirm', { id: draft.target }, manager);
    const job = (await all(db, 'select * from erp_push_job where campaign_id=?', draft.target))[0];
    assert.ok(job);
    assert.equal(job.recipient_id, tenancy);
    assert.equal(job.view, 'portal');
    assert.equal((await call(db, '/properties/' + property + '/operations', { cookie: tenant })).json.deliveries.length, 1);
    let payload;
    await dispatchPushJobs(db, async (_device, alertId) => {
      payload = JSON.stringify({ alertId });
      return { status: 201 };
    }, { clock: () => Date.now() + 2_000 });
    assert.deepEqual(JSON.parse(payload), { alertId: job.alert_id });
    const outcome = (await all(db, 'select * from erp_push_delivery where campaign_id=?', draft.target))[0];
    assert.equal(outcome.status, 'accepted');
    assert.equal(outcome.provider_status, 201);
    const detail = await call(db, '/properties/' + property + '/operations/campaigns/' + draft.target, { cookie: manager });
    assert.equal(detail.json.campaign.delivered, 1);
    assert.equal(detail.json.campaign.pushAccepted, 1);
  } finally { db.close(); }
});
