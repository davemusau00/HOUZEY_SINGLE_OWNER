import { csvCell, overlaps, unitOccupancy } from '../../shared/operations.mjs';
import { filePayload, identifier, periodDates, PilotError, rentRoll, requireInput, text } from '../books/inputs.mjs';
import { digest } from '../books/commands.mjs';
import { all, one, bookPropertyId } from '../db/queries.mjs';
import { operationWrite } from './write.mjs';
import { applicableTerms, billingReadings, calcBill } from './billing-policy.mjs';
import { destinationForDate } from './collections.mjs';
import { validateHouseNumber } from '../../shared/collection-reference.mjs';

const importRoles = ['operator', 'manager'];
const canImport = ctx => requireInput(importRoles.includes(ctx.member.role), 'Your property role cannot manage register imports.', 403);

export function unitDetails(input, prior) {
  const floor = input.floor ?? prior?.floor ?? '';
  const houseNumber = input.houseNumber ?? prior?.houseNumber ?? '';
  return {
    block: input.block ? identifier(input.block, 'the block label', 32).toUpperCase() : '',
    code: identifier(input.code, 'the unit label', 32).toUpperCase(),
    houseNumber: houseNumber ? validateHouseNumber(houseNumber) : '',
    floor: floor ? text(floor, 'the floor', 32) : '',
    type: input.type ? text(input.type, 'the unit type', 65) : '',
  };
}

export function sameUnitLocation(a, b) {
  return a.block.toUpperCase() === b.block.toUpperCase() && a.code.toUpperCase() === b.code.toUpperCase();
}

export function addUnit(data, details, rent) {
  requireInput(data.units.length < 100, 'This register supports up to 100 units.');
  const unit = { id: crypto.randomUUID(), ...details, rent };
  data.units.push(unit);
  return unit;
}

export async function filedRegister(db, id) {
  const row = await one(db, "select b.id, json_extract(b.state_json,'$.rentFile') as file, json_extract(b.state_json,'$.config.period') as period from pilot_book b where " + bookPropertyId + "=? and json_type(b.state_json,'$.issued')='object' order by period desc limit 1", id);
  return row ? { bookId: row.id, period: row.period, ...JSON.parse(row.file) } : null;
}

export function mergeRegister(data, rows) {
  for (const row of rows) {
    requireInput(!row.billingDetail, 'Import a historical register with monthly lease amounts. Calculated bill rows are saved with the billing book.');
    const existing = data.units.find(unit => unit.id === row.id);
    requireInput(existing || !data.units.some(unit => sameUnitLocation(unit, row)),
      'A unit code already exists under a different ID. Review the register before importing.');
    if (!existing) data.units.push({ id: row.id, block: row.block, code: row.code, houseNumber: row.houseNumber ?? '', type: '', rent: row.rent });
    if (row.status !== 'occupied' || data.tenancies.some(lease => lease.id === row.tenancy)) continue;
    requireInput(!data.tenancies.some(lease => lease.terms.some(term =>
      (lease.unit === row.id || term.reference === row.reference) && overlaps(term, row.leaseStart, row.leaseEnd))),
      'An existing tenancy or collection reference overlaps the imported record for ' + row.code + '.');
    data.tenancies.push({
      id: row.tenancy, unit: row.id, name: row.name, contact: row.contact, locale: row.locale, movedOut: null,
      terms: [{ start: row.leaseStart, end: row.leaseEnd, rent: row.rent, water: row.water, deposit: row.deposit,
        reference: row.reference, dueDay: Number(row.due.slice(-2)) }],
      ...(row.referenceHistory?.length && { collectionReferences: row.referenceHistory.map(mapping => ({ tenancy: row.tenancy,
        channelId: mapping.channelId || null, reference: mapping.reference, effectiveFrom: mapping.effectiveFrom,
        effectiveTo: mapping.effectiveTo, status: 'historical', source: 'register-import', destination: {
          id: mapping.channelId || null, accountId: mapping.accountId || null, paybill: mapping.paybill || '',
          fields: mapping.reference,
        } })) }),
    });
  }
}

async function inspectImport(db, ctx, input) {
  canImport(ctx);
  const { period } = input;
  const dates = periodDates(period);
  const file = filePayload({ ...input, source: 'Verified register import' });
  const hash = await digest(file.contents);
  const prior = await one(db, 'select id, imported_at from erp_register_import where property_id=? and period=? and content_hash=?', ctx.id, period, hash);
  const issues = [];
  let rows = [];
  try { rows = rentRoll(file.contents, { ...ctx.config, ...dates, period }, issues); }
  catch (error) {
    if (!(error instanceof PilotError)) throw error;
    issues.push({ line: null, message: error.message });
  }
  const candidate = { units: [...ctx.data.units], tenancies: [...ctx.data.tenancies] };
  const preview = [];
  for (const row of rows) {
    const unit = candidate.units.find(unit => unit.id === row.id);
    const lease = candidate.tenancies.find(lease => lease.id === row.tenancy);
    const unitCount = candidate.units.length;
    const leaseCount = candidate.tenancies.length;
    try {
      if (!prior) {
        requireInput(!unit || sameUnitLocation(unit, row), 'This source unit ID is already used for another unit label or block.');
        requireInput(!lease || lease.unit === row.id, 'This source tenancy ID is already linked to another unit.');
        requireInput(unit || unitCount < 100, 'This register supports up to 100 units.');
        mergeRegister(candidate, [row]);
      }
      preview.push({
        line: row.line, block: row.block, unit: row.code, occupancy: row.status,
        addUnit: candidate.units.length > unitCount, addLease: candidate.tenancies.length > leaseCount,
      });
    } catch (error) {
      if (!(error instanceof PilotError)) throw error;
      candidate.units.length = unitCount;
      candidate.tenancies.length = leaseCount;
      issues.push({ line: row.line, message: error.message });
    }
  }
  const unitsAdded = candidate.units.length - ctx.data.units.length;
  const leasesAdded = candidate.tenancies.length - ctx.data.tenancies.length;
  return { file, candidate, result: {
    period, hash, version: ctx.version, rows: preview, issues: issues.sort((a, b) => a.line - b.line),
    unitsAdded, leasesAdded, prior,
  } };
}

