import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sourceRoot = process.env.HOUZEY_CODE_ROOT ?? fileURLToPath(new URL('../', import.meta.url));
const moduleUrl = name => pathToFileURL(resolve(sourceRoot, name)).href;
const { openLocalDatabase } = await import(moduleUrl('server/db/sqlite.mjs'));
const { apiRequest } = await import(moduleUrl('server/http.mjs'));

const args = new Set(process.argv.slice(2));
const value = name => process.argv.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
const dbPath = value('--db');
if (!dbPath || !args.has('--apply')) {
  throw new Error('Supply --db=<database> and --apply after reviewing the target database.');
}
if (dbPath === '/var/lib/houzey/pilot.sqlite' && !args.has('--owner-authorized-live-seed')) {
  throw new Error('Live seeding requires --owner-authorized-live-seed.');
}

const propertyInput = {
  mode: 'owner_managed', property: 'Jacaranda Court', propertyCode: 'JACARANDA',
  operator: 'OWNER', owner: 'OWNER', mandate: 'OWNER-MANAGED',
  bankAlias: 'Bank-statement-pending', paybillAlias: 'PayBill-statement-pending', feeBps: 0,
};
const propertyKey = 'houzey-portfolio-seed-v1';
const origin = 'https://houzey.mazaoyako.co.ke';
const buildings = [
  { block: 'A', count: 12, occupied: 9, start: 101, kind: 'Studio', baseRent: 850_000, rentStep: 65_000 },
  { block: 'B', count: 18, occupied: 12, start: 201, kind: 'One bedroom', baseRent: 1_100_000, rentStep: 80_000 },
  { block: 'C', count: 24, occupied: 18, start: 301, kind: 'Two bedroom', baseRent: 1_450_000, rentStep: 95_000 },
];
const tenants = [
  'Ruth Wanjiru', 'Peter Mwangi', 'Alice Njeri', 'James Otieno', 'Grace Achieng', 'Brian Kiptoo',
  'Mary Atieno', 'Daniel Kamau', 'Mercy Wambui', 'Eric Mutua', 'Lydia Chebet', 'Joseph Kariuki',
  'Faith Naliaka', 'Samuel Kibet', 'Esther Nyambura', 'David Omondi', 'Cynthia Muthoni', 'Patrick Ouma',
  'Susan Jepkoech', 'Kelvin Barasa', 'Irene Wairimu', 'George Maina', 'Beatrice Wekesa', 'Martin Karanja',
  'Janet Akoth', 'Emmanuel Korir', 'Carol Mwangangi', 'Victor Otieno', 'Hellen Wanjala', 'Collins Rono',
  'Monica Njoki', 'Francis Muli', 'Brenda Akinyi', 'Philip Kimani', 'Winnie Chepngeno', 'Leonard Odhiambo',
  'Joyce Mumbi', 'Dennis Were', 'Purity Kendi',
];
const previousTenants = [
  'Ann Wairimu', 'Robert Maina', 'Lucy Anyango', 'Peter Karanja', 'Sarah Jepchirchir', 'Michael Njoroge',
  'Rose Akinyi', 'Paul Kiprotich', 'Eunice Muthoni', 'Josephine Wambui', 'Martin Odhiambo', 'Christine Chebet',
];
const leaseStarts = ['2025-10-01', '2025-12-01', '2026-01-01', '2026-03-01', '2026-06-01', '2026-08-01'];
const dueDays = [5, 8, 10, 15, 20];

const db = openLocalDatabase(dbPath);
const one = async (sql, ...params) => db.prepare(sql).bind(...params).first();
const many = async (sql, ...params) => (await db.prepare(sql).bind(...params).all()).results;
const count = async table => (await one('select count(*) as n from ' + table)).n;
const oldProperties = async () => many(`select id, owner_subject, settings_json, version from erp_property
  where id<>coalesce((select id from erp_property where client_key=?), '') order by id`, propertyKey);
