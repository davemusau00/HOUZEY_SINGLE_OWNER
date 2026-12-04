import { canonicalCollectionReference, validateBuildingCode, validateCollectionReference, validateHouseNumber } from '../../shared/collection-reference.mjs';

export class PilotError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function requireInput(condition, message, status = 422) {
  if (!condition) throw new PilotError(status, message);
}

export const MAX_FILE = 64_000;
const MAX_MINOR = 100_000_000_000;
export const modes = ['owner_managed', 'agency_managed'];

export function text(value, label, limit = 128) {
  requireInput(typeof value === 'string' && value.trim() && value.trim().length <= limit && !/[\u0000-\u001f\u007f]/.test(value), 'Enter ' + label + ' (up to ' + limit + ' characters).');
  return value.trim();
}

function receivedText(value, label, limit = 180) {
  requireInput(typeof value === 'string' && value.trim() && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value),
    'Enter ' + label + ' (up to ' + limit + ' characters).');
  return value;
}

export function memo(value, label, limit, required = true) {
  const cleaned = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  requireInput((cleaned || !required) && cleaned.length <= limit && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(cleaned),
    'Enter ' + label + ' (up to ' + limit + ' characters).');
  return cleaned;
}

export function identifier(value, label, limit = 80) {
  const id = text(value, label, limit);
  requireInput(/^[a-z0-9][a-z0-9._/-]*$/i.test(id), 'Use only letters, numbers, hyphens, dots, slashes and underscores for ' + label + '.');
  return id;
}

export function isDay(value) {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const instant = new Date(value + 'T00:00:00Z');
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}

export function periodDates(value) {
  requireInput(typeof value === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(value), 'Choose a reporting month from 2000 to 2099.');
  const [year, month] = value.split('-').map(Number);
  return {
    start: value + '-01',
    cutoff: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
    next: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
  };
}

export function integer(value, label, negative = false) {
  const valid = typeof value === 'number' || typeof value === 'string' && /^-?\d+$/.test(value);
  const n = Number(value);
  requireInput(valid && Number.isSafeInteger(n) && Math.abs(n) <= MAX_MINOR && (negative || n >= 0), 'Enter ' + label + ' as integer KES minor units.');
  return n;
}

export function propertySettings(input, { allowMissingAccounts = false } = {}) {
  requireInput(input && modes.includes(input.mode), 'Choose who operates the property.');
  const optionalAccount = value => allowMissingAccounts && (value == null || value === '');
  const bank = optionalAccount(input.bankAlias) ? '' : identifier(input.bankAlias, 'the bank account label');
  const paybill = optionalAccount(input.paybillAlias) ? '' : identifier(input.paybillAlias, 'the PayBill account label');
  requireInput(!bank || !paybill || bank !== paybill, 'Use different labels for the bank and PayBill accounts.');
  const feeBps = integer(input.feeBps ?? 0, 'the management fee in basis points');
  requireInput(feeBps <= 10_000 && (input.mode === 'agency_managed' || feeBps === 0), 'Use a fee between 0% and 100% for an agency or 0% for an owner-operated book.');
  const mandate = optionalAccount(input.mandate) ? '' : text(input.mandate, 'the authority to manage this property');
  return {
    mode: input.mode, property: text(input.property, 'a property name'), propertyCode: identifier(input.propertyCode, 'a property code', 32).toUpperCase(),
    operator: text(input.operator, 'the operating entity'), owner: text(input.owner, 'the owner or beneficiary name'),
    mandate, bankAlias: bank, paybillAlias: paybill, feeBps,
  };
}

