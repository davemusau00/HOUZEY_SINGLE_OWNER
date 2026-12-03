import { moneyRoles, todayInKenya } from '../../shared/operations.mjs';
import { identifier, isDay, memo, requireInput, text } from '../books/inputs.mjs';
import { visibleRepair } from './access.mjs';

export const expenseRequestRoles = ['operator', 'finance', 'manager', 'caretaker'];

export function expenseRequests({ member, data }) {
  if (!expenseRequestRoles.includes(member.role)) return [];
  return (data.expenseRequests ?? []).filter(row => member.role !== 'caretaker' ||
    row.maker === member.subject && member.units.includes(row.unit));
}

function amount(value) {
  requireInput(Number.isSafeInteger(value) && value > 0 && value <= 100_000_000_000, 'Enter a positive amount in KES.');
  return value;
}

function requestDetails(ctx, input, unit) {
  const repair = input.repair ? ctx.data.repairs.find(row => row.id === input.repair && row.unit === unit && visibleRepair(ctx, row)) : null;
  requireInput(!input.repair || repair, 'Choose a visible repair for this unit.');
  return {
    unit, repair: repair?.id ?? null, title: text(input.title, 'an expense description', 120),
    supplier: text(input.supplier, 'the supplier name', 90), quote: text(input.quote, 'a quote or evidence reference', 100),
    detail: memo(input.detail, 'the reason for the request', 500), amount: amount(input.amount),
  };
}

export function applyExpenseRequest(ctx, action, input, at, notify) {
  const { data, member, owner } = ctx;
  const review = moneyRoles.includes(member.role);
  const finance = [owner.subject, ...data.grants.filter(row => row.active && row.role === 'finance').map(row => row.subject)];
  const financeNotice = (title, id) => notify(finance, title, 'owner-finance', id);
  const rows = data.expenseRequests ??= [];
  let row;
  let note = '';
  if (action === 'spend-request') {
    requireInput(member.role === 'caretaker' && member.units.includes(input.unit), 'Request spending only for a unit assigned to you.', 403);
    requireInput(rows.length < 180, 'This property has reached its expense request limit.', 409);
    row = { ...requestDetails(ctx, input, input.unit), id: crypto.randomUUID(), maker: member.subject,
      requestedBy: member.name, at, status: 'review', history: [] };
    rows.push(row);
    financeNotice('Caretaker expense needs approval', row.id);
  } else {
    row = expenseRequests(ctx).find(item => item.id === input.id);
    requireInput(row, 'This expense request is unavailable.', 404);
    if (action === 'spend-review') {
      requireInput(review && row.maker !== member.subject, 'An independent finance user must review the request.', 403);
      requireInput(row.status === 'review', 'This request is no longer waiting for review.', 409);
      requireInput(['approved', 'returned', 'rejected'].includes(input.decision), 'Choose approve, return or reject.');
      row.status = input.decision;
      note = memo(input.note, 'a reason for the decision', 500);
      if (row.status === 'approved') row.approved = row.amount;
    } else if (action === 'spend-resubmit') {
      requireInput(member.role === 'caretaker' && row.maker === member.subject && ['returned', 'approved'].includes(row.status),
        'Only the caretaker can revise a returned or approved request before submitting an invoice.', 403);
      note = 'Previous request · ' + row.amount / 100 + ' KSh';
      Object.assign(row, requestDetails(ctx, input, row.unit), { status: 'review', approved: null });
      financeNotice('Caretaker expense revised for approval', row.id);
    } else if (action === 'spend-incur') {
      requireInput(member.role === 'caretaker' && row.maker === member.subject && row.status === 'approved', 'The caretaker can add an invoice after approval.', 403);
      const actual = amount(input.amount);
      requireInput(actual <= row.approved, 'This invoice exceeds approval. Request a revised amount first.');
      requireInput(isDay(input.date) && input.date <= todayInKenya(), 'Enter the invoice date up to today.');
      const reference = identifier(input.reference, 'the supplier invoice reference').toUpperCase();
      requireInput(!data.expenses.some(item => item.reference === reference) && !rows.some(item =>
        item !== row && item.actual?.reference === reference && ['incurred', 'recorded'].includes(item.status)),
      'This invoice reference is already in the property’s records.', 409);
      row.actual = { amount: actual, reference, date: input.date, evidence: text(input.evidence, 'where finance can verify the invoice', 160) };
      row.status = 'incurred';
      financeNotice('Caretaker invoice needs verification', row.id);
    } else {
      requireInput(review && row.maker !== member.subject, 'An independent finance user must verify the invoice.', 403);
      requireInput(row.status === 'incurred', 'This invoice is no longer waiting for verification.', 409);
      requireInput(['verified', 'returned'].includes(input.decision), 'Choose verify or return the invoice.');
      note = memo(input.note, 'the verification note', 500);
      if (input.decision === 'verified') {
        requireInput(!data.expenses.some(item => item.reference === row.actual.reference), 'This invoice reference is already in the property’s expenses.', 409);
        row.expenseId = crypto.randomUUID();
        data.expenses.push({
          id: row.expenseId, amount: row.actual.amount, reference: row.actual.reference, title: row.title, repair: row.repair,
          maker: row.maker, at, status: 'approved', requestId: row.id, invoiceDate: row.actual.date,
          review: { note, at, by: member.name },
        });
        row.status = 'recorded';
      } else {
        note = row.actual.reference + ' · ' + note;
        row.actual = null;
        row.status = 'approved';
      }
    }
    if (review) notify([row.maker], 'Expense request updated', 'portal', row.id);
  }
  const summary = { review: 'Expense request submitted', approved: 'Spending authorization saved',
    returned: 'Expense request returned', rejected: 'Expense request declined', incurred: 'Invoice submitted for verification',
    recorded: 'Verified invoice added to property expenses' }[row.status];
  row.history.push({ status: row.status, by: member.name, at, note });
  return { summary, target: row.id };
}
