import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../dist/server/index.js';
import { openLocalDatabase } from '../server/db/sqlite.mjs';

const db = openLocalDatabase();
const origin = 'https://houzey.example';
const operator = 'smoke-operator';
const reviewer = 'smoke-reviewer';
const fetchApp = (path, options) => worker.fetch(new Request(origin + path, options), { DB: db });

async function api(path, payload, subject = operator, status = 200) {
  const headers = { 'oai-authenticated-user-id': subject };
  const response = await fetchApp('/api/v1' + path, payload === undefined ? { headers } : {
    method: 'POST', headers: { ...headers, origin, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify(payload),
  });
  assert.equal(response.status, status);
  return response.json();
}

try {
  const home = await fetchApp('/');
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /<title>HOUZEY ERP<\/title>/);
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, path]) => path);
  assert.ok(assets.some(path => path.endsWith('.js')));
  for (const path of assets) assert.equal((await fetchApp(path)).status, 200);
  const manifest = await (await fetchApp('/manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
  for (const icon of manifest.icons) assert.equal((await fetchApp(icon.src)).status, 200);
  const serviceWorker = await fetchApp('/sw.js');
  assert.equal(serviceWorker.headers.get('cache-control'), 'no-store');
  assert.match(await serviceWorker.text(), /houzey-shell-[a-f0-9]{16}/);
  assert.match(await (await fetchApp('/offline.html')).text(), /You’re offline/);
  assert.equal((await fetchApp('/demo')).status, 308);
  assert.equal((await fetchApp('/ready')).status, 200);
  assert.equal((await fetchApp('/api/v1/properties')).status, 401);
  const property = await api('/properties', {
    property: 'Acacia Court', propertyCode: 'ACACIA', mode: 'agency_managed', owner: 'Acacia beneficiary', operator: 'Acacia Property Services',
    mandate: 'demo-mandate-v1', bankAlias: 'bank-agency-demo', paybillAlias: 'paybill-demo', feeBps: 800,
  }, operator, 201);
  const detail = '/properties/' + property.id;
  let book = await api(detail + '/books', { period: '2026-06', version: property.version }, operator, 201);
  const command = (action, input, subject) => api('/books/' + book.id + '/commands/' + action, { version: book.version, input }, subject);
  book = await command('add-reviewer', { subject: reviewer });
  book = await command('rent-roll', {
    name: 'rent_roll.csv', source: 'Acacia fixture', csv: readFileSync(new URL('../docs/fixtures/rent_roll.csv', import.meta.url), 'utf8'),
  });
  const queue = await api('/work-queue', undefined, reviewer);
  assert.equal(queue[0].bookId, book.id);
  assert.equal(queue[0].section, 'rent-roll');
  book = await command('issue-bills', { confirm: true }, reviewer);
  const saved = await api(detail, undefined, reviewer);
  assert.equal(saved.register.bookId, book.id);
  assert.equal(saved.register.units[0].reference, 'HZ2047');
  assert.equal((await fetchApp('/api/pilot/books/' + book.id, { headers: { 'oai-authenticated-user-id': reviewer } })).status, 200);
  console.log('Compiled application passed asset, database, property, register, queue and compatibility checks.');
} finally {
  db.close();
}