export function settings(input) {
  const { bankAlias, paybillAlias, feeBps, ...property } = propertySettings(input);
  return { ...property, period: input.period, bankAlias, paybillAlias, feeBps, ...periodDates(input.period) };
}
// Read RFC 4180-style CSV with strict column counts and retain original line numbers.
export function csv(source, required, maxRows, { preserveFields = [] } = {}) {
  requireInput(typeof source === 'string' && new TextEncoder().encode(source).length <= MAX_FILE, 'Upload a UTF-8 CSV file up to 64 KB.');
  const raw = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const records = [];
  let row = [], field = '', state = 'plain', line = 1, start = 1;
  for (const c of raw + '\n') {
    if (state === 'quoted') {
      if (c === '"') state = 'closed';
      else field += c;
    } else if (state === 'closed' && c === '"') {
      state = 'quoted';
      field += c;
    } else if (c === ',' || c === '\n') {
      row.push(field);
      field = '';
      state = 'plain';
      if (c === '\n') {
        if (row.some(Boolean)) records.push({ line: start, row });
        row = [];
        start = line + 1;
      }
    } else if (c === '"' && !field) {
      state = 'quoted';
    } else {
      requireInput(c !== '"' && state !== 'closed', 'Check the quoting on CSV line ' + line + '.');
      field += c;
    }
    if (c === '\n') line++;
  }
  requireInput(state !== 'quoted', 'A quoted CSV field is missing its final quote.');
  const [header, ...lines] = records;
  requireInput(header && lines.length <= maxRows, 'Use a header and at most ' + maxRows + ' data rows.');
  const columns = header.row.map(value => value.trim());
  requireInput(new Set(columns).size === columns.length && required.every(key => columns.includes(key)), 'The CSV needs these distinct columns: ' + required.join(', ') + '.');
  return lines.map(item => {
    requireInput(item.row.length === columns.length, 'Line ' + item.line + ' has a different number of columns from the header.');
    return { ...Object.fromEntries(columns.map((key, i) => [key,
      preserveFields.includes(key) ? item.row[i] : item.row[i].trim()])), line: item.line };
  });
}

function lineCheck(rows, parse, issues) {
  return rows.flatMap(row => {
    try { return [parse(row)]; }
    catch (failure) {
      if (!(failure instanceof PilotError)) throw failure;
      if (issues) {
        issues.push({ line: row.line, message: failure.message });
        return [];
      }
      throw new PilotError(failure.status, 'Line ' + row.line + ': ' + failure.message);
    }
  });
}

const rentHeaders = ['source_unit_id', 'source_lease_id', 'property_code', 'block_code', 'unit_code', 'unit_status',
  'lease_start', 'lease_end_exclusive', 'tenant_contact_alias', 'verified_contact_record_ref', 'preferred_locale', 'currency',
  'rent_minor', 'utility_minor', 'deposit_required_minor', 'due_day', 'old_collection_reference', 'owner_mandate_ref'];
export const statementHeaders = ['account_alias', 'value_date', 'transaction_key', 'reference', 'event_type', 'currency', 'amount_minor', 'transfer_id'];

