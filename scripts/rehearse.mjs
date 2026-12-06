import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import worker, { serveAssets } from '../dist/server/index.js';
import { nodeHandler } from '../server/node.mjs';
import { openLocalDatabase } from '../server/db/sqlite.mjs';
import { todayInKenya } from '../shared/operations.mjs';
import { phoneFetch } from '../server/auth/http.mjs';
import { makeToken, provision, sessionAccount } from '../server/auth/store.mjs';

const accounts = [
  ['local-operator', 'Agency operator', 'Properties, Settings and month-end preparation'],
  ['acacia-manager', 'Property manager', 'Repairs, field notes and expenses'],
  ['acacia-preparer', 'Finance preparer', 'Bill drafts, collections and finance evidence'],
  ['acacia-reviewer', 'Finance reviewer', 'Independent approvals and published procedures'],
  ['acacia-desk', 'Front desk', 'Tenancies, document printing and payment evidence'],
  ['acacia-tenant', 'Tenant', 'Balance, payment history and help in two languages'],
  ['acacia-owner', 'Property owner', 'Approved statements and remittances'],
  ['acacia-delegate', 'Delegated owner', 'Approved statements for the assigned property'],
  ['acacia-caretaker', 'Caretaker', 'Assigned units, repair work and offline drafts'],
];
const firstPort = Number(process.env.HOUZEY_REHEARSAL_PORT ?? 8790);
if (!Number.isInteger(firstPort) || firstPort < 1024 || firstPort + accounts.length > 65_536) {
  throw new Error('Choose a HOUZEY_REHEARSAL_PORT with room for nine loopback ports.');
}

const db = openLocalDatabase();
const owner = accounts[0][0];
const reviewer = accounts[3][0];
const origin = 'http://127.0.0.1:' + firstPort;
const servers = [];
const usePhone = process.argv.includes('--phone');
const fixture = name => ({ name, csv: readFileSync(new URL('../docs/fixtures/' + name, import.meta.url), 'utf8'), source: 'Acacia rehearsal ' + name });

async function call(path, body, subject = owner) {
  const headers = { origin, 'oai-authenticated-user-id': subject, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() };
  const response = await worker.fetch(new Request(origin + '/api/v1' + path, {
    headers, method: body ? 'POST' : 'GET', ...(body && { body: JSON.stringify(body) }),
  }), { DB: db });
  const result = await response.json();
  if (!response.ok) throw new Error('Rehearsal setup failed at ' + path + '. ' + result.error);
  return result;
}

