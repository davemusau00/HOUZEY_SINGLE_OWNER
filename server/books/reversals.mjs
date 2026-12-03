import { movementKey, matchesMovement, stagedRows } from './daily.mjs';
import { requireInput, text } from './inputs.mjs';
import { todayInKenya } from '../../shared/operations.mjs';

export function reversalRemainder(receipt) {
  return { amount: receipt.amount, credit: receipt.credit, deposit: receipt.deposit, rent: receipt.rent, water: receipt.water,
    allocations: (receipt.allocations ?? receipt.reopen?.map(row => ({ bill: row.id, rent: row.rent, water: row.water })) ?? []).map(row => ({ ...row })) };
}

export function takeReversal(prior, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > prior.amount) return null;
  const remainder = { ...prior, amount: prior.amount - amount, allocations: prior.allocations.map(row => ({ ...row })) };
  const result = { amount, credit: 0, deposit: 0, rent: 0, water: 0, allocations: [] };
  let left = amount;
  for (const key of ['credit', 'deposit']) {
    result[key] = Math.min(left, remainder[key]);
    remainder[key] -= result[key];
    left -= result[key];
  }
  for (const row of [...remainder.allocations].reverse()) {
    if (!left) break;
    const water = Math.min(row.water, left);
    const rent = Math.min(row.rent, left - water);
    if (rent || water) {
      row.rent -= rent;
      row.water -= water;
      left -= rent + water;
      result.allocations.push({ bill: row.bill, rent, water });
      result.rent += rent;
      result.water += water;
    }
  }
  if (left) return null;
  remainder.rent -= result.rent;
  remainder.water -= result.water;
  return { result, remainder };
}

export function reviewReversal(state, action, input, context, member, publishedProof) {
  const requests = state.reversalRequests ??= [];
  const confirmed = state.dailyReversals ??= [];
  const note = text(input.note, 'the verified source and reversal reason', 320);
  if (action === 'request-reversal') {
    requireInput(['owner', 'maker'].includes(member.role), 'The finance preparer requests the reversal.', 403);
    const movement = stagedRows(state).find(row => row.rail === input.rail && row.key === input.key && row.type === 'reversal_debit');
    requireInput(movement, 'Stage the original external debit before requesting its reversal.', 404);
    requireInput(movement.date <= todayInKenya(), 'Choose a confirmed debit on or before today.');
    const key = movementKey(movement);
    requireInput(![...requests.filter(row => row.status === 'review'), ...confirmed].some(row => movementKey(row.movement) === key),
      'This movement is already waiting for review or was approved.', 409);
    const proposal = { id: context.id, movement, target: input.receipt ? text(input.receipt, 'a receipt number', 80) : null,
      note, maker: member.subject, at: context.at, status: 'review' };
    requests.push(proposal);
    return { state, summary: 'Payment reversal submitted for independent review', event: proposal };
  }

  const proposal = requests.find(row => row.id === input.id);
  requireInput(proposal?.status === 'review', 'This reversal has already been reviewed.', 409);
  requireInput(proposal.maker !== member.subject && (state.config.mode === 'owner_managed' || member.role === 'reviewer'),
    'A separate authorised account must review the reversal.', 403);
  requireInput(['approve', 'return'].includes(input.decision), 'Choose approve or return.');
  let correction = [];
  if (input.decision === 'approve') {
    requireInput(input.confirm === true, 'Confirm the actual debit and the intended receipt.');
    const movement = stagedRows(state).find(row => movementKey(row) === movementKey(proposal.movement));
    requireInput(movement && matchesMovement(movement, proposal.movement), 'The external evidence changed. Return and restage this reversal.', 409);
    const reversal = { id: 'COR-' + state.config.propertyCode + '-' + state.config.period.slice(2).replace('-', '') + '-' + String(context.revision).padStart(4, '0'),
      movement: proposal.movement, target: proposal.target, approvedBy: member.subject, approvedAt: context.at, revision: context.revision, note };
    confirmed.push(reversal);
    correction = publishedProof(state).reversals.filter(row => row.key === reversal.movement.key);
    requireInput(correction.length && correction.reduce((sum, row) => sum + row.amount, 0) === -movement.amount,
      'This debit exceeds the original receipt or the remaining verified allocation. Choose the exact receipt for a split payment.', 409);
  }
  Object.assign(proposal, { status: input.decision === 'approve' ? 'approved' : 'returned', reviewedBy: member.subject, reviewedAt: context.at, review: note });
  return { state, summary: input.decision === 'approve' ? 'Payment correction posted' : 'Payment correction returned',
    alert: { kind: 'correction', documents: correction }, event: { ...proposal, correction } };
}
