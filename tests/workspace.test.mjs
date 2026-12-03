import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { newBook } from '../server/books/commands.mjs';
import { settings } from '../server/books/inputs.mjs';
import { openLocalDatabase } from '../server/db/sqlite.mjs';
import { apiRequest } from '../server/http.mjs';
import { applicationFetch } from '../server/runtime.mjs';

const origin = 'https://houzey.example';
const operator = { id: 'workspace-operator' };
const reviewer = { id: 'workspace-reviewer' };
const stranger = { id: 'outside-workspace' };
const config = { property: 'Acacia Court', propertyCode: 'ACACIA', mode: 'agency_managed', owner: 'Acacia Property owner',
  operator: 'Acacia Property Services', mandate: 'demo-mandate-v1', bankAlias: 'bank-agency-demo', paybillAlias: 'paybill-demo', feeBps: 800 };
const fixture = name => ({ name, source: 'Fixture ' + name, csv: readFileSync(new URL('../docs/fixtures/' + name, import.meta.url), 'utf8') });

async function call(db, path, options = {}) {
  const { body, method = body === undefined ? 'GET' : 'POST', user = operator, code = 200, key = crypto.randomUUID() } = options;
  const response = await apiRequest(new Request(origin + '/api/v1' + path, { method, ...(body !== undefined && {
    headers: { origin, 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body),
  }) }), db, user);
  const value = await response.json();
  assert.equal(response.status, code, JSON.stringify(value).slice(0, 400));
  return value;
}

const change = (db, book, action, input, user = operator, code = 200) =>
  call(db, '/books/' + book.id + '/commands/' + action, { body: { version: book.version, input }, user, code });
const create = (db, input = config, key) => call(db, '/properties', { body: input, code: 201, key });
const firstBook = (db, property, options = {}) => call(db, '/properties/' + property.id + '/books', {
  body: { period: '2026-06', version: property.version }, code: 201, ...options,
});

test('property setup is durable, versioned and creates one first book', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'houzey-property-'));
  const file = join(dir, 'erp.sqlite');
  let db = openLocalDatabase(file);
  try {
    const key = 'stable-property-request';
    let property = await create(db, config, key);
    assert.equal((await create(db, config, key)).id, property.id);
    await call(db, '/properties', { body: { ...config, property: 'Conflicting property' }, key, code: 409 });
    assert.deepEqual(await call(db, '/properties', { user: stranger }), []);
    const path = '/properties/' + property.id;
    await call(db, path, { user: stranger, code: 404 });
    const revised = { ...config, property: 'Acacia Court Apartments' };
    property = await call(db, path, { method: 'PUT', body: { version: 0, input: revised } });
    assert.equal(property.version, 1);
    await firstBook(db, { ...property, version: 0 }, { code: 409 });
    await firstBook(db, property, { user: reviewer, code: 404 });
    const firstKey = 'stable-first-property-book';
    const [book, replay] = await Promise.all([firstBook(db, property, { key: firstKey }), firstBook(db, property, { key: firstKey })]);
    assert.equal(book.id, replay.id);
    await firstBook(db, property, { code: 409 });
    await call(db, path, { method: 'PUT', body: { version: 1, input: config }, code: 409 });
    assert.equal(book.propertyId, property.id);
    assert.equal(book.config.property, revised.property);
    db.close();
    db = openLocalDatabase(file);
    const saved = await call(db, path);
    assert.equal(saved.bookCount, 1);
    assert.equal(saved.books[0].id, book.id);
    assert.equal(saved.register, null);
  } finally { db.close(); rmSync(dir, { force: true, recursive: true }); }
});

test('a property accepts a unit register before its rent setup is complete', async () => {
  const db = openLocalDatabase();
  try {
    let property = await create(db, { ...config, mode: 'owner_managed', feeBps: 0, mandate: '', bankAlias: '', paybillAlias: '' });
    assert.equal(property.config.bankAlias, '');
    const path = '/properties/' + property.id;
    const unit = await call(db, path + '/operations/unit-save', {
      body: { version: 0, input: { code: 'A12', block: 'A', floor: 'Ground', rent: null } },
    });
    assert.equal((await call(db, path + '/operations')).units[0].id, unit.target);
    await firstBook(db, property, { code: 422 });
    property = await call(db, path, { method: 'PUT', body: { version: property.version, input: config } });
    const book = await firstBook(db, property);
    assert.equal(book.config.bankAlias, config.bankAlias);
    assert.equal((await call(db, path + '/operations')).units[0].rent, null);
  } finally { db.close(); }
});

