import { integer, isDay, requireInput, text } from './inputs.mjs';
import { todayInKenya } from '../../shared/operations.mjs';

export function changeAdjustment(state, action, input, context, member, project) {
  const requests = state.adjustmentRequests ??= [];
  const note = text(input.note, 'the accounting reason and source reference', 320);
  if (action === 'request-adjustment') {
    requireInput(['owner', 'maker'].includes(member.role), 'The finance preparer requests the adjustment.', 403);
    const proof = project(state);
    const bill = [...proof.bills, ...proof.outstandingBills].find(row => row.id === input.bill);
    requireInput(bill, 'Choose an issued bill or an outstanding prior bill.', 404);
    requireInput(['rent', 'water'].includes(input.component) && ['credit', 'debit'].includes(input.direction),
      'Choose a rent or utility debit or credit.');
    const amount = integer(input.amount, 'the adjustment amount');
    requireInput(amount > 0, 'Enter a positive adjustment amount.');
    requireInput(isDay(input.date) && input.date >= state.config.start && input.date <= state.config.cutoff && input.date <= todayInKenya(),
      'Choose a date in this reporting month on or before today.');
    const prior = requests.find(row => row.status === 'review' && row.bill === bill.id && row.component === input.component);
    requireInput(!prior, 'Review the pending adjustment for this charge first.', 409);
    const proposal = { id: context.id, at: context.at, maker: member.subject, status: 'review', bill: bill.id, tenancy: bill.tenancy,
      date: input.date, component: input.component, amount: input.direction === 'credit' ? -amount : amount, note };
    requests.push(proposal);
    return { state, summary: 'Bill adjustment submitted for independent review', event: proposal };
  }

  const proposal = requests.find(row => row.id === input.id);
  requireInput(proposal?.status === 'review', 'This adjustment has already been reviewed.', 409);
  requireInput(proposal.maker !== member.subject && (state.config.mode === 'owner_managed' || member.role === 'reviewer'),
    'A separate authorised account must review this adjustment.', 403);
  requireInput(['approve', 'return'].includes(input.decision), 'Choose approve or return.');
  const review = { by: member.subject, at: context.at, note };
  if (input.decision === 'approve') {
    requireInput(input.confirm === true, 'Confirm the basis and amount of this adjustment.');
    const number = 'ADJ-' + state.config.propertyCode + '-' + state.config.period.slice(2).replace('-', '') + '-' + String(context.revision).padStart(4, '0');
    const adjustment = { ...proposal, id: number, source: proposal.id, status: 'approved', review, revision: context.revision };
    (state.adjustments ??= []).push(adjustment);
    requireInput(project(state).adjustments?.some(row => row.id === number),
      'The charge changed or the credit exceeds its unpaid amount. Check the latest verified balance.', 409);
    Object.assign(proposal, { status: 'approved', review, number });
    return { state, summary: 'Bill adjustment posted', event: proposal, alert: { kind: 'adjustment', documents: [adjustment] } };
  }
  Object.assign(proposal, { status: 'returned', review });
  return { state, summary: 'Bill adjustment returned', event: proposal };
}