export async function previewRegisterImport(db, ctx, input) {
  return (await inspectImport(db, ctx, input)).result;
}

export async function commitRegisterImport(db, ctx, input, at) {
  const { file, candidate, result } = await inspectImport(db, ctx, input);
  requireInput(result.hash === input.previewHash, 'Preview this CSV before confirming the import.', 409);
  if (result.prior) return { summary: 'This register import is already recorded', target: result.prior.id };
  requireInput(!result.issues.length, 'Correct the validation issues before importing.');
  const id = crypto.randomUUID();
  Object.assign(ctx.data, candidate);
  const write = operationWrite(db, ctx, 'insert into erp_register_import(id,property_id,period,filename,content_hash,contents,imported_by,imported_at,units_added,leases_added) select ?,?,?,?,?,?,?,?,?,? where ',
    [id, ctx.id, result.period, file.name, result.hash, file.contents, ctx.member.subject, at, result.unitsAdded, result.leasesAdded]);
  return { summary: 'Register import recorded', target: id, writes: [write] };
}

export function recentRegisterImports(db, ctx) {
  canImport(ctx);
  return all(db, 'select id, period, filename, imported_at as imported, units_added as units, leases_added as tenancies from erp_register_import where property_id=? order by imported_at desc limit 10', ctx.id);
}

export async function registerImportSource(db, ctx, id) {
  canImport(ctx);
  const row = await one(db, 'select filename, contents from erp_register_import where property_id=? and id=?', ctx.id, id);
  requireInput(row, 'This register source is unavailable.', 404);
  return row;
}

export async function generateRoll(db, ctx, period) {
  const { start, next, cutoff } = periodDates(period);
  requireInput(['operator', 'finance'].includes(ctx.member.role), 'The property operator stages a rent roll.', 403);
  requireInput(ctx.data.units.length > 0, 'Add units or import the filed register before staging bills.');
  const quote = row => row.map(csvCell).join(',');
  const header = 'source_unit_id,source_lease_id,property_code,block_code,unit_code,house_number,building_code,collection_channel_id,collection_account_id,collection_channel_label,collection_paybill,unit_status,lease_start,lease_end_exclusive,tenant_contact_alias,verified_contact_record_ref,preferred_locale,currency,rent_minor,utility_minor,deposit_required_minor,due_day,old_collection_reference,collection_reference_history,owner_mandate_ref,billed_from,billed_until,billed_due,billing_detail';
  const policy = ctx.data.billing?.active ?? {};
  const readings = await billingReadings(db, ctx.id, start, policy);
  const { propertyCode, mandate } = ctx.config;
  let skipped = 0;
  const rows = ctx.data.units.flatMap(unit => {
    const groups = applicableTerms(ctx.data, unit, start, next);
    if (!groups.length) {
      if (unit.rent == null || unitOccupancy(unit, false, cutoff) !== 'vacant') {
        skipped++;
        return [];
      }
      return [quote([unit.id, '', propertyCode, unit.block, unit.code, unit.houseNumber ?? '', '', '', '', '', '', 'vacant', '', '', '', '', '', 'KES', unit.rent, 0, 0, '', '', '', mandate, '', '', '', ''])];
    }
    return groups.map(terms => {
      const { rent, water, from, until, first, last, lease, partial, detail } = calcBill({ unit, terms, start, next, policy, readings });
      const baseDue = period + '-' + String(first.dueDay).padStart(2, '0');
      const billedDue = partial && baseDue < from ? from : baseDue;
      const mappingDate = billedDue;
      const destination = destinationForDate(ctx.data.collection, lease, unit, ctx.config.property, mappingDate);
      const reference = destination?.fields ?? last.reference;
      const referenceHistory = (lease.collectionReferences ?? []).filter(row => ['approved', 'historical'].includes(row.status))
        .map(row => ({ reference: row.reference ?? row.destination?.fields, channelId: row.destination?.id ?? row.channelId ?? '',
          accountId: row.destination?.accountId ?? '', paybill: row.destination?.paybill ?? '',
          effectiveFrom: row.effectiveFrom, effectiveTo: row.effectiveTo ?? null }))
        .filter(row => row.reference);
      return quote([unit.id, lease.id, propertyCode, unit.block, unit.code, unit.houseNumber ?? '', destination?.buildingCode ?? '',
        destination?.id ?? '', destination?.accountId ?? '', destination?.label ?? '', destination?.paybill ?? '', 'occupied', first.start, last.end, lease.name,
        lease.contact, lease.locale, 'KES', rent, water, first.deposit, first.dueDay, reference, JSON.stringify(referenceHistory), mandate,
        partial ? from : '', partial ? until : '', partial ? billedDue : '', detail]);
    });
  });
  requireInput(rows.length, 'No units are ready for this rent draft. Check tenancy details or enter the usual rent for a vacant unit.');
  const source = 'Property register revision ' + ctx.version + (policy.id ? ' · Approved billing policy ' + policy.id : '') +
    (skipped ? ' · ' + skipped + (skipped === 1 ? ' unit still to check' : ' units still to check') : '');
  return { name: 'register-' + period + '.csv', source, csv: [header, ...rows].join('\n') + '\n' };
}