async function seed() {
  const property = await call('/properties', {
    property: 'Acacia Court', propertyCode: 'ACACIA', mode: 'agency_managed', operator: 'Acacia Property Services', owner: 'Acacia Holdings',
    mandate: 'demo-mandate-v1', bankAlias: 'bank-agency-demo', paybillAlias: 'paybill-demo', feeBps: 800,
  });
  let book = await call('/properties/' + property.id + '/books', { version: property.version, period: '2026-06' });
  const action = async (name, input, subject) => {
    book = await call('/books/' + book.id + '/commands/' + name, { version: book.version, input }, subject);
  };
  await action('add-reviewer', { subject: reviewer });
  await action('rent-roll', fixture('rent_roll.csv'));
  await action('issue-bills', { confirm: true }, reviewer);
  await action('paybill', { ...fixture('paybill_statement.csv'), opening: 0, closing: 0 });
  await action('bank', { ...fixture('bank_agency.csv'), opening: 0, closing: 4_040_000 });
  await action('prepare-close', { confirm: true });
  await action('approve-close', { confirm: true, digest: book.candidate.digest }, reviewer);
  await action('start-next-month', { confirm: true });
  const path = '/properties/' + property.id + '/operations';
  const change = async (name, input, subject) => {
    const model = await call(path, null, subject);
    return call(path + '/' + name, { version: model.version, input }, subject);
  };
  await change('import-register', {});
  const roles = ['manager', 'finance', null, 'desk', 'tenant', 'owner', 'delegate', 'caretaker'];
  for (const [index, role] of roles.entries()) {
    if (!role) continue;
    const [subject, name] = accounts[index + 1];
    await change('draft-grant', { subject, name, role, ...(role === 'tenant' && { scope: 'demo-lease-b04' }),
      ...(role === 'caretaker' && { units: ['demo-unit-b04'] }) });
    const model = await call(path);
    await change('grant-activate', { id: model.grants.find(grant => grant.subject === subject).id });
  }
  const secondTenantUnit = (await change('unit-save', { code: 'B05', houseNumber: 'B05', block: 'MAIN', type: 'Apartment', rent: 950_000 })).target;
  const secondTenantLease = (await change('lease-create', { unit: secondTenantUnit, name: 'Sample Tenant Household',
    contact: 'REHEARSAL-B05', reference: 'REHEARSAL-B05', locale: 'en', start: '2026-01-01', end: '',
    rent: 950_000, water: 0, deposit: 0, dueDay: 5 })).target;
  const secondTenantGrant = await change('draft-grant', { subject: 'acacia-tenant', name: 'Sample Tenant Household',
    role: 'tenant', scope: secondTenantLease });
  await change('grant-activate', { id: secondTenantGrant.target });
  await change('settings-save', { instructions: 'Use the sample PayBill record in the rehearsal. Keep your collection reference with your payment.',
    instructionsSw: 'Tumia taarifa ya mfano ya PayBill. Weka kumbukumbu yako ya malipo.' });
  const repair = await change('repair-create', { title: 'Kitchen tap leaks', detail: 'The tap drips when closed.', unit: 'demo-unit-b04', priority: 'normal' });
  await change('repair-update', { id: repair.target, status: 'assigned', assignee: 'acacia-caretaker', tenantNote: 'A caretaker will inspect the tap.' });
  await change('thread-create', { to: 'acacia-caretaker', title: 'Unit B04 inspection', body: 'Please record the tap inspection in Field notes.' }, 'acacia-manager');
  await change('notice-draft', { tenancy: 'demo-lease-b04', title: 'Welcome to Acacia Court', body: 'You can find your issued bill and receipt under Balance and History.', locale: 'en' });
  const notice = (await call(path)).deliveries.find(row => row.title === 'Welcome to Acacia Court');
  await change('notice-send', { id: notice.id });
  const today = todayInKenya();
  await change('checklist-create', { title: 'Daily common-area walk', unit: 'demo-unit-b04', assignee: 'acacia-caretaker',
    start: today, cadence: 'daily', items: [{ label: 'Check for pipe leaks', critical: true }, { label: 'Check corridor lights' }] });
  await change('spend-request', { unit: 'demo-unit-b04', repair: repair.target, title: 'Replace worn tap washer',
    amount: 85_000, supplier: 'Fixture Plumbing Supplies', quote: 'REHEARSAL-QUOTE', detail: 'The tap continues to drip after closing.' }, 'acacia-caretaker');
  await change('meter-submit', { unit: 'demo-unit-b04', kind: 'water', code: 'W-B04', period: today.slice(0, 7), observed: today,
    previous: '123.420', current: '128.510', evidence: 'Rehearsal meter card' }, 'acacia-caretaker');
  const proposal = await change('collection-propose', { change: 'publish', label: 'Sample main channel', paybill: '100001',
    referenceMode: 'lease', primary: true, account: 'new', accountLabel: 'Rehearsal receipts', holder: 'Acacia Holdings',
    accountHint: 'Sample 0001', reason: 'Illustrate the manual review process for a fictional PayBill.' });
  await change('collection-review', { id: proposal.target, decision: 'approved', note: 'Fictional fixture instructions reviewed.' }, 'acacia-preparer');
  const receivingAccount = (await call(path)).collection.accounts[0].id;
  await change('collection-propose', { change: 'publish', label: 'Sample alternate channel', paybill: '100002',
    account: receivingAccount, referenceMode: 'fixed', fixedReference: 'REHEARSAL-REF', reason: 'Show a second PayBill serving the same account.' });
}