const oldOperations = async () => many(`select property_id, version, data_json from erp_operations
  where property_id<>coalesce((select id from erp_property where client_key=?), '') order by property_id`, propertyKey);
const originalProperties = await oldProperties();
const originalOperations = await oldOperations();
const originalCounts = {
  properties: await count('erp_property'), books: await count('pilot_book'),
  accounts: await count('erp_login_account'), campaigns: await count('erp_message_campaign'),
};

const ownerRow = await one(`select a.subject, a.name from erp_login_account a
  where a.authority='owner' and a.status='active'
    and exists (select 1 from erp_property p where p.owner_subject=a.subject)
  order by a.subject limit 1`);
if (!ownerRow) throw new Error('No active owner account is linked to an existing property.');
const identity = {
  id: ownerRow.subject, name: ownerRow.name, mode: 'phone', authority: 'owner', scope: ownerRow.subject,
  expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
};

async function request(path, body, key) {
  const headers = new Headers({ origin, 'sec-fetch-site': 'same-origin' });
  const init = { method: body === undefined ? 'GET' : 'POST', headers };
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
    headers.set('idempotency-key', key);
    init.body = JSON.stringify(body);
  }
  const response = await apiRequest(new Request(origin + '/api/v1' + path, init), db, identity);
  const result = await response.json();
  if (!response.ok) throw new Error(path + ': ' + (result.error ?? 'request failed') + ' (' + response.status + ')');
  return result;
}

const properties = await request('/properties');
const codeConflict = properties.find(row => row.config.propertyCode === propertyInput.propertyCode &&
  row.config.property !== propertyInput.property);
if (codeConflict) throw new Error('The property code already belongs to another property.');
const property = await request('/properties', propertyInput, propertyKey);
const propertyId = property.id;
const operationPath = '/properties/' + propertyId + '/operations';

async function operation(action, input, key) {
  const saved = await one(`select action, target, summary from erp_operations_event
    where property_id=? and actor=? and client_key=?`, propertyId, identity.id, key);
  if (saved) {
    if (saved.action !== action) throw new Error('A seed operation key was used for a different action.');
    return { target: saved.target, summary: saved.summary, replayed: true };
  }
  const state = await request(operationPath);
  return request(operationPath + '/' + action, { version: state.version, input }, key);
}

const unitRefs = [];
const tenancyRefs = [];
let tenantIndex = 0;
for (const building of buildings) {
  for (let index = 1; index <= building.count; index++) {
    const code = String(building.start + index - 1);
    const rent = building.baseRent + (index % 6) * building.rentStep;
    const unitInput = { block: building.block, code, floor: index <= 4 ? 'Ground floor' : index <= 8 ? 'First floor' : 'Second floor',
      type: building.kind, rent };
    const unitKey = 'portfolio-seed-v1-unit-' + building.block + '-' + String(index).padStart(2, '0');
    const unitResult = await operation('unit-save', unitInput, unitKey);
    if (!unitResult.target) throw new Error('A unit operation did not return its target.');
    unitRefs.push({ ...unitInput, id: unitResult.target, occupied: index <= building.occupied });
    if (index > building.occupied) continue;

    const name = tenants[tenantIndex];
    if (!name) throw new Error('The seed does not include enough tenant names.');
    const reference = 'JAC-' + building.block + '-' + code;
    const start = leaseStarts[(tenantIndex + index) % leaseStarts.length];
    const water = tenantIndex % 3 === 0 ? 35_000 : 0;
    const leaseInput = {
      unit: unitResult.target, start, name, contact: 'Phone to be confirmed', locale: tenantIndex % 4 === 0 ? 'sw' : 'en',
      dueDay: dueDays[tenantIndex % dueDays.length], rent, water, deposit: rent, reference,
    };
    const leaseKey = 'portfolio-seed-v1-lease-' + building.block + '-' + String(index).padStart(2, '0');
    const leaseResult = await operation('lease-create', leaseInput, leaseKey);
    if (!leaseResult.target) throw new Error('A tenancy operation did not return its target.');
    tenancyRefs.push({ id: leaseResult.target, unit: unitResult.target, name, reference, rent, water });
    tenantIndex++;
  }
}

