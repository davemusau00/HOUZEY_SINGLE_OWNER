import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalCollectionReference, effectiveOn, referencesConflict, renderStructuredCollectionReference,
  STRUCTURED_REFERENCE_TEMPLATE, validateBuildingCode, validateCollectionReference, validateHouseNumber,
  validateStructuredReferenceTemplate,
} from '../shared/collection-reference.mjs';
import { identifier, rentRoll, statement } from '../server/books/inputs.mjs';
import { project } from '../server/books/accounting.mjs';

test('structured references use one prefix separator and concatenate explicit building and house values', () => {
  assert.equal(renderStructuredCollectionReference({ accountPrefix: '7123456', buildingCode: 'NORTH', houseNumber: '12' }),
    '7123456#NORTH12');
  assert.equal(renderStructuredCollectionReference({ accountPrefix: '7123456', buildingCode: 'NORTH', houseNumber: '13' }),
    '7123456#NORTH13');
  assert.equal(renderStructuredCollectionReference({ accountPrefix: '7123456', buildingCode: 'SOUTH', houseNumber: '12' }),
    '7123456#SOUTH12');
  assert.equal(STRUCTURED_REFERENCE_TEMPLATE, '{account_prefix}#{building_code}{house_number}');
});

test('building codes are explicit and house numbers retain leading zeroes and registered punctuation', () => {
  assert.equal(validateBuildingCode('north_2'), 'NORTH_2');
  assert.equal(validateHouseNumber('0012-A / rear'), '0012-A / rear');
  assert.equal(renderStructuredCollectionReference({ accountPrefix: '7123456', buildingCode: 'NORTH', houseNumber: '0012-A' }),
    '7123456#NORTH0012-A');
  assert.throws(() => validateBuildingCode('North Hall'));
  assert.throws(() => validateBuildingCode('NORTH#2'));
  assert.throws(() => validateHouseNumber('12#A'));
});

test('collection reference validation preserves the raw value and canonical comparison keeps separators', () => {
  const raw = '7123456#north0012-a';
  assert.equal(validateCollectionReference(raw), raw);
  assert.equal(canonicalCollectionReference(raw), '7123456#NORTH0012-A');
  assert.notEqual(canonicalCollectionReference(raw), canonicalCollectionReference('7123456NORTH0012-A'));
  assert.throws(() => validateCollectionReference(''));
  assert.throws(() => validateCollectionReference(' 7123456#NORTH12'));
  assert.throws(() => validateCollectionReference('7123456#NORTH:12'));
  assert.throws(() => validateCollectionReference('7123456#NORTH\u000012'));
  assert.throws(() => validateCollectionReference('X'.repeat(81)));
  assert.throws(() => identifier('7123456#NORTH12', 'a transaction ID'));
});

test('structured templates accept only the confirmed # format and reject unsupported separators and malformed fields', () => {
  assert.equal(validateStructuredReferenceTemplate(STRUCTURED_REFERENCE_TEMPLATE), STRUCTURED_REFERENCE_TEMPLATE);
  assert.throws(() => validateStructuredReferenceTemplate('{account_prefix}/{building_code}{house_number}'));
  assert.throws(() => validateStructuredReferenceTemplate('{account_prefix}.{building_code}{house_number}'));
  assert.throws(() => validateStructuredReferenceTemplate('{account_prefix}:{building_code}{house_number}'));
  assert.throws(() => validateStructuredReferenceTemplate('{account_prefix}##{building_code}{house_number}'));
  assert.throws(() => validateStructuredReferenceTemplate('{account_prefix}#{building_code}'));
  assert.throws(() => validateStructuredReferenceTemplate('{account_prefix}#{building_code}{unknown}'));
});

test('reference uniqueness is scoped to the receiving account, PayBill and overlapping effective interval', () => {
  const channel = { accountId: 'receiving-a', paybill: '700111' };
  const first = { tenancy: 'tenancy-a', channel, reference: '7123456#NORTH12', effectiveFrom: '2026-01-01', effectiveTo: '2026-06-01' };
  assert.equal(referencesConflict({ tenancy: 'tenancy-b', channel, reference: '7123456#north12', effectiveFrom: '2026-05-01' }, first), true);
  assert.equal(referencesConflict({ tenancy: 'tenancy-b', channel, reference: '7123456#NORTH12', effectiveFrom: '2026-06-01' }, first), false);
  assert.equal(referencesConflict({ tenancy: 'tenancy-b', channel: { ...channel, accountId: 'receiving-b' },
    reference: '7123456#NORTH12', effectiveFrom: '2026-01-01' }, first), false);
  assert.equal(referencesConflict({ tenancy: 'tenancy-a', channel, reference: '7123456#NORTH12', effectiveFrom: '2026-01-01' }, first), false);
  assert.equal(effectiveOn({ effectiveFrom: '2026-05-01', effectiveTo: '2026-06-01' }, '2026-05-31'), true);
  assert.equal(effectiveOn({ effectiveFrom: '2026-05-01', effectiveTo: '2026-06-01' }, '2026-06-01'), false);
});

