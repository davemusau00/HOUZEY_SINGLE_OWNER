import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { messageNotificationRoute } from '../src/lib/message-notifications.mjs';

test('the offline worker caches the fallback and never intercepts private API requests', async () => {
  const listeners = new Map();
  const staged = [];
  const removed = [];
  const offline = new Response('Offline');
  const assets = ['houzey-demo-v1', 'household-other-app'];
  const runtime = {
    URL, Response, fetch: async () => { throw new TypeError('Network unavailable'); },
    self: {
      location: { origin: 'https://houzey.test' },
      addEventListener: (key, handler) => listeners.set(key, handler),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
    caches: {
      open: async () => ({ addAll: async urls => staged.push(...urls) }),
      keys: async () => assets,
      delete: async name => removed.push(name),
      match: async url => url === '/offline.html' ? offline : undefined,
    },
  };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), runtime);
  const run = (action, extras = {}) => new Promise(resolve => listeners.get(action)({ ...extras, waitUntil: resolve }));
  await run('install');
  await run('activate');
  assert.deepEqual(staged, ['/offline.html', '/assets/houzey-192.png']);
  assert.deepEqual(removed, ['houzey-demo-v1']);
  const tryFetch = (path, method = 'GET', mode = 'navigate') => {
    let response;
    listeners.get('fetch')({ request: { method, mode, url: 'https://houzey.test' + path }, respondWith: value => { response = value; } });
    return response;
  };
  assert.equal(await tryFetch('/?view=readings'), offline);
  assert.equal(tryFetch('/api/v1/properties'), undefined);
  assert.equal(tryFetch('/api/v1/books/anything/evidence/paid'), undefined);
  assert.equal(tryFetch('/', 'POST'), undefined);
});

test('web push uses generic lock-screen copy and opens only the app’s opaque notification link', async () => {
  const listeners = new Map();
  const shown = [];
  const opened = [];
  const target = '584ddec2-46cf-43a3-b260-cd426af086d1';
  const link = 'https://houzey.test/?notice=' + target;
  let windows = [];
  let focused = false;
  let closed = false;
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    URL,
    self: {
      location: { origin: 'https://houzey.test' },
      addEventListener: (name, handler) => listeners.set(name, handler),
      registration: { showNotification: async (title, options) => shown.push({ title, options }) },
      clients: { matchAll: async () => windows, openWindow: async url => opened.push(url) },
    },
  });
  async function run(name, event) {
    let pending;
    listeners.get(name)({ ...event, waitUntil: task => { pending = task; } });
    await pending;
  }
  await run('push', { data: { json: () => ({ alertId: 'invalid' }) } });
  await run('push', { data: { json: () => { throw new Error('Invalid JSON'); } } });
  assert.equal(shown.length, 0);
  await run('push', { data: { json: () => ({ alertId: target, body: 'private message', href: 'https://elsewhere.test' }) } });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'New HOUZEY message');
  assert.equal(shown[0].options.body, 'Open HOUZEY to view it.');
  assert.equal(shown[0].options.data.alertId, target);
  assert.equal(shown[0].options.data.href, undefined);

  const click = data => run('notificationclick', { notification: { data, close: () => { closed = true; } } });
  await click({ alertId: 'https://elsewhere.test' });
  assert.equal(opened.length, 0);
  await click(shown[0].options.data);
  assert.equal(closed, true);
  assert.deepEqual(opened, [link]);
  windows = [{ url: link, focus: async () => { focused = true; } }];
  await click(shown[0].options.data);
  assert.equal(focused, true);
  assert.deepEqual(opened, [link]);
});

test('notification links resolve only scoped workspace messages and tenant notices', () => {
  const id = 'd924b7e2-a667-4d58-80dd-85ec7129493f';
  const target = '1f5af032-e004-459e-84ef-2e4aeb28077d';
  const alerts = [{ id, target, propertyId: 'property', view: 'inbox', read: false }];
  const workspace = role => ({ alerts, properties: [{ id: 'property', role }] });
  assert.deepEqual(messageNotificationRoute(id, workspace('operator')), { view: 'messages', scope: 'property', target });
  assert.deepEqual(messageNotificationRoute(id, workspace('caretaker')), { view: 'portal', scope: 'property', tab: 'Messages', target });
  assert.equal(messageNotificationRoute(id, workspace('tenant')), null);
  assert.equal(messageNotificationRoute(id, { alerts, properties: [] }), null);
  assert.equal(messageNotificationRoute(target, workspace('operator')), null);
  alerts[0].view = 'portal';
  assert.deepEqual(messageNotificationRoute(id, workspace('tenant')), { view: 'portal', scope: 'property', target });
  alerts[0].view = 'repairs';
  const mixed = { alerts, properties: [{ id: 'property', role: 'tenant', memberships: [
    { id: 'manager-membership', role: 'manager' }, { id: 'caretaker-membership', role: 'caretaker' },
  ] }] };
  alerts[0].membership = 'caretaker-membership';
  assert.deepEqual(messageNotificationRoute(id, mixed), { view: 'portal', scope: 'property', membership: 'caretaker-membership', target, tab: 'Repairs' });
  alerts[0].view = 'inbox';
  assert.deepEqual(messageNotificationRoute(id, mixed), { view: 'portal', scope: 'property', membership: 'caretaker-membership', target, tab: 'Messages' });
  assert.equal(alerts[0].read, false);
});