for (let index = 0; index < previousTenants.length; index++) {
  const unit = unitRefs.filter(row => row.occupied)[index];
  const name = previousTenants[index];
  const start = ['2024-01-01', '2024-02-01', '2024-03-01', '2024-04-01'][index % 4];
  const movedOut = ['2024-10-31', '2024-11-15', '2024-11-30', '2024-12-15'][index % 4];
  const reference = 'JAC-HIST-' + String(index + 1).padStart(2, '0');
  const leaseKey = 'portfolio-seed-v2-history-lease-' + String(index + 1).padStart(2, '0');
  const lease = await operation('lease-create', {
    unit: unit.id, start, end: movedOut, name, contact: 'Historical contact not retained', locale: index % 2 ? 'sw' : 'en',
    dueDay: dueDays[index % dueDays.length], rent: unit.rent, water: 0, deposit: unit.rent, reference,
  }, leaseKey);
  if (!lease.target) throw new Error('A historical tenancy did not return its target.');
  await operation('lease-move-out', {
    id: lease.target, date: movedOut,
    note: 'Fabricated historical occupancy example; no tenant balance or deposit was carried forward.',
  }, 'portfolio-seed-v2-history-move-out-' + String(index + 1).padStart(2, '0'));
  await operation('move-out-review', {
    id: lease.target, note: 'Synthetic history entry; verify against source records before operational use.',
  }, 'portfolio-seed-v2-history-review-' + String(index + 1).padStart(2, '0'));
}

async function createOrReadBook(period, key) {
  return request('/properties/' + propertyId + '/books', { version: property.version, period }, key);
}

async function bookAction(bookId, command, input, key) {
  const saved = await one('select action from pilot_event where book_id=? and actor=? and client_key=?', bookId, identity.id, key);
  if (saved) {
    if (saved.action !== command) throw new Error('A book operation key was used for a different command.');
    return request('/books/' + bookId);
  }
  const current = await request('/books/' + bookId);
  return request('/books/' + bookId + '/commands/' + command, { version: current.version, input }, key);
}

const statementHeader = 'account_alias,value_date,transaction_key,reference,event_type,currency,amount_minor,transfer_id\n';
const november = await createOrReadBook('2026-11', 'portfolio-seed-v1-book-november');
const novRoll = await request(operationPath + '/rent-roll?period=2026-11');
await bookAction(november.id, 'rent-roll', { name: novRoll.name, csv: novRoll.csv, source: novRoll.source }, 'portfolio-seed-v1-nov-rent-roll');
await bookAction(november.id, 'issue-bills', { confirm: true }, 'portfolio-seed-v1-nov-issue-bills');
await bookAction(november.id, 'bank', {
  name: 'bank-2026-11.csv', csv: statementHeader, source: 'Illustrative zero-activity statement for month-end workflow.', opening: 0, closing: 0,
}, 'portfolio-seed-v1-nov-bank');
await bookAction(november.id, 'paybill', {
  name: 'paybill-2026-11.csv', csv: statementHeader, source: 'Illustrative zero-activity statement for month-end workflow.', opening: 0, closing: 0,
}, 'portfolio-seed-v1-nov-paybill');
let novemberCurrent = await request('/books/' + november.id);
if (!novemberCurrent.close) {
  novemberCurrent = await bookAction(november.id, 'prepare-close', { confirm: true }, 'portfolio-seed-v1-nov-prepare-close');
  if (novemberCurrent.blockers?.length) throw new Error('The November close has blockers: ' + novemberCurrent.blockers.join('; '));
  novemberCurrent = await bookAction(november.id, 'approve-close', { confirm: true, digest: novemberCurrent.candidate?.digest },
    'portfolio-seed-v1-nov-approve-close');
}
let december = await request('/books/' + november.id + '/commands/start-next-month', {
  version: novemberCurrent.version, input: { confirm: true },
}, 'portfolio-seed-v1-december-rollover').catch(async error => {
  if (!String(error.message).includes('earlier command')) throw error;
  const state = await request('/books/' + november.id);
  if (!state.successor?.id) throw error;
  return request('/books/' + state.successor.id);
});
if (december.config?.period !== '2026-12') throw new Error('The successor is not the expected December 2026 reporting book.');
const decRoll = await request(operationPath + '/rent-roll?period=2026-12');
await bookAction(december.id, 'rent-roll', { name: decRoll.name, csv: decRoll.csv, source: decRoll.source }, 'portfolio-seed-v1-dec-rent-roll');
await bookAction(december.id, 'issue-bills', { confirm: true }, 'portfolio-seed-v1-dec-issue-bills');