test('rent-roll references and statement evidence preserve #, case and leading zeroes', () => {
  const history = JSON.stringify([{ reference: '7123456#north0012', channelId: 'CHANNEL-1', accountId: 'ACCOUNT-1',
    paybill: '7123000', effectiveFrom: '2026-06-01', effectiveTo: null }]);
  const columns = ['source_unit_id', 'source_lease_id', 'property_code', 'block_code', 'unit_code', 'unit_status',
    'lease_start', 'lease_end_exclusive', 'tenant_contact_alias', 'verified_contact_record_ref', 'preferred_locale', 'currency',
    'rent_minor', 'utility_minor', 'deposit_required_minor', 'due_day', 'old_collection_reference', 'owner_mandate_ref',
    'house_number', 'building_code', 'collection_channel_id', 'collection_account_id', 'collection_channel_label',
    'collection_paybill', 'collection_reference_history'];
  const escapedHistory = '"' + history.replaceAll('"', '""') + '"';
  const row = ['UNIT-0012', 'LEASE-0012', 'ACACIA', 'A', '12', 'occupied', '2026-01-01', '', 'TENANT-ALIAS',
    'CONTACT-REC-001', 'en', 'KES', '100000', '0', '0', '5', '7123456#north0012', 'ACACIA-MANDATE', '0012',
    'NORTH', 'CHANNEL-1', 'ACCOUNT-1', 'Synthetic channel', '7123000', escapedHistory];
  const parsed = rentRoll(columns.join(',') + '\n' + row.join(',') + '\n', {
    propertyCode: 'ACACIA', start: '2026-06-01', next: '2026-07-01', period: '2026-06', mandate: 'ACACIA-MANDATE',
  });
  assert.equal(parsed[0].reference, '7123456#north0012');
  assert.equal(parsed[0].houseNumber, '0012');
  assert.equal(parsed[0].referenceHistory[0].reference, '7123456#north0012');

  const statementCsv = 'account_alias,value_date,transaction_key,reference,event_type,currency,amount_minor,transfer_id\n' +
    'acacia-paybill,2026-06-05,TXN-001,7123456#north0012,credit,KES,10000,\n';
  const imported = statement(statementCsv, { bankAlias: 'acacia-bank', paybillAlias: 'acacia-paybill', mode: 'owner_managed',
    start: '2026-06-01', cutoff: '2026-06-30' }, 'paybill');
  assert.equal(imported.rows[0].reference, '7123456#north0012');
});

test('statement reference matching is date-effective and does not post a receipt before verification', () => {
  const book = {
    config: { mode: 'owner_managed', period: '2026-06', start: '2026-06-01', cutoff: '2026-06-30', propertyCode: 'SYNTH', feeBps: 0, mandate: 'SYNTH' },
    issued: { journal: [], bills: [{ id: 'BILL-SYNTH-001', tenancy: 'TENANCY-SYNTH-001', reference: 'TEST#NORTH0012',
      collectionAccountId: 'COLLECTION-ACCOUNT-SYNTH', collectionChannelId: 'CHANNEL-SYNTH', code: '0012', block: 'MAIN',
      name: 'Synthetic Tenant', rent: 10_000, water: 0, deposit: 0, due: '2026-06-05', issueDate: '2026-06-01',
      collectionReferenceMappings: [{ reference: 'TEST#NORTH0012', effectiveFrom: '2026-06-01', effectiveTo: null,
        destination: { accountId: 'COLLECTION-ACCOUNT-SYNTH', paybill: '7123000', fields: 'TEST#NORTH0012' } }] }] },
    statements: {
      paybill: { id: 'SYNTH-PAYBILL-STATEMENT', opening: 0, closing: 0, rows: [{ key: 'SYNTH-TXN-001', rail: 'paybill',
        type: 'credit', date: '2026-06-05', time: '12:00', reference: 'test#north0012', amount: 5_000 }] },
      bank: { id: 'SYNTH-BANK-STATEMENT', opening: 0, closing: 0, rows: [] },
    },
    assignments: {},
  };
  const candidate = project(book, () => {});
  assert.equal(candidate.receipts.length, 1);
  assert.equal(candidate.receipts[0].tenancy, 'TENANCY-SYNTH-001');
  assert.equal(candidate.receipts[0].amount, 5_000);
  assert.equal(book.daily, undefined, 'The staged statement candidate is not a verified payment posting.');

  const ambiguous = structuredClone(book);
  ambiguous.issued.bills.push({ ...ambiguous.issued.bills[0], id: 'BILL-SYNTH-002', tenancy: 'TENANCY-SYNTH-002',
    collectionReferenceMappings: [{ reference: 'TEST#NORTH0012', effectiveFrom: '2026-06-01', effectiveTo: null,
      destination: { accountId: 'OTHER-COLLECTION-ACCOUNT-SYNTH', paybill: '7123999', fields: 'TEST#NORTH0012' } }] });
  const held = project(ambiguous, () => {});
  assert.equal(held.receipts.length, 0);
  assert.equal(held.issues.length, 1);
  assert.equal(held.issues[0].reference, 'test#north0012');
  assert.equal(ambiguous.daily, undefined);
});
