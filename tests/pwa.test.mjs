import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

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