for (let index = 0; index < 9; index++) {
  const tenancy = tenancyRefs[(index * 4) % tenancyRefs.length];
  const claimKey = 'portfolio-seed-v1-payment-claim-' + String(index + 1).padStart(2, '0');
  const claim = await operation('payment-evidence', {
    tenancy: tenancy.id, date: '2026-12-' + String(2 + index % 3).padStart(2, '0'),
    amount: Math.floor((tenancy.rent + tenancy.water) / (index % 2 === 0 ? 2 : 1)),
    reference: 'JAC-PMT-2026-12-' + String(index + 1).padStart(3, '0'),
    detail: 'Owner-seeded fictional payment claim; no source transaction is attached.',
  }, claimKey);
  if (!claim.target) throw new Error('A payment claim did not return its target.');
  if (index < 3) {
    await operation('payment-decision', {
      id: claim.target, decision: 'unconfirmed',
      reply: 'No matching bank or PayBill evidence was supplied; this claim remains unverified.',
    }, 'portfolio-seed-v1-payment-review-' + String(index + 1).padStart(2, '0'));
  }
}

for (let index = 9; index < 12; index++) {
  const tenancy = tenancyRefs[(index * 4) % tenancyRefs.length];
  const claimKey = 'portfolio-seed-v2-payment-claim-' + String(index + 1).padStart(2, '0');
  const claim = await operation('payment-evidence', {
    tenancy: tenancy.id, date: '2026-12-' + String(2 + index % 3).padStart(2, '0'),
    amount: Math.floor((tenancy.rent + tenancy.water) / (index % 2 === 0 ? 2 : 1)),
    reference: 'JAC-PMT-2026-12-' + String(index + 1).padStart(3, '0'),
    detail: 'Fabricated walkthrough payment example; attached statement is fictional and is not bank-issued.',
  }, claimKey);
  if (!claim.target) throw new Error('A payment claim did not return its target.');
}

const operationsRow = await one('select data_json from erp_operations where property_id=?', propertyId);
const operationsData = JSON.parse(operationsRow.data_json);
const paymentClaimsToReconcile = operationsData.enquiries.filter(row => row.reference?.startsWith('JAC-PMT-2026-12-') &&
  ['new', 'verified'].includes(row.status));
if (paymentClaimsToReconcile.length !== 9) throw new Error('Expected nine new fictional claims for statement reconciliation.');
const csvRows = (claims, alias) => claims.map(row => {
  const safe = value => '"' + String(value).replaceAll('"', '""') + '"';
  return [alias, row.date, row.reference, tenancyRefs.find(item => item.id === row.tenancy).reference,
    'credit', 'KES', row.amount, ''].map(safe).join(',');
});
const bankClaims = paymentClaimsToReconcile.filter((_, index) => index % 2 === 0);
const paybillClaims = paymentClaimsToReconcile.filter((_, index) => index % 2 === 1);
const csvFor = (claims, alias) => statementHeader.trimEnd() + (claims.length ? '\n' + csvRows(claims, alias).join('\n') + '\n' : '');
const bankClosing = bankClaims.reduce((sum, row) => sum + row.amount, 0);
const paybillClosing = paybillClaims.reduce((sum, row) => sum + row.amount, 0);
await bookAction(december.id, 'bank', {
  name: 'fabricated-walkthrough-bank-2026-12.csv', csv: csvFor(bankClaims, propertyInput.bankAlias),
  source: 'Fabricated walkthrough CSV, explicitly not issued by a bank and not evidence of real transactions.', opening: 0, closing: bankClosing,
}, 'portfolio-seed-v2-dec-fabricated-bank-statement');
await bookAction(december.id, 'paybill', {
  name: 'fabricated-walkthrough-paybill-2026-12.csv', csv: csvFor(paybillClaims, propertyInput.paybillAlias),
  source: 'Fabricated walkthrough CSV, explicitly not issued by a PayBill provider and not evidence of real transactions.', opening: 0, closing: paybillClosing,
}, 'portfolio-seed-v2-dec-fabricated-paybill-statement');

