import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { newBook } from '../server/books/commands.mjs';
import { apiRequest } from '../server/http.mjs';
import { settings } from '../server/books/inputs.mjs';
import { openLocalDatabase } from '../server/db/sqlite.mjs';

const base = 'https://houzey.example/api/pilot';
const origin = new URL(base).origin;
const maker = { id: 'property-operator', name: 'Property operator' };
const reviewer = { id: 'finance-reviewer', name: 'Finance reviewer' };
const outsider = { id: 'other-operator', name: 'Other operator' };
const fixture = filename => readFileSync(new URL('../docs/fixtures/' + filename, import.meta.url), 'utf8');
const exampleRoll = { name: 'rent_roll.csv', csv: fixture('rent_roll.csv'), source: 'Acacia rent roll' };
const examplePayBill = { name: 'paybill_statement.csv', csv: fixture('paybill_statement.csv'), source: 'PayBill June', opening: 0, closing: 0 };
const exampleBank = agency => ({ name: agency ? 'bank_agency.csv' : 'bank_owner.csv', csv: fixture(agency ? 'bank_agency.csv' : 'bank_owner.csv'),
  source: 'Bank June', opening: 0, closing: agency ? 4_040_000 : 4_200_000 });
const config = agency => ({ property: 'Acacia Court', propertyCode: 'ACACIA', period: '2026-06', operator: 'Acacia Management',
  owner: 'Acacia Court owner', mode: agency ? 'agency_managed' : 'owner_managed', mandate: 'demo-mandate-v1',
  feeBps: agency ? 800 : 0, bankAlias: agency ? 'bank-agency-demo' : 'bank-owner-demo', paybillAlias: 'paybill-demo' });

function call(db, route, user = maker, body, key = crypto.randomUUID(), requestOrigin = origin) {
  return apiRequest(new Request(base + route, body === undefined ? {} : {
    method: 'POST', headers: { origin: requestOrigin, 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body),
  }), db, user);
}

async function asJson(promise, code = 200) {
  const response = await promise;
  const result = await response.json();
  assert.equal(response.status, code, JSON.stringify(result).slice(0, 400));
  return result;
}

const command = (db, book, action, input = {}, user = maker, code = 200, key) =>
  asJson(call(db, '/books/' + book.id + '/commands/' + action, user, { version: book.version, input }, key), code);

function fixtureBook(db, agency = false) {
  return asJson(call(db, '/books', maker, config(agency)), 201);
}

async function stageEvidence(db, book, accountApprover, agency = false) {
  const roll = await command(db, book, 'rent-roll', exampleRoll);
  const issued = await command(db, roll, 'issue-bills', { confirm: true }, accountApprover);
  const onlyPayBill = await command(db, issued, 'paybill', examplePayBill);
  const settlement = onlyPayBill.proof.blockers.findIndex(message => message.includes('Settlement'));
  assert.equal(onlyPayBill.blockerCodes[settlement], 'settlement-mismatch');
  assert.ok(onlyPayBill.blockerCodes.includes('missing-statement'));
  return command(db, onlyPayBill, 'bank', exampleBank(agency));
}

const emptyPayBill = { ...examplePayBill, csv: examplePayBill.csv.split('\n', 1)[0] + '\n' };
const bankHeader = fixture('bank_agency.csv').split('\n', 1)[0] + '\n';
const stageBank = (db, book, csv, opening, closing, status = 200) =>
  command(db, book, 'bank', { name: 'bank.csv', source: 'Bank statement ' + book.config.period, csv, opening, closing }, maker, status);

async function issueForMonth(db, book, approver = maker, rentFile = exampleRoll) {
  const staged = await command(db, book, 'rent-roll', rentFile);
  return command(db, staged, 'issue-bills', { confirm: true }, approver);
}

async function approveMonth(db, book, approver = maker) {
  const staged = await command(db, book, 'prepare-close', { confirm: true });
  return command(db, staged, 'approve-close', { digest: staged.candidate.digest, confirm: true }, approver);
}

