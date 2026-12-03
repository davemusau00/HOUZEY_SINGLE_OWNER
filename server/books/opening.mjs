import { covers, unitName } from '../../shared/operations.mjs';
import { csv, filePayload, identifier, integer, isDay, requireInput, text } from './inputs.mjs';
import { tenantDetails } from './rollover.mjs';

const header = ['tenancy_id', 'bill_reference', 'issued_date', 'due_date', 'rent_arrears_minor', 'utility_arrears_minor',
  'deposit_held_minor', 'credit_held_minor', 'evidence_reference'];

function amounts(row) {
  return {
    rent: integer(row.rent_arrears_minor || '0', 'opening rent arrears'),
    water: integer(row.utility_arrears_minor || '0', 'opening utility arrears'),
    deposit: integer(row.deposit_held_minor || '0', 'opening deposit held'),
    credit: integer(row.credit_held_minor || '0', 'opening tenant credit held'),
  };
}

export function openingRegister(ctx) {
  return ctx.data.tenancies.map(lease => {
    const unit = ctx.data.units.find(row => row.id === lease.unit);
    const term = lease.terms.find(row => covers(row, ctx.asOf)) ?? lease.terms.filter(row => row.start <= ctx.asOf).at(-1);
    return unit && term ? { tenancy: lease.id, reference: term.reference, code: unit.code, block: unit.block, name: lease.name } : null;
  }).filter(Boolean);
}

export function previewOpening(config, input, register) {
  const file = filePayload(input);
  const cash = { bank: integer(input.bank, 'opening bank balance'), paybill: integer(input.paybill, 'opening PayBill balance') };
  const waterHeld = integer(input.waterHeld ?? 0, 'opening utility cash held');
  const feeOutstanding = integer(input.feeOutstanding ?? 0, 'opening agency fees');
  requireInput(config.mode === 'agency_managed' || feeOutstanding === 0, 'Owner-operated books cannot carry agency fees.');
  const rows = csv(file.contents, header, 200);
  const bills = new Set(), holds = new Map(), arrears = [];
  const byTenancy = new Map(register.map(row => [row.tenancy, row]));
  for (const row of rows) {
    const tenancy = byTenancy.get(row.tenancy_id);
    requireInput(tenancy, 'Line ' + row.line + ': choose a registered tenancy from this property.');
    const label = 'Line ' + row.line + ' (' + unitName(tenancy) + ')';
    const { rent, water, deposit, credit } = amounts(row);
    const evidence = text(row.evidence_reference, 'a source reference on ' + label, 180);
    requireInput(rent || water || deposit || credit, label + ' needs a nonzero balance.');
    if (rent || water) {
      const id = identifier(row.bill_reference, 'a unique prior bill reference');
      requireInput(!bills.has(id) && !id.startsWith('BILL-' + config.propertyCode + '-' + config.period.slice(2).replace('-', '') + '-'),
        label + ' has an existing bill reference.');
      requireInput(isDay(row.issued_date) && isDay(row.due_date) && row.issued_date <= row.due_date && row.issued_date < config.start,
        label + ' needs a dated bill issued before this month.');
      bills.add(id);
      arrears.push({ id, ...tenantDetails(tenancy), issueDate: row.issued_date, due: row.due_date, rent, water, evidence });
    }
    if (deposit || credit) {
      requireInput(!holds.has(tenancy.tenancy), label + ' repeats protected balances for a tenancy. File its held balances once.');
      holds.set(tenancy.tenancy, { ...tenantDetails(tenancy), deposit, credit, evidence });
    }
  }
  arrears.sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
  const held = [...holds.values()];
  const protectedCash = held.reduce((sum, row) => sum + row.deposit + row.credit, waterHeld);
  const available = cash.bank + cash.paybill - protectedCash - feeOutstanding;
  requireInput(Number.isSafeInteger(available) && available >= 0, 'Opening cash must cover deposits, tenant credits, reserved utilities and unpaid fees.');
  return { file, balances: { cash, arrears, holds: held, waterHeld, feeOutstanding, available, payouts: [], reversible: [] } };
}