for (const claim of paymentClaimsToReconcile) {
  if (claim.status === 'verified' && claim.receipt) continue;
  const tenancy = tenancyRefs.find(item => item.id === claim.tenancy);
  const rail = paymentClaimsToReconcile.indexOf(claim) % 2 === 0 ? 'bank' : 'paybill';
  await bookAction(december.id, 'verify-payment', {
    rail, key: claim.reference, confirm: true,
    note: 'Owner-authorized fabricated walkthrough CSV; not externally verified and not a real bank transaction.',
    parts: [{ tenancy: claim.tenancy, amount: claim.amount }],
  }, 'portfolio-seed-v2-dec-fabricated-payment-' + claim.reference.slice(-3));
  const bookState = await request('/books/' + december.id);
  const receipt = bookState.verified?.receipts?.find(row => row.key === claim.reference && row.tenancy === claim.tenancy);
  if (!receipt) throw new Error('The staged statement did not produce the expected receipt for ' + claim.reference + '.');
  await operation('payment-decision', {
    id: claim.id, decision: 'verified', book: december.id, receipt: receipt.id,
    reply: 'Matched to the owner-authorized fabricated walkthrough CSV. This is fictional and is not a bank-verified real payment.',
  }, 'portfolio-seed-v2-dec-fabricated-payment-review-' + claim.reference.slice(-3));
}

const bookStateBeforeSupplement = await request('/books/' + december.id);
const statementClosing = {
  bank: bookStateBeforeSupplement.statements.bank.closing,
  paybill: bookStateBeforeSupplement.statements.paybill.closing,
};
const supplementalClaims = [];
for (let index = 0; index < paymentClaimsToReconcile.length; index++) {
  const prior = paymentClaimsToReconcile[index];
  const tenancy = tenancyRefs.find(item => item.id === prior.tenancy);
  const sequence = String(index + 1).padStart(3, '0');
  const reference = 'JAC-DEC-2026-12-' + sequence;
  const date = '2026-12-05';
  const claim = await operation('payment-evidence', {
    tenancy: tenancy.id, date, amount: tenancy.rent + tenancy.water, reference,
    detail: 'Fabricated walkthrough collection example; supplementary statement entry is fictional, not bank-issued.',
  }, 'portfolio-seed-v3-dec-payment-claim-' + sequence);
  if (!claim.target) throw new Error('A supplementary payment claim did not return its target.');
  const storedClaim = await one('select data_json from erp_operations where property_id=?', propertyId);
  const currentClaim = JSON.parse(storedClaim.data_json).enquiries.find(row => row.id === claim.target);
  supplementalClaims.push(currentClaim);

  const rail = index % 2 === 0 ? 'bank' : 'paybill';
  const statementKey = 'portfolio-seed-v3-dec-statement-row-' + sequence;
  const statementEvent = await one(`select action from pilot_event where book_id=? and actor=? and client_key=?`,
    december.id, identity.id, statementKey);
  if (!statementEvent) {
    statementClosing[rail] += currentClaim.amount;
    await bookAction(december.id, 'record-statement-row', {
      rail, type: 'credit', key: reference, date, amount: currentClaim.amount,
      reference: tenancy.reference, confirm: true, opening: 0, closing: statementClosing[rail],
      source: 'Owner-authorized fabricated supplementary statement row; not issued by a bank or PayBill provider.',
    }, statementKey);
  }
  await bookAction(december.id, 'verify-payment', {
    rail, key: reference, confirm: true,
    note: 'Owner-authorized fabricated supplementary walkthrough row; not externally verified or a real transaction.',
    parts: [{ tenancy: claim.target ? tenancy.id : '', amount: currentClaim.amount }],
  }, 'portfolio-seed-v3-dec-fabricated-payment-' + sequence);
  const stateAfterPayment = await request('/books/' + december.id);
  const receipt = stateAfterPayment.verified?.receipts?.find(row => row.key === reference && row.tenancy === tenancy.id);
  if (!receipt) throw new Error('The supplementary row did not produce the expected receipt for ' + reference + '.');
  await operation('payment-decision', {
    id: claim.target, decision: 'verified', book: december.id, receipt: receipt.id,
    reply: 'Matched to the owner-authorized fabricated supplementary walkthrough row; this is fictional and not real bank evidence.',
  }, 'portfolio-seed-v3-dec-payment-review-' + sequence);
}