export function rentRoll(source, config, issues) {
  const rows = csv(source, rentHeaders, 200, { preserveFields: ['old_collection_reference'] });
  requireInput(rows.length > 0, 'Add at least one unit to the rent roll.');
  const units = new Map();
  const codes = new Map();
  const references = new Set();
  const leases = new Set();
  return lineCheck(rows, row => {
    requireInput(row.currency === 'KES' && row.property_code.toUpperCase() === config.propertyCode, 'Use KES and the property code for this book.');
    requireInput(['occupied', 'vacant'].includes(row.unit_status), 'Use occupied or vacant as the unit status.');
    const id = identifier(row.source_unit_id, 'a source unit ID');
    const code = identifier(row.unit_code, 'a unit code', 32);
    const block = row.block_code ? identifier(row.block_code, 'a block code', 32) : '';
    const key = block.toUpperCase() + '/' + code.toUpperCase();
    requireInput((!units.has(id) || units.get(id) === key) && (!codes.has(key) || codes.get(key).id === id),
      'A source unit ID must always use the same block and unit.');
    requireInput(units.has(id) || units.size < 100, 'Include up to 100 distinct units in one rent roll.');
    const rent = integer(row.rent_minor, 'rent');
    if (row.unit_status === 'vacant') {
      requireInput(!row.source_lease_id && !row.old_collection_reference && !row.lease_start && !row.lease_end_exclusive &&
        !row.tenant_contact_alias && !row.verified_contact_record_ref, 'Vacant units must have no tenant or lease details.');
      requireInput(!codes.has(key), 'A vacant unit can only appear once.');
      units.set(id, key);
      codes.set(key, { id, periods: [[config.start, config.next]] });
      return { id, code, block, houseNumber: row.house_number ? validateHouseNumber(row.house_number) : '',
        status: 'vacant', rent, line: row.line };
    }
    const tenancy = identifier(row.source_lease_id, 'a source lease ID');
    const reference = validateCollectionReference(row.old_collection_reference, 'a collection reference');
    const referenceKey = canonicalCollectionReference(reference);
    requireInput(!leases.has(tenancy) && !references.has(referenceKey), 'Each lease and collection reference must be unique.');
    let referenceHistory = [];
    if (row.collection_reference_history) {
      try { referenceHistory = JSON.parse(row.collection_reference_history); } catch { requireInput(false, 'Check the collection reference history JSON.'); }
      requireInput(Array.isArray(referenceHistory) && referenceHistory.length <= 32, 'Use up to 32 approved historical collection references.');
      referenceHistory = referenceHistory.map(mapping => {
        const mappedReference = validateCollectionReference(mapping?.reference, 'a historical collection reference');
        requireInput(isDay(mapping.effectiveFrom) && (!mapping.effectiveTo || isDay(mapping.effectiveTo) && mapping.effectiveFrom <= mapping.effectiveTo),
          'Use valid effective dates for historical collection references.');
        return { reference: mappedReference,
          channelId: mapping.channelId ? identifier(mapping.channelId, 'a collection channel ID', 180) : '',
          accountId: mapping.accountId ? identifier(mapping.accountId, 'a receiving account ID', 180) : '',
          paybill: mapping.paybill ? identifier(mapping.paybill, 'a PayBill number', 10) : '',
          effectiveFrom: mapping.effectiveFrom, effectiveTo: mapping.effectiveTo || null };
      });
    }
    const from = row.billed_from || config.start;
    const until = row.billed_until || config.next;
    requireInput(!(row.billed_from || row.billed_until || row.billed_due) || row.billing_detail,
      'Generate calculated charge dates from the current property register.');
    requireInput((!row.billed_from && !row.billed_until || isDay(row.billed_from) && isDay(row.billed_until)) &&
      from >= config.start && until <= config.next && from < until, 'Use a billed date interval within this reporting month.');
    requireInput(isDay(row.lease_start) && row.lease_start <= from &&
      (!row.lease_end_exclusive || isDay(row.lease_end_exclusive) && row.lease_end_exclusive >= until),
    'The lease must cover the whole reporting month. Split-period billing requires review outside this book.');
    requireInput(row.owner_mandate_ref === config.mandate, 'Use the operating authority or mandate configured for this book.');
    const dueDay = integer(row.due_day, 'a due day');
    requireInput(rent > 0 && dueDay >= 1 && dueDay <= 28 && ['en', 'sw'].includes(row.preferred_locale), 'Use positive rent, a due day from 1 to 28 and locale en or sw.');
    const due = row.billed_due || config.period + '-' + String(dueDay).padStart(2, '0');
    requireInput(isDay(due) && due >= from && due < config.next, 'The due date must be in this month after charge coverage begins.');
    const prior = codes.get(key);
    requireInput(!prior?.periods.some(([a, b]) => from < b && a < until), 'Unit coverage cannot overlap in the same reporting month.');
    const parsed = {
      id, code, block, houseNumber: row.house_number ? validateHouseNumber(row.house_number) : '',
      channelId: row.collection_channel_id ? identifier(row.collection_channel_id, 'a collection channel ID', 180) : '',
      accountId: row.collection_account_id ? identifier(row.collection_account_id, 'a receiving account ID', 180) : '',
      channelLabel: row.collection_channel_label ? text(row.collection_channel_label, 'a collection channel label', 55) : '',
      paybill: row.collection_paybill ? identifier(row.collection_paybill, 'a PayBill number', 10) : '',
      buildingCode: row.building_code ? validateBuildingCode(row.building_code) : '',
      referenceHistory,
      status: 'occupied', tenancy, reference, rent, water: integer(row.utility_minor, 'fixed utility'),
      deposit: integer(row.deposit_required_minor, 'required deposit'), name: text(row.tenant_contact_alias, 'a tenant alias', 90),
      contact: text(row.verified_contact_record_ref, 'a contact record reference'), locale: row.preferred_locale,
      leaseStart: row.lease_start, leaseEnd: row.lease_end_exclusive || null, due, line: row.line,
      ...(row.billing_detail && { billingDetail: text(row.billing_detail, 'a calculation reference', 250) }),
    };
    units.set(id, key);
    codes.set(key, { id, periods: [...(prior?.periods ?? []), [from, until]] });
    leases.add(tenancy);
    references.add(referenceKey);
    return parsed;
  }, issues);
}