async function seedOwnerProperty() {
  const finance = 'acacia-preparer';
  const property = await call('/properties', {
    property: 'Jacaranda Court', propertyCode: 'JACARANDA', mode: 'owner_managed', operator: 'Jacaranda Property Office',
    owner: 'Jacaranda Owner', mandate: 'DEMO-OWNER', bankAlias: 'jacaranda-bank', paybillAlias: 'jacaranda-paybill', feeBps: 0,
  });
  const path = '/properties/' + property.id + '/operations';
  const change = async (action, input, subject = owner) => {
    const { version } = await call(path, null, subject);
    return call(path + '/' + action, { version, input }, subject);
  };
  const unit = (await change('unit-save', { code: '101', block: 'A', type: 'Apartment', rent: 1_000_000 })).target;
  const tenancy = (await change('lease-create', { unit, start: '2026-01-01', name: 'Sample Tenant', contact: 'REHEARSAL-101',
    reference: 'JAC-101', locale: 'en', dueDay: 5, rent: 1_000_000, water: 0, deposit: 200_000 })).target;
  for (const [subject, role, scope] of [[finance, 'finance', null], ['acacia-tenant', 'tenant', tenancy]]) {
    const grant = await change('draft-grant', { subject, role, scope, name: role === 'tenant' ? 'Sample Tenant' : 'Finance preparer' });
    await change('grant-activate', { id: grant.target });
  }
  for (const digit of [1, 2]) {
    const proposal = await change('collection-propose', { change: 'publish', paybill: '10001' + digit, referenceMode: 'lease',
      label: 'Practice PayBill ' + digit, primary: digit === 1, account: 'new', accountLabel: 'Practice receiving ' + digit,
      accountHint: 'Sample ' + digit, holder: 'Jacaranda Owner', reason: 'Fictional receiving account for rehearsal.' });
    await change('collection-review', { id: proposal.target, decision: 'approved', note: 'Fictional destination reviewed.' }, finance);
  }
  let book = await call('/properties/' + property.id + '/books', { version: property.version, period: '2026-06' });
  const command = async (action, input, subject = owner) => book = await call('/books/' + book.id + '/commands/' + action, { version: book.version, input }, subject);
  const columns = 'tenancy_id,bill_reference,issued_date,due_date,rent_arrears_minor,utility_arrears_minor,deposit_held_minor,credit_held_minor,evidence_reference';
  await command('stage-opening', { name: 'sample-opening.csv', source: 'Rehearsal handover statement', bank: 350_000, paybill: 0,
    csv: columns + '\n' + tenancy + ',JAC-MAY-101,2026-05-01,2026-05-05,300000,0,200000,0,HANDOVER-101\n' });
  await command('review-opening', { decision: 'approve', digest: book.openingDraft.file.hash, confirm: true, reason: 'Compared to the rehearsal handover.' }, finance);
  const { collection } = await call(path);
  await command('configure-receiving-accounts', { confirm: true, accounts: collection.channels.map((row, index) =>
    ({ id: row.accountId, rail: 'bank', opening: index ? 0 : 350_000 })) });
  await command('rent-roll', await call(path + '/rent-roll?period=2026-06'));
  await command('issue-bills', { confirm: true });
  for (const [index, channel] of collection.channels.entries()) {
    const account = book.accountPlan.find(row => row.id === channel.accountId);
    const key = 'JAC-SAMPLE-00' + (index + 1);
    const amount = index ? 100_000 : 400_000;
    await command('account-entry', { account: account.id, type: 'credit', key, closing: account.opening + amount, amount,
      reference: 'JAC-101', date: '2026-06-06', source: 'Fictional account statement', confirm: true }, finance);
    await command('verify-payment', { rail: 'bank', key: account.id + '/' + key, channel: channel.id, confirm: true,
      note: 'Matched to the rehearsal statement and tenancy.', parts: [{ tenancy, amount }] }, finance);
  }
}

async function phoneRehearsal() {
  const credentials = [];
  let administrator;
  for (const [index, [subject, name, purpose]] of accounts.entries()) {
    const phone = '07000000' + String(index + 1).padStart(2, '0');
    const password = 'Acacia-' + makeToken().slice(0, 24);
    const authority = subject === owner ? 'owner' : subject === reviewer ? 'tech' : 'member';
    const { token } = await provision(db, { actor: administrator, subject, name, phone, authority });
    const response = await phoneFetch(new Request(origin + '/api/v1/auth/redeem', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'activation', token, password, confirmation: password }),
    }), db);
    if (!response.ok) throw new Error('Could not prepare a rehearsal account.');
    if (authority === 'owner') administrator = sessionAccount(await db.prepare('select * from erp_login_account where subject=?').bind(subject).first());
    credentials.push([authority === 'tech' ? 'Technical admin and finance reviewer' : name, phone, password, purpose]);
  }
  const server = createServer(nodeHandler((request, context) => phoneFetch(request, db, serveAssets, context), { port: firstPort, managedPreview: false }));
  servers.push(server);
  server.listen(firstPort, '127.0.0.1');
  await once(server, 'listening');
  console.log('HOUZEY phone sign-in rehearsal at ' + origin + '/');
  console.log('Fictional Acacia and Jacaranda records are cleared when you stop the rehearsal.');
  for (const [name, phone, password, purpose] of credentials) console.log([name, phone, password, purpose].join('  '));
}

try {
  await seed();
  await seedOwnerProperty();
  if (usePhone) await phoneRehearsal();
  else {
    for (const [index, [id, name]] of accounts.entries()) {
      const port = firstPort + index;
      const server = createServer(nodeHandler(request => worker.fetch(request, { DB: db }), { port, managedPreview: false, account: { id, name } }));
      servers.push(server);
      server.listen(port, '127.0.0.1');
      await once(server, 'listening');
    }
    console.log('HOUZEY rehearsal. The local role URLs share fictional Acacia and Jacaranda records.');
    for (const [index, [, name, purpose]] of accounts.entries()) console.log('http://127.0.0.1:' + (firstPort + index) + '/  ' + name + '  ' + purpose);
  }
  console.log('Press Ctrl+C to close the rehearsal.');
  async function stop() {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    db.close();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  for (const server of servers) server.close();
  db.close();
  throw error;
}
