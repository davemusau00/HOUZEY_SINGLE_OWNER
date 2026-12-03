import { todayInKenya } from '../../shared/operations.mjs';
import { integer, requireInput, text } from './inputs.mjs';

export const movementKey = ({ rail, key }) => rail + ':' + key;

export function stagedRows(state) {
  return Object.values(state.statements).flatMap(file => file.rows.map(row => ({ ...row, evidence: row.sourceEvidence ??
    { id: file.id, key: row.externalKey ?? row.key, line: row.line, reference: row.reference } })));
}

export function matchesMovement(a, b) {
  return a.type === b.type && a.date === b.date && a.amount === b.amount && a.reference === b.reference &&
    a.rail === b.rail && a.key === b.key && a.transfer === b.transfer && a.sourceAccount === b.sourceAccount;
}

export function ledgerRows(state, verifiedOnly) {
  const staged = new Map(stagedRows(state).map(row => [movementKey(row), row]));
  const daily = state.daily ?? [];
  const unmatched = [];
  const recorded = [];
  for (const entry of daily) {
    const { movement } = entry;
    const key = movementKey(movement);
    const fileRow = staged.get(key);
    if (!fileRow || !matchesMovement(movement, fileRow)) unmatched.push(movement.externalKey ?? movement.key);
    staged.delete(key);
    for (const part of entry.parts) {
      recorded.push({ ...movement, id: part.id, key: entry.split || entry.parts.length > 1 ? movement.key + '#' + part.id : movement.key,
        amount: part.amount, dailyPart: part, destination: entry.destination, postedAt: part.at,
        externalKey: movement.externalKey ?? movement.key, groupKey: movement.key });
    }
  }
  for (const entry of state.dailyReversals ?? []) {
    const movement = entry.movement;
    const key = movementKey(movement);
    if (!staged.has(key) || !matchesMovement(movement, staged.get(key))) unmatched.push(movement.externalKey ?? movement.key);
    staged.delete(key);
    recorded.push({ ...movement, dailyPart: { revision: entry.revision, sequence: 0 },
      reversalId: entry.id, reversalTarget: entry.target, postedAt: entry.approvedAt });
  }
  return { unmatched, rows: verifiedOnly ? recorded : [...recorded, ...staged.values()] };
}

export function preserveVerifiedMovements(state) {
  const saved = new Map([...(state.daily ?? []), ...(state.dailyReversals ?? [])].map(row => [movementKey(row.movement), row.movement]));
  const conflict = stagedRows(state).find(row => saved.has(movementKey(row)) && !matchesMovement(saved.get(movementKey(row)), row));
  requireInput(!conflict, 'The statement changes a published movement (' + (conflict?.externalKey ?? conflict?.key) + '). Record a verified correction instead.', 409);
}

export function publishParts(state, input, context, member, targets, proof) {
  requireInput(input.confirm === true, 'Confirm the actual credit against independent bank or PayBill evidence.');
  const { rail, key } = input;
  requireInput(['bank', 'paybill'].includes(rail) && typeof key === 'string', 'Choose a staged credit from a receiving account.');
  const note = text(input.note, 'the independent source and any allocation reason', 300);
  const daily = state.daily ??= [];
  const existing = daily.find(row => row.movement.rail === rail && row.movement.key === key);
  const movement = existing?.movement ?? stagedRows(state).find(row => row.rail === rail && row.key === key);
  requireInput(movement && ['credit', 'deposit_credit'].includes(movement.type), 'Choose an incoming credit with staged statement evidence.', 404);
  requireInput(movement.date <= todayInKenya(), 'The confirmed value date must be today or earlier.');
  const unallocated = existing ? existing.parts.find(row => row.tenancy == null)?.amount ?? 0 : movement.amount;
  requireInput(unallocated > 0, 'This transaction is already fully verified and allocated.', 409);
  requireInput(!existing || !context.destination || existing.destination?.channelId === context.destination.channelId,
    'Keep the verified receiving destination when allocating held money.', 409);
  const requested = input.parts ?? [];
  requireInput(Array.isArray(requested) && requested.length <= 12, 'Use up to 12 distinct tenancy allocations.');
  const ids = new Set();
  let remaining = unallocated;
  const prefix = 'RCT-' + state.config.propertyCode + '-' + state.config.period.slice(2).replace('-', '') + '-V';
  const parts = requested.map((part, index) => {
    const tenancy = part?.tenancy;
    requireInput(targets.some(row => row.tenancy === tenancy) && !ids.has(tenancy), 'Choose each eligible tenancy once.');
    ids.add(tenancy);
    const amount = integer(part.amount, 'an allocation amount');
    requireInput(amount > 0 && amount <= remaining, 'Allocations must fit within the verified incoming amount.');
    remaining -= amount;
    const documentNumber = prefix + String(context.revision).padStart(4, '0') + String(index + 1).padStart(2, '0');
    return { id: context.id + '-' + index, documentNumber, tenancy, amount, revision: context.revision, sequence: index,
      at: context.at, actor: member.subject, note };
  });
  if (remaining > 0) parts.push({ id: context.id + '-held', tenancy: null, amount: remaining,
    revision: context.revision, sequence: parts.length, at: context.at, actor: member.subject, note });
  requireInput(!existing || requested.length, 'Choose a tenancy allocation for the held funds.');
  const destination = context.destination ?? null;
  const entry = existing ?? {
    id: context.id, movement, destination, verifiedBy: member.subject, verifiedAt: context.at, note, parts: [],
  };
  const earlier = entry.parts.filter(row => row.tenancy != null);
  // Keep the original physical movement identity even after its accounting allocation is split.
  const needsSplit = entry.split || earlier.length + parts.length > 1;
  requireInput(!needsSplit || !earlier.length || entry.split, 'The sealed original allocations cannot be split again.', 409);
  entry.split = needsSplit;
  entry.parts = [...earlier, ...parts];
  if (!existing) daily.push(entry);
  const issued = proof(state);
  for (const part of parts.filter(row => row.tenancy)) {
    const receipt = issued.receipts.find(row => row.id === part.documentNumber);
    requireInput(receipt, 'The current ledger could not allocate this transaction.', 409);
    const tenancy = targets.find(row => row.tenancy === part.tenancy);
    part.snapshot = {
      ...receipt, evidence: movement.evidence, tenant: tenancy.name, issuer: state.config.operator, property: state.config.property,
      issuerCode: state.config.propertyCode, period: state.config.period, issuedAt: context.at,
      balanceAfter: issued.outstandingBills.filter(row => row.tenancy === part.tenancy).reduce((sum, row) => sum + row.rent + row.water, 0),
      ...(entry.destination && { destination: entry.destination }),
    };
  }
  return { entry, receipts: parts.flatMap(row => row.snapshot ? [row.snapshot] : []) };
}