const directions = {
  credit: 1, deposit_credit: 1, settlement_credit: 1, settlement_debit: -1,
  repair_debit: -1, agency_fee_debit: -1, owner_payout_debit: -1, deposit_refund_debit: -1, reversal_debit: -1,
  transfer_credit: 1, transfer_debit: -1, external_credit: 1, external_debit: -1, bank_fee_debit: -1,
};
const accepted = {
  bank: ['credit', 'deposit_credit', 'settlement_credit', 'repair_debit', 'agency_fee_debit', 'owner_payout_debit', 'deposit_refund_debit', 'reversal_debit'],
  paybill: ['credit', 'settlement_debit', 'reversal_debit'],
};

export function statement(source, config, rail, { payoutOnly = false, inPeriodPayouts = false, accountLevel = false } = {}) {
  const rawRows = csv(source, statementHeaders, 240, { preserveFields: ['reference'] });
  const seen = new Map();
  const duplicates = [];
  const alias = rail === 'bank' ? config.bankAlias : config.paybillAlias;
  const rows = lineCheck(rawRows, row => {
    const { event_type: type, value_date: date } = row;
    requireInput(row.currency === 'KES' && row.account_alias === alias, 'The currency or account alias does not match this book.');
    requireInput(accepted[rail].includes(type) || accountLevel && ['transfer_credit', 'transfer_debit', 'external_credit', 'external_debit', 'bank_fee_debit'].includes(type), 'This movement type is unavailable for the selected account.');
    requireInput(config.mode === 'agency_managed' || !['agency_fee_debit', 'owner_payout_debit'].includes(type), 'Agency fee and owner payout movements require an agency book.');
    const payout = type === 'owner_payout_debit';
    const during = date >= config.start && date <= config.cutoff;
    requireInput(isDay(date) && (payout ? date > config.cutoff || inPeriodPayouts && during : during),
      'Use the reporting month for bank and PayBill movements. Confirm a post-cutoff payout against the approved statement.');
    requireInput(!payoutOnly || payout && date > config.cutoff, 'Use only post-cutoff owner payout rows in a confirmation file.');
    const amount = integer(row.amount_minor, 'the movement amount', true);
    requireInput(amount * directions[type] > 0, 'The movement amount has the wrong sign or is zero.');
    const key = identifier(row.transaction_key, 'a transaction key');
    const transfer = row.transfer_id ? identifier(row.transfer_id, 'a transfer ID') : '';
    requireInput((type.startsWith('settlement_') || type.startsWith('transfer_') || type === 'reversal_debit') === Boolean(transfer),
      'Provide a transfer ID for settlements and transfers or the original transaction key for a reversal.');
    const reference = row.reference ? receivedText(row.reference, 'a movement reference') : '';
    requireInput(type === 'credit' || reference, 'Add the source reference for this movement.');
    const time = row.occurred_at_eat || '';
    requireInput(!time || new RegExp('^' + date + 'T(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d\\+03:00$').test(time),
      'Use an EAT timestamp on the value date (for example 10:30:00+03:00).');
    const item = { key, rail, type, date, amount, reference, transfer, time };
    const prior = seen.get(key);
    if (prior) {
      requireInput(JSON.stringify(prior) === JSON.stringify(item), 'The same transaction key has conflicting evidence.');
      duplicates.push({ key, line: row.line });
      return null;
    }
    seen.set(key, item);
    return { ...item, line: row.line };
  }).filter(Boolean);
  return { rows, duplicates };
}

export function filePayload(input) {
  const filename = text(input?.name, 'a CSV filename', 120);
  requireInput(!/[/\\]/.test(filename) && /\.csv$/i.test(filename), 'Use a .csv filename.');
  const contents = input.csv;
  requireInput(typeof contents === 'string' && new TextEncoder().encode(contents).length <= MAX_FILE, 'Upload a UTF-8 CSV file up to 64 KB.');
  return { name: filename, contents, source: text(input?.source, 'the external evidence reference') };
}

export function statementBalances(input, approvedOpening = 0) {
  const opening = integer(input.opening, 'the external opening balance');
  requireInput(opening === approvedOpening, 'The external opening balance must equal the approved opening for this account.');
  return { opening, closing: integer(input.closing, 'the external closing balance') };
}