test('the issued register and live queue follow current book grants', async () => {
  const db = openLocalDatabase();
  try {
    const property = await create(db);
    const path = '/properties/' + property.id;
    let book = await firstBook(db, property);
    assert.deepEqual((await call(db, '/work-queue')).map(task => task.section), ['rent-roll']);
    assert.deepEqual(await call(db, '/work-queue', { user: reviewer }), []);
    book = await change(db, book, 'rent-roll', fixture('rent_roll.csv'));
    assert.equal((await call(db, path)).register, null);
    assert.deepEqual(await call(db, '/work-queue'), []);
    book = await change(db, book, 'add-reviewer', { subject: reviewer.id });
    const [issue] = await call(db, '/work-queue', { user: reviewer });
    assert.equal(issue.bookId, book.id);
    assert.equal(issue.title, 'Review and issue rent bills');
    assert.equal(issue.version, book.version);
    assert.deepEqual(await call(db, '/work-queue', { user: stranger }), []);
    book = await change(db, book, 'issue-bills', { confirm: true }, reviewer);
    const read = await call(db, path, { user: reviewer });
    assert.equal(read.role, 'reviewer');
    assert.equal(read.register.file.id, book.rentFile.id);
    assert.equal(read.register.units[0].reference, 'HZ2047');
    assert.equal(read.register.units[0].contact, undefined);
    assert.deepEqual((await call(db, '/work-queue')).map(task => task.section), ['reconciliation']);
    book = await change(db, book, 'paybill', { ...fixture('paybill_statement.csv'), opening: 0, closing: 0 });
    book = await change(db, book, 'bank', { ...fixture('bank_agency.csv'), opening: 0, closing: 4_040_000 });
    book = await change(db, book, 'prepare-close', { confirm: true });
    const proceduresPath = '/books/' + book.id + '/procedures';
    const procedure = await call(db, proceduresPath, { code: 201, body: { id: crypto.randomUUID(), title: 'Verify settlement', body: 'Match both statement rows.' } });
    await call(db, proceduresPath + '/' + procedure.id, { body: { revision: procedure.revision, action: 'submit' } });
    const queue = await call(db, '/work-queue', { user: reviewer });
    assert.ok(queue.some(task => task.section === 'close' && task.bookId === book.id));
    assert.ok(queue.some(task => task.kind === 'procedure' && task.id === procedure.id));
    book = await change(db, book, 'approve-close', { confirm: true, digest: book.candidate.digest }, reviewer);
    const july = await change(db, book, 'start-next-month', { confirm: true });
    assert.equal(july.propertyId, property.id);
    const renewed = await call(db, path, { user: reviewer });
    assert.deepEqual(renewed.books.map(item => item.id), [july.id, book.id]);
    assert.equal(renewed.register.bookId, book.id);
    await change(db, july, 'remove-reviewer', { subject: reviewer.id });
    assert.deepEqual((await call(db, path, { user: reviewer })).books.map(item => item.id), [book.id]);
    book = await call(db, '/books/' + book.id);
    await change(db, book, 'remove-reviewer', { subject: reviewer.id });
    assert.deepEqual(await call(db, '/work-queue', { user: reviewer }), []);
    await call(db, path, { user: reviewer, code: 404 });
  } finally { db.close(); }
});

test('existing v0.4 book chains appear once per lineage without merging common display codes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'houzey-legacy-'));
  const file = join(dir, 'erp.sqlite');
  const legacy = new DatabaseSync(file);
  for (const migration of ['0000_pilot_books.sql', '0001_pilot_help.sql']) {
    legacy.exec(readFileSync(new URL('../drizzle/' + migration, import.meta.url), 'utf8'));
  }
  legacy.exec('PRAGMA user_version=2');
  const rootId = crypto.randomUUID();
  const nextId = crypto.randomUUID();
  const distinct = crypto.randomUUID();
  const insert = legacy.prepare('insert into pilot_book(id, created_at, state_json) values(?,?,?)');
  const member = legacy.prepare('insert into pilot_member(book_id, subject, role) values(?,?,?)');
  for (const [id, period] of [[rootId, '2026-06'], [nextId, '2026-07'], [distinct, '2026-06']]) {
    const state = newBook(settings({ ...config, period }));
    if (id === nextId) state.opening = { rootId, source: { bookId: rootId, period: '2026-06' } };
    insert.run(id, new Date().toISOString(), JSON.stringify(state));
    member.run(id, operator.id, 'owner');
  }
  member.run(nextId, reviewer.id, 'reviewer');
  legacy.close();
  const db = openLocalDatabase(file);
  try {
    const properties = await call(db, '/properties');
    assert.deepEqual(new Set(properties.map(property => property.id)), new Set([rootId, distinct]));
    const historical = await call(db, '/properties/' + rootId);
    assert.deepEqual(historical.books.map(book => book.id), [nextId, rootId]);
    assert.equal(historical.version, null);
    const assigned = await call(db, '/properties/' + rootId, { user: reviewer });
    assert.deepEqual(assigned.books.map(book => book.id), [nextId]);
    assert.equal((await call(db, '/books/' + nextId)).propertyId, rootId);
    assert.equal((await db.prepare('select count(*) as n from erp_property').first()).n, 0);
  } finally { db.close(); rmSync(dir, { force: true, recursive: true }); }
});

test('one application serves health, identity and the legacy URL redirect', async () => {
  const db = openLocalDatabase();
  const send = (path, database = db) => applicationFetch(new Request(origin + path), database);
  try {
    assert.equal((await send('/live')).status, 200);
    assert.equal((await send('/ready')).status, 200);
    assert.equal((await send('/ready', {})).status, 503);
    assert.equal((await send('/api/v1/properties')).status, 401);
    assert.equal((await send('/api/pilot/books')).status, 401);
    const redirect = await send('/demo');
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('location'), origin + '/');
    assert.equal((await send('/v1/tenant/balance')).status, 404);
  } finally { db.close(); }
});