test('owner book replays the supplied statements, persists original evidence and can be recovered after restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'houzey-working-test-'));
  const filename = join(dir, 'db.sqlite');
  let db = openLocalDatabase(filename);
  try {
    await asJson(call(db, '/session', null), 401);
    const book = await fixtureBook(db);
    assert.equal(book.role, 'owner');
    const initial = await stageEvidence(db, book, maker);
    assert.equal(initial.proof.blockers.length, 0);
    const prepared = await command(db, initial, 'prepare-close', { confirm: true });
    await command(db, prepared, 'approve-close', { confirm: true, digest: 'stale' }, maker, 409);
    const closed = await command(db, prepared, 'approve-close', { confirm: true, digest: prepared.candidate.digest });
    assert.deepEqual(closed.proof.totals, { billed: 2_140_000, due: 0, received: 4_400_000, rent: 2_000_000, water: 140_000,
      deposit: 2_000_000, credit: 260_000, protected: 2_400_000, bank: 4_200_000, paybill: 0,
      fee: 0, feePaid: 0, feeOutstanding: 0, repairs: 200_000, available: 1_800_000 });
    assert.ok(closed.proof.cash.every(row => row.difference === 0));
    assert.equal(closed.proof.receipts.length, 3);
    assert.equal(closed.proof.receipts.find(receipt => receipt.key === 'DEMO-6K-0001').credit, 260_000);
    await command(db, closed, 'bank', exampleBank(false), maker, 409);
    db.close();
    db = openLocalDatabase(filename);
    const path = '/books/' + book.id;
    const persisted = await asJson(call(db, path));
    assert.equal(persisted.close.digest, closed.close.digest);
    assert.deepEqual(persisted.proof.journal, closed.proof.journal);
    const download = path + '/evidence/' + persisted.statements.bank.id;
    assert.equal(await (await call(db, download)).text(), exampleBank(false).csv);
    await asJson(call(db, download, outsider), 404);
    await asJson(call(db, path, outsider), 404);
    assert.deepEqual(await asJson(call(db, '/books', outsider)), []);
    assert.throws(() => db.prepare('delete from pilot_event').bind().run(), /immutable/);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('agency separation, June approved balances and July bank evidence are recorded independently', async () => {
  const db = openLocalDatabase();
  try {
    let book = await fixtureBook(db, true);
    book = await command(db, book, 'rent-roll', exampleRoll);
    await command(db, book, 'issue-bills', { confirm: true }, maker, 403);
    await command(db, book, 'issue-bills', { confirm: true }, reviewer, 404);
    book = await command(db, book, 'add-reviewer', { subject: reviewer.id });
    book = await command(db, book, 'issue-bills', { confirm: true }, reviewer);
    await command(db, book, 'bank', exampleBank(true), reviewer, 403);
    book = await command(db, book, 'bank', exampleBank(true));
    book = await command(db, book, 'paybill', examplePayBill);
    assert.equal(book.proof.totals.bank, 4_040_000);
    assert.equal(book.proof.totals.available, 1_640_000);
    assert.equal(book.proof.totals.protected, 2_400_000);
    assert.equal(book.proof.totals.fee, 160_000);
    book = await command(db, book, 'prepare-close', { confirm: true });
    const approval = { digest: book.candidate.digest, confirm: true };
    await command(db, book, 'approve-close', approval, maker, 403);
    book = await command(db, book, 'approve-close', approval, reviewer);
    await command(db, book, 'confirm-payout', { key: 'DEMO-BANK-PAYOUT', confirm: true }, maker, 403);
    const snapshot = book.close;
    const posted = await command(db, book, 'confirm-payout', { key: 'DEMO-BANK-PAYOUT', confirm: true }, reviewer);
    assert.equal(posted.payout.amount, 1_640_000);
    assert.equal(posted.payout.date, '2026-07-03');
    assert.equal(posted.payout.cashAfter, 2_400_000);
    assert.deepEqual(posted.close, snapshot);
    await command(db, posted, 'confirm-payout', { key: 'DEMO-BANK-PAYOUT', confirm: true }, reviewer, 409);
    await command(db, posted, 'remove-reviewer', { subject: reviewer.id });
    await asJson(call(db, '/books/' + book.id, reviewer), 404);
  } finally { db.close(); }
});

test('retries and concurrent edits preserve exactly one accepted revision', async () => {
  const db = openLocalDatabase();
  try {
    const key = 'stable-first-create';
    const [first, same] = await Promise.all([
      asJson(call(db, '/books', maker, config(false), key), 201),
      asJson(call(db, '/books', maker, config(false), key), 201),
    ]);
    assert.equal(same.id, first.id);
    await asJson(call(db, '/books', maker, config(true), key), 409);
    const path = '/books/' + first.id + '/commands/rent-roll';
    const replies = await Promise.all([
      call(db, path, maker, { version: 0, input: exampleRoll }),
      call(db, path, maker, { version: 0, input: { ...exampleRoll, source: 'Parallel source' } }),
    ]);
    assert.deepEqual(replies.map(reply => reply.status).sort(), [200, 409]);
    const loaded = await asJson(call(db, '/books/' + first.id));
    const actionKey = 'stable-issue-command';
    const [issued, retry] = await Promise.all([
      command(db, loaded, 'issue-bills', { confirm: true }, maker, 200, actionKey),
      command(db, loaded, 'issue-bills', { confirm: true }, maker, 200, actionKey),
    ]);
    assert.equal(retry.version, 2);
    assert.equal(issued.issued.bills.length, 1);
    assert.equal(retry.audit.filter(entry => entry.action === 'issue-bills').length, 1);
  } finally { db.close(); }
});

test('invalid files stay out of the ledger, overlapping rows deduplicate, and wrong references need a sourced assignment', async () => {
  const db = openLocalDatabase();
  try {
    let book = await fixtureBook(db);
    const roll = exampleRoll.csv.replace('2026-06-01', '2026-06-11');
    assert.match((await command(db, book, 'rent-roll', { ...exampleRoll, csv: roll }, maker, 422)).error, /Line 2.*whole reporting month/);
    book = await command(db, book, 'rent-roll', exampleRoll);
    book = await command(db, book, 'issue-bills', { confirm: true });
    await command(db, book, 'bank', { ...exampleBank(false), opening: 1 }, maker, 422);
    await command(db, book, 'bank', { ...exampleBank(false), csv: exampleBank(false).csv.replace('bank-owner-demo', 'bank-other') }, maker, 422);
    const disputed = examplePayBill.csv.replace('DEMO-6K-0001,HZ2047', 'DEMO-6K-0001,WRONG');
    const duplicate = disputed.trim().split('\n').find(line => line.includes('DEMO-6K-0001'));
    const bad = { ...examplePayBill, csv: disputed + duplicate.replace('600000', '610000') + '\n' };
    await command(db, book, 'paybill', bad, maker, 422);
    book = await command(db, book, 'paybill', { ...examplePayBill, csv: disputed + duplicate + '\n' });
    assert.equal(book.statements.paybill.duplicates.length, 1);
    book = await command(db, book, 'bank', { ...exampleBank(false), closing: 4_199_999 });
    assert.ok(book.proof.blockers.some(message => message.includes('external closing balance')));
    await command(db, book, 'prepare-close', { confirm: true }, maker, 422);
    book = await command(db, book, 'assign-payment', { key: 'DEMO-6K-0001', rail: 'paybill', reference: 'HZ2047', reason: 'Verified lease and statement proof' });
    book = await command(db, book, 'bank', exampleBank(false));
    assert.deepEqual(book.proof.blockers, []);
    assert.equal(book.proof.receipts.length, 3);
    assert.equal(book.proof.receipts.find(receipt => receipt.key === 'DEMO-6K-0001').assignment.reference, 'HZ2047');
    const returned = await command(db, book, 'prepare-close', { confirm: true });
    await command(db, returned, 'bank', exampleBank(false), maker, 409);
    assert.equal((await command(db, returned, 'return-close')).stage, 'issued');
  } finally { db.close(); }
});

test('mutations require a signed-in origin and valid idempotency keys', async () => {
  const db = openLocalDatabase();
  try {
    await asJson(call(db, '/books', null, config(false)), 401);
    await asJson(call(db, '/books', maker, config(false), 'random-request-key', 'https://other.example'), 403);
    await asJson(call(db, '/books', maker, config(false), 'short'), 400);
    assert.deepEqual(await asJson(call(db, '/books')), []);
  } finally { db.close(); }
});

test('an owner can run a different month with direct bank rent and no PayBill movements', async () => {
  const db = openLocalDatabase();
  try {
    const newConfig = { ...config(false), period: '2026-09', property: 'Pine Lane', propertyCode: 'PINE', bankAlias: 'pine-bank', paybillAlias: 'pine-paybill' };
    let book = await asJson(call(db, '/books', maker, newConfig), 201);
    const roll = exampleRoll.csv.replace('ACACIA', 'PINE').replace('HZ2047', 'PIN-01').replace('2000000,140000,2000000', '1850025,0,1850025');
    const header = 'account_alias,value_date,transaction_key,reference,event_type,currency,amount_minor,transfer_id\n';
    book = await command(db, book, 'rent-roll', { ...exampleRoll, csv: roll });
    book = await command(db, book, 'issue-bills', { confirm: true });
    book = await command(db, book, 'paybill', { ...examplePayBill, csv: header });
    book = await command(db, book, 'bank', { ...exampleBank(false), closing: 1_200_011,
      csv: header + 'pine-bank,2026-09-04,TX01,PIN-01,credit,KES,1200011,\n' });
    assert.deepEqual(book.proof.blockers, []);
    assert.equal(book.proof.totals.due, 650_014);
    assert.equal(book.proof.totals.available, 1_200_011);
    assert.equal(book.issued.bills[0].due, '2026-09-05');
  } finally { db.close(); }
});

test('a version-one database upgrades in place and learning survives a restart per signed-in account', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'houzey-help-test-'));
  const filename = join(dir, 'db.sqlite');
  const old = new DatabaseSync(filename);
  const book = crypto.randomUUID();
  const now = new Date().toISOString();
  old.exec(readFileSync(new URL('../drizzle/0000_pilot_books.sql', import.meta.url), 'utf8'));
  old.exec('PRAGMA user_version=1');
  old.prepare('insert into pilot_book(id, created_at, version, state_json) values(?,?,0,?)')
    .run(book, now, JSON.stringify(newBook(settings(config(false)))));
  old.prepare("insert into pilot_member(book_id, subject, role) values(?,?,'owner')").run(book, maker.id);
  old.close();
  let db = openLocalDatabase(filename);
  try {
    assert.equal((await asJson(call(db, '/books/' + book))).config.property, 'Acacia Court');
    const learn = (key, action, position, version = 1) => asJson(call(db, '/learning', maker, { key, version, action, position }));
    assert.deepEqual(await asJson(call(db, '/learning')), []);
    await asJson(call(db, '/learning', null), 401);
    await asJson(call(db, '/learning', maker, { key: 'orientation', version: 0, action: 'advance', position: 1 }), 409);
    await asJson(call(db, '/learning', maker, { key: 'orientation', version: 1, action: 'complete', position: 1 }), 400);
    await learn('orientation', 'advance', 1);
    const paused = await learn('orientation', 'postpone', 0);
    assert.equal(paused.position, 1);
    assert.ok(Date.parse(paused.snoozedUntil) > Date.now());
    await learn('reconcile-paybill', 'complete', 0);
    await learn('reviewer-tour', 'advance', 2);
    db.close();
    db = openLocalDatabase(filename);
    const saved = await asJson(call(db, '/learning'));
    assert.deepEqual(saved.find(row => row.key === 'orientation'), paused);
    assert.equal(saved.find(row => row.key === 'reconcile-paybill').completed, true);
    assert.equal(saved.find(row => row.key === 'reviewer-tour').position, 2);
    assert.deepEqual(await asJson(call(db, '/learning', outsider)), []);
    assert.equal((await learn('orientation', 'complete', 2)).snoozedUntil, null);
    const stale = await learn('orientation', 'postpone', 0);
    assert.equal(stale.completed, true);
    assert.equal(stale.snoozedUntil, null);
    assert.equal((await asJson(call(db, '/books/' + book))).version, 0);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('agency procedures use independent review, preserve the last publication, and respect grant revocation', async () => {
  const db = openLocalDatabase();
  try {
    const ownerBook = await fixtureBook(db);
    let agency = await fixtureBook(db, true);
    const path = '/books/' + agency.id + '/procedures';
    const input = { id: crypto.randomUUID(), title: 'Cash collection handoff', body: 'Compare both source balances.\nSend the book to review.' };
    const update = (item, action, user = maker, fields = {}, code = 200) =>
      asJson(call(db, path + '/' + item.id, user, { revision: item.revision, action, ...fields }), code);
    await asJson(call(db, '/books/' + ownerBook.id + '/procedures'), 404);
    await asJson(call(db, path, outsider), 404);
    agency = await command(db, agency, 'add-reviewer', { subject: reviewer.id });
    await asJson(call(db, path, reviewer, input), 403);
    const draft = await asJson(call(db, path, maker, input), 201);
    assert.deepEqual(await asJson(call(db, path, maker, input), 201), draft);
    await asJson(call(db, path, maker, { ...input, body: 'Different text' }), 409);
    assert.equal(draft.publication, null);
    const submitted = await update(draft, 'submit');
    await update(submitted, 'publish', maker, {}, 403);
    await update(submitted, 'return', reviewer, {}, 422);
    await update(draft, 'publish', reviewer, {}, 409);
    const returned = await update(submitted, 'return', reviewer, { note: 'Name the review control.' });
    assert.equal(returned.reviewNote, 'Name the review control.');
    const saved = await update(returned, 'save', maker, { title: input.title, body: 'Compare both sources and the protected-cash tie.' });
    const ready = await update(saved, 'submit');
    const race = await Promise.all([reviewer, reviewer].map(user => call(db, path + '/' + draft.id, user, { revision: ready.revision, action: 'publish' })));
    assert.deepEqual(race.map(reply => reply.status).sort(), [200, 409]);
    const published = await race.find(reply => reply.ok).json();
    assert.equal(published.status, 'published');
    const revision = await update(published, 'revise');
    const changed = await update(revision, 'save', maker, { title: 'Cash and PayBill handoff', body: 'Trace both components of each PayBill settlement.' });
    assert.deepEqual(changed.publication, published.publication);
    const republished = await update(await update(changed, 'submit'), 'publish', reviewer);
    assert.equal(republished.publication.title, changed.title);
    const copy = await asJson(call(db, '/books/' + agency.id));
    assert.equal(copy.version, agency.version);
    assert.equal(copy.audit.length, 2);
    await command(db, agency, 'remove-reviewer', { subject: reviewer.id });
    await asJson(call(db, path, reviewer), 404);
    await update(republished, 'publish', reviewer, {}, 404);
  } finally { db.close(); }
});

test('search returns only records in current memberships and only approved receipts', async () => {
  const db = openLocalDatabase();
  try {
    const hidden = await asJson(call(db, '/books', outsider, config(false)), 201);
    let book = await fixtureBook(db, true);
    book = await command(db, book, 'add-reviewer', { subject: reviewer.id });
    const search = (query, user = reviewer, code = 200) => asJson(call(db, '/search?' + new URLSearchParams({ q: query }), user), code);
    const byProperty = await search('aCaCiA CoURt');
    assert.deepEqual(byProperty.results.map(row => row.bookId), [book.id]);
    assert.deepEqual((await search('Acacia Court', outsider)).results.map(row => row.bookId), [hidden.id]);
    await search('Acacia', null, 401);
    await search('a', reviewer, 400);
    assert.deepEqual((await search('%%')).results, []);
    book = await stageEvidence(db, book, reviewer, true);
    assert.deepEqual((await search(book.issued.bills[0].id)).results.map(row => row.kind), ['bill']);
    assert.deepEqual((await search('DEMO-6K-0001')).results, []);
    book = await command(db, book, 'prepare-close', { confirm: true });
    assert.deepEqual((await search('DEMO-6K-0001')).results, []);
    book = await command(db, book, 'approve-close', { confirm: true, digest: book.candidate.digest }, reviewer);
    const receipt = (await search('DEMO-6K-0001')).results[0];
    assert.equal(receipt.kind, 'receipt');
    assert.equal(receipt.bookId, book.id);
    assert.deepEqual((await search('DEMO-6K-0001', outsider)).results, []);
    const source = (await search('bank_agency.csv')).results[0];
    assert.equal(source.kind, 'evidence');
    assert.equal(source.id, book.statements.bank.id);
    assert.equal(Object.hasOwn(source, 'contents'), false);
    await command(db, book, 'remove-reviewer', { subject: reviewer.id });
    assert.deepEqual((await search('Acacia')).results, []);
    await asJson(call(db, '/books/' + book.id + '/evidence/' + source.id, reviewer), 404);
  } finally { db.close(); }
});

test('Acacia June to July opens once and reconciles the confirmed bank remittance exactly once', async () => {
  const db = openLocalDatabase();
  const confirm = { confirm: true };
  try {
    let june = await fixtureBook(db, true);
    await command(db, june, 'start-next-month', confirm, maker, 409);
    june = await command(db, june, 'add-reviewer', { subject: reviewer.id });
    june = await approveMonth(db, await stageEvidence(db, june, reviewer, true), reviewer);
    june = await command(db, june, 'confirm-payout', { ...confirm, key: 'DEMO-BANK-PAYOUT' }, reviewer);
    const immutable = june.close;
    await command(db, june, 'start-next-month', confirm, reviewer, 403);
    await command(db, june, 'start-next-month', {}, maker, 422);
    const key = 'acacia-month-rollover';
    const opens = await Promise.all([
      command(db, june, 'start-next-month', confirm, maker, 200, key),
      command(db, june, 'start-next-month', confirm, maker, 200, 'different-rollover-client'),
    ]);
    let july = opens[0];
    assert.equal(opens[1].id, july.id);
    assert.equal((await command(db, june, 'start-next-month', confirm, maker, 200, key)).id, july.id);
    assert.equal((await command(db, june, 'start-next-month', confirm)).id, july.id);
    assert.equal((await asJson(call(db, '/books'))).length, 2);
    const previous = await asJson(call(db, '/books/' + june.id));
    assert.deepEqual(previous.close, immutable);
    assert.deepEqual(previous.payout, june.payout);
    assert.equal(previous.audit.filter(row => row.action === 'start-next-month').length, 1);
    assert.equal(previous.successor.id, july.id);
    assert.equal(july.audit[0].action, 'open-next-month');
    assert.equal(july.config.period, '2026-07');
    assert.deepEqual(july.opening.cash, { bank: 4_040_000, paybill: 0 });
    assert.equal(july.opening.available, 1_640_000);
    assert.equal(july.opening.waterHeld, 140_000);
    assert.deepEqual(july.opening.holds.map(row => [row.deposit, row.credit]), [[2_000_000, 260_000]]);
    assert.deepEqual(july.opening.arrears, []);
    assert.equal(july.opening.source.digest, june.close.digest);
    assert.equal(july.opening.payouts[0].evidence.id, june.payout.evidence.id);
    assert.equal((await asJson(call(db, '/books/' + july.id, reviewer))).role, 'reviewer');
    await asJson(call(db, '/books/' + july.id, outsider), 404);
    await asJson(call(db, '/books/' + june.id + '/evidence/' + june.payout.evidence.id, outsider), 404);
    july = await issueForMonth(db, july, reviewer);
    july = await command(db, july, 'paybill', emptyPayBill);
    const csv = fixture('bank_july_agency.csv');
    await stageBank(db, july, csv, 0, 2_400_000, 422);
    july = await stageBank(db, july, bankHeader, 4_040_000, 4_040_000);
    assert.ok(july.blockerCodes.includes('payout-evidence'));
    await command(db, july, 'prepare-close', confirm, maker, 422);
    july = await stageBank(db, july, csv.replace('OS-2606-0042', 'WRONG'), 4_040_000, 2_400_000);
    assert.match(july.proof.blockers.join(' '), /differs from the confirmed/);
    july = await stageBank(db, july, csv + csv.split('\n')[1] + '\n', 4_040_000, 2_400_000);
    july = await approveMonth(db, july, reviewer);
    assert.equal(july.statements.bank.duplicates.length, 1);
    assert.ok(july.proof.cash.every(row => row.difference === 0));
    assert.equal(july.proof.totals.bank, 2_400_000);
    assert.equal(july.proof.totals.available, 0);
    assert.equal(july.proof.totals.protected, 2_400_000);
    assert.equal(july.proof.totals.due, 2_140_000);
    assert.equal(july.proof.receipts.length, 0);
    assert.deepEqual(july.proof.remittances.map(row => [row.key, row.amount]), [['DEMO-BANK-PAYOUT', 1_640_000]]);
    const postings = july.proof.journal.filter(row => row.label === 'External owner remittance');
    assert.deepEqual(postings.map(row => [row.date, row.debit, row.credit, row.amount]), [['2026-07-03', 'owner_payable', 'bank_cash', 1_640_000]]);
    assert.deepEqual(postings[0].references.map(row => row.id), [july.statements.bank.id, june.payout.evidence.id]);
    assert.equal(july.close.snapshot.opening.source.digest, immutable.digest);
    assert.ok(july.proof.journal.some(row => row.label === 'Opening bank cash' && row.references[0].digest === immutable.digest));
    assert.deepEqual((await asJson(call(db, '/books/' + june.id))).close, immutable);

    let august = await command(db, july, 'start-next-month', confirm);
    assert.deepEqual(august.opening.payouts, []);
    assert.equal(august.opening.available, 0);
    assert.equal(august.opening.cash.bank, 2_400_000);
    august = await issueForMonth(db, august, reviewer);
    const repeated = await stageBank(db, august, csv.replace('2026-07-03', '2026-08-03'), 2_400_000, 760_000, 409);
    assert.match(repeated.error, /already posted in an earlier month/);
    const current = await asJson(call(db, '/books/' + july.id));
    await command(db, current, 'remove-reviewer', { subject: reviewer.id });
    await asJson(call(db, '/books/' + july.id, reviewer), 404);
    assert.equal((await asJson(call(db, '/books/' + june.id, reviewer))).role, 'reviewer');
  } finally { db.close(); }
});

test('arrears retain the original bill and tenancy and new cash clears the oldest bill first', async () => {
  const db = openLocalDatabase();
  try {
    let june = await issueForMonth(db, await fixtureBook(db));
    june = await stageBank(db, june, bankHeader + 'bank-owner-demo,2026-06-05,HALF-RENT,HZ2047,credit,KES,1000000,\n', 0, 1_000_000);
    june = await approveMonth(db, await command(db, june, 'paybill', emptyPayBill));
    let july = await command(db, june, 'start-next-month', { confirm: true });
    assert.deepEqual(july.opening.arrears.map(row => [row.id, row.tenancy, row.rent, row.water]),
      [[june.issued.bills[0].id, 'demo-lease-b04', 1_000_000, 140_000]]);
    july = await issueForMonth(db, july);
    july = await stageBank(db, july, bankHeader + 'bank-owner-demo,2026-07-05,JULY-RENT,HZ2047,credit,KES,1240000,\n', 1_000_000, 2_240_000);
    july = await approveMonth(db, await command(db, july, 'paybill', emptyPayBill));
    assert.deepEqual(july.proof.receipts[0].allocations, [
      { bill: june.issued.bills[0].id, rent: 1_000_000, water: 140_000 },
      { bill: july.issued.bills[0].id, rent: 100_000, water: 0 },
    ]);
    assert.deepEqual(july.proof.outstandingBills.map(row => row.id), [july.issued.bills[0].id]);
    assert.equal(july.proof.totals.due, 2_040_000);
    assert.equal(july.proof.totals.waterHeld, 140_000);
    assert.equal(july.proof.totals.available, 2_100_000);
    assert.equal((await asJson(call(db, '/books/' + june.id))).proof.totals.due, 1_140_000);

    const vacant = exampleRoll.csv.split('\n', 1)[0] + '\ndemo-unit-b04,,ACACIA,MAIN,B04,vacant,,,,,,KES,2000000,,,,,\n';
    let august = await command(db, july, 'start-next-month', { confirm: true });
    august = await issueForMonth(db, august, maker, { ...exampleRoll, csv: vacant });
    assert.equal(august.issued.bills.length, 0);
    august = await stageBank(db, august, bankHeader + 'bank-owner-demo,2026-08-01,AUGUST-ARREARS,HZ2047,credit,KES,2040000,\n', 2_240_000, 4_280_000);
    august = await approveMonth(db, await command(db, august, 'paybill', emptyPayBill));
    assert.equal(august.proof.totals.due, 0);
    assert.equal(august.proof.receipts[0].bill, july.issued.bills[0].id);
  } finally { db.close(); }
});

test('open fees and a late confirmed payout carry through the correct month', async () => {
  const db = openLocalDatabase();
  try {
    let june = await fixtureBook(db, true);
    june = await command(db, june, 'add-reviewer', { subject: reviewer.id });
    june = await issueForMonth(db, june, reviewer);
    june = await command(db, june, 'paybill', examplePayBill);
    const late = fixture('bank_july_agency.csv').replace('2026-07-03', '2026-08-03');
    const juneBank = exampleBank(true).csv.split('\n').filter(line => !line.includes('DEMO-BANK-FEE') && !line.includes('DEMO-BANK-PAYOUT')).join('\n');
    june = await approveMonth(db, await stageBank(db, june, juneBank, 0, 4_200_000), reviewer);
    june = await command(db, june, 'confirm-payout', { confirm: true, key: 'DEMO-BANK-PAYOUT',
      upload: { name: 'payout.csv', source: 'August bank confirmation', csv: late } }, reviewer);
    let july = await command(db, june, 'start-next-month', { confirm: true });
    assert.equal(july.opening.feeOutstanding, 160_000);
    july = await issueForMonth(db, july, reviewer);
    july = await command(db, july, 'paybill', emptyPayBill);
    const fee = bankHeader + 'bank-agency-demo,2026-07-02,JUNE-FEE,ACACIA,agency_fee_debit,KES,-160000,\n';
    july = await stageBank(db, july, fee + 'bank-agency-demo,2026-07-03,EARLY-PAYOUT,ACACIA,owner_payout_debit,KES,-1640000,\n', 4_200_000, 2_400_000);
    assert.ok(july.blockerCodes.includes('payout-approval'));
    july = await approveMonth(db, await stageBank(db, july, fee, 4_200_000, 4_040_000), reviewer);
    assert.equal(july.proof.totals.fee, 0);
    assert.equal(july.proof.totals.feeOutstanding, 0);
    assert.deepEqual(july.proof.remittances, []);
    assert.equal(july.proof.pendingPayouts[0].bookId, june.id);
    let august = await command(db, july, 'start-next-month', { confirm: true });
    assert.equal(august.opening.payouts[0].sourceHash, june.payout.sourceHash);
    august = await issueForMonth(db, august, reviewer);
    august = await command(db, august, 'paybill', emptyPayBill);
    august = await approveMonth(db, await stageBank(db, august, late, 4_040_000, 2_400_000), reviewer);
    assert.equal(august.proof.remittances[0].confirmedIn, june.id);
    assert.equal(august.proof.totals.available, 0);
  } finally { db.close(); }
});

test('a reused collection reference waits for a verified tenancy assignment', async () => {
  const db = openLocalDatabase();
  try {
    let june = await issueForMonth(db, await fixtureBook(db));
    june = await stageBank(db, june, bankHeader, 0, 0);
    june = await approveMonth(db, await command(db, june, 'paybill', emptyPayBill));
    let july = await command(db, june, 'start-next-month', { confirm: true });
    const roll = exampleRoll.csv.replace('demo-lease-b04', 'new-lease-b04').replace('2026-06-01', '2026-07-01');
    july = await issueForMonth(db, july, maker, { ...exampleRoll, csv: roll });
    july = await command(db, july, 'paybill', emptyPayBill);
    july = await stageBank(db, july, bankHeader + 'bank-owner-demo,2026-07-05,LATE-PAYMENT,HZ2047,credit,KES,1000000,\n', 0, 1_000_000);
    assert.ok(july.blockerCodes.includes('tenancy-reference'));
    const assignment = { rail: 'bank', key: 'LATE-PAYMENT', reference: 'HZ2047', reason: 'Verified payment against the earlier lease' };
    await command(db, july, 'assign-payment', assignment, maker, 422);
    july = await command(db, july, 'assign-payment', { ...assignment, tenancy: 'demo-lease-b04' });
    july = await approveMonth(db, july);
    assert.equal(july.proof.receipts[0].bill, june.issued.bills[0].id);
    assert.equal(july.proof.bills[0].balance, 2_140_000);
    assert.equal(july.proof.outstandingBills.find(row => row.id === june.issued.bills[0].id).rent, 1_000_000);
  } finally { db.close(); }
});

test('an unconfirmed prior owner payable can be reviewed against the successor bank debit', async () => {
  const db = openLocalDatabase();
  try {
    let june = await fixtureBook(db, true);
    june = await command(db, june, 'add-reviewer', { subject: reviewer.id });
    june = await approveMonth(db, await stageEvidence(db, june, reviewer, true), reviewer);
    let july = await command(db, june, 'start-next-month', { confirm: true });
    assert.deepEqual(july.opening.payouts, []);
    const previous = await asJson(call(db, '/books/' + june.id));
    await command(db, previous, 'confirm-payout', { key: 'DEMO-BANK-PAYOUT', confirm: true }, reviewer, 409);
    july = await issueForMonth(db, july, reviewer);
    july = await command(db, july, 'paybill', emptyPayBill);
    july = await stageBank(db, july, fixture('bank_july_agency.csv'), 4_040_000, 2_400_000);
    const candidate = await command(db, july, 'prepare-close', { confirm: true });
    await command(db, candidate, 'approve-close', { confirm: true, digest: candidate.candidate.digest }, maker, 403);
    july = await command(db, candidate, 'approve-close', { confirm: true, digest: candidate.candidate.digest }, reviewer);
    assert.equal(july.proof.remittances[0].amount, 1_640_000);
    assert.equal(july.proof.totals.available, 0);
  } finally { db.close(); }
});