const meterUnits = unitRefs.filter(row => row.occupied).slice(0, 8);
const meterPeriods = [
  { period: '2026-09', observed: '2026-09-25' },
  { period: '2026-10', observed: '2026-10-25' },
  { period: '2026-11', observed: '2026-11-25' },
];
for (let unitIndex = 0; unitIndex < meterUnits.length; unitIndex++) {
  const unit = meterUnits[unitIndex];
  for (const [kind, prefix, base] of [['water', 'W', 18_000 + unitIndex * 1_750], ['electricity', 'E', 820_000 + unitIndex * 31_000]]) {
    for (let periodIndex = 0; periodIndex < meterPeriods.length; periodIndex++) {
      const month = meterPeriods[periodIndex];
      const previous = base + periodIndex * (kind === 'water' ? 1_200 : 36_000);
      const current = previous + (kind === 'water' ? 1_200 + unitIndex * 80 : 36_000 + unitIndex * 1_500);
      const meterCode = prefix + '-JAC-' + unit.block + '-' + unit.code;
      const input = {
        unit: unit.id, kind, code: meterCode, period: month.period, observed: month.observed,
        previous: (previous / 1000).toFixed(3), current: (current / 1000).toFixed(3),
        evidence: 'Fabricated walkthrough reading; not physically observed.',
        note: 'Fictional value awaiting physical confirmation; it is not used to bill or change a balance.',
      };
      const key = 'portfolio-seed-v2-meter-' + unit.block + '-' + unit.code + '-' + kind + '-' + month.period;
      const result = await operation('meter-submit', input, key);
      if (!result.target) throw new Error('A meter reading did not return its target.');
    }
  }
}

const afterProperties = await oldProperties();
const afterOperations = await oldOperations();
if (JSON.stringify(originalProperties) !== JSON.stringify(afterProperties) ||
    JSON.stringify(originalOperations) !== JSON.stringify(afterOperations)) {
  throw new Error('A pre-existing property or operations record changed during seeding.');
}
const dataRow = await one('select version, data_json from erp_operations where property_id=?', propertyId);
const data = JSON.parse(dataRow.data_json);
const books = await many(`select id, json_extract(state_json,'$.config.period') as period,
  json_extract(state_json,'$.issued.bills') as bills, json_extract(state_json,'$.close') as close
  from pilot_book where property_id=? order by period`, propertyId);
const paymentClaims = data.enquiries.filter(row => row.reference?.startsWith('JAC-PMT-2026-12-') ||
  row.reference?.startsWith('JAC-DEC-2026-12-'));
const activeTenancies = data.tenancies.filter(lease => lease.terms.some(term =>
  term.start <= '2026-12-01' && (!term.end || term.end > '2026-12-01')));
const historicalTenancies = data.tenancies.filter(lease => lease.movedOut?.date < '2025-01-01');
const meterCounts = await one(`select count(*) as total,
  sum(case when status='review' then 1 else 0 end) as awaiting_review
  from erp_meter_reading where property_id=?`, propertyId);
const reconciledClaims = paymentClaims.filter(row => row.status === 'verified' && row.receipt);
const chartData = await request('/portfolio?property=' + encodeURIComponent(propertyId) + '&period=2026-12');
const trendMonths = chartData.trend.filter(row => ['2026-11', '2026-12'].includes(row.period));
const heatmapReadings = chartData.unitHeatmap.reduce((sum, row) => sum + row.readings, 0);
const selectedOccupancy = chartData.occupancy.find(row => row.propertyId === propertyId);
const integrity = {
  quickCheck: (await one('pragma quick_check')).quick_check,
  foreignKeyIssues: (await many('pragma foreign_key_check')).length,
};
if (integrity.quickCheck !== 'ok' || integrity.foreignKeyIssues) throw new Error('The seeded database did not pass integrity checks.');
if (data.units.length !== 54 || activeTenancies.length !== 39 || historicalTenancies.length !== 12 ||
    books.length !== 2 || paymentClaims.length !== 21 || reconciledClaims.length !== 18 || meterCounts.total !== 48 || meterCounts.awaiting_review !== 48) {
  throw new Error('The seeded property did not reach the expected record counts.');
}
if (chartData.receipts.length !== 18 || chartData.channels.length !== 2 || chartData.rentCollection.issued <= 0 ||
    chartData.rentCollection.applied <= 0 || !selectedOccupancy || selectedOccupancy.occupied !== 39 ||
    selectedOccupancy.total !== 54 || heatmapReadings !== 48 || trendMonths.length !== 2 ||
    trendMonths.some(row => !row.available)) {
  throw new Error('Reporting chart data check failed: ' + JSON.stringify({ receipts: chartData.receipts.length,
    channels: chartData.channels.length, rentCollection: chartData.rentCollection, occupancy: selectedOccupancy,
    heatmapReadings, trendMonths }));
}
console.log(JSON.stringify({
  property: propertyInput.property, buildings: buildings.map(row => ({ block: row.block, units: row.count, occupied: row.occupied })),
  units: data.units.length, currentTenancies: activeTenancies.length, historicalTenancies: historicalTenancies.length,
  vacantUnits: data.units.length - activeTenancies.length,
  reportingBooks: books.map(row => ({ period: row.period, stage: row.close ? 'closed' : row.bills ? 'issued' : 'setup', bills: row.bills ? JSON.parse(row.bills).length : 0 })),
  fictionalPaymentRecords: { total: paymentClaims.length, verifiedReceipts: reconciledClaims.length,
    unconfirmedClaims: paymentClaims.filter(row => row.status === 'unconfirmed').length,
    pendingClaims: paymentClaims.filter(row => row.status === 'new').length, supplementaryClaims: supplementalClaims.length,
    stagedBankRows: bankClaims.length, stagedPaybillRows: paybillClaims.length },
  fictionalMeterReadings: { total: meterCounts.total, awaitingPhysicalReview: meterCounts.awaiting_review },
  reportingChartData: { periodsWithBooks: trendMonths.map(row => row.period), channels: chartData.channels.length,
    receipts: chartData.receipts.length, occupiedUnits: selectedOccupancy.occupied, totalUnits: selectedOccupancy.total,
    meterReadingsOnHeatmap: heatmapReadings, issuedRent: chartData.rentCollection.issued, appliedRent: chartData.rentCollection.applied },
  unchangedExistingRecords: true, originalCounts, finalCounts: {
    properties: await count('erp_property'), books: await count('pilot_book'), accounts: await count('erp_login_account'),
    campaigns: await count('erp_message_campaign'),
  }, integrity,
}));
db.close();
