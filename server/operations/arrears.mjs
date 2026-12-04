import { moneyRoles, todayInKenya } from '../../shared/operations.mjs';
import { integer, requireInput, text } from '../books/inputs.mjs';
import { bookPropertyId } from '../db/queries.mjs';
import { propertyBooks, proofFor } from './book-data.mjs';

async function arrearsPosition(db, propertyId) {
  const period = todayInKenya().slice(0, 7);
  const book = (await propertyBooks(db, propertyId)).find(row => row.state.config.period <= period);
  return { book, period, bills: book ? proofFor(book.state).outstandingBills ?? [] : [] };
}

function disputedAmount(disputes, bill) {
  return disputes.filter(row => row.bill === bill && row.status === 'open').reduce((total, row) => total + row.amount, 0);
}

export async function arrearsView(db, ctx) {
  const { role, scope } = ctx.member;
  if (role !== 'tenant' && !moneyRoles.includes(role)) return null;
  const { bills } = await arrearsPosition(db, ctx.id);
  const scopedDisputes = (ctx.data.disputes ?? []).filter(row => role !== 'tenant' || row.tenancy === scope);
  const disputes = scopedDisputes.map(row => role === 'tenant' ? ({
    ...row, review: row.review && { at: row.review.at, note: row.review.note },
    history: (row.history ?? [{ status: 'open', at: row.at }, ...(row.review ? [{ status: row.status, at: row.review.at, note: row.review.note }] : [])])
      .map(({ status, at, note }) => ({ status, at, note })),
  }) : row);
  const today = todayInKenya();
  return { disputes, disputedTotal: scopedDisputes.filter(row => row.status === 'open').reduce((sum, row) => sum + row.amount, 0),
    bills: bills.filter(row => role === 'tenant' ? row.tenancy === scope : row.due < today)
    .map(row => ({ id: row.id, due: row.due, amount: row.rent + row.water, unit: [row.block, row.code].filter(Boolean).join(' / '),
      disputed: Math.min(row.rent + row.water, disputedAmount(disputes, row.id)),
      reminded: (ctx.data.reminders ?? []).some(nudge => nudge.bill === row.id && nudge.day === today) })) };
}

export async function applyArrears(db, ctx, action, input, at, emit, tenants, finance) {
  const { member, data } = ctx;
  const disputes = data.disputes ??= [];
  const authorised = moneyRoles.includes(member.role);
  if (action === 'dispute-review') {
    requireInput(authorised, 'Only authorised finance can review disputes.', 403);
    const dispute = disputes.find(row => row.id === input.id);
    requireInput(dispute?.status === 'open', 'This dispute is no longer open.', 409);
    requireInput(['resolved', 'rejected'].includes(input.decision), 'Choose resolved or rejected.');
    dispute.status = input.decision;
    dispute.review = { at, by: member.name, note: text(input.note, 'a resolution the tenant can read', 320) };
    (dispute.history ??= [{ status: 'open', at: dispute.at, by: '' }]).push({ status: dispute.status, at, by: member.name, note: dispute.review.note });
    emit(tenants(dispute.tenancy), 'Bill dispute reviewed', 'portal', dispute.id);
    return { summary: 'Bill dispute ' + dispute.status, target: dispute.id };
  }

  requireInput(action === 'dispute-open' ? member.role === 'tenant' : authorised,
    'Your property role cannot take this action.', 403);
  const { book, period, bills } = await arrearsPosition(db, ctx.id);
  const bill = bills.find(row => row.id === input.bill && (authorised || row.tenancy === member.scope));
  requireInput(bill, 'This bill has no available outstanding balance.', 404);
  // Guard the operation and its audit event against a concurrently posted payment or newly issued month.
  const bookVersion = { id: book.id, revision: book.version, period };
  const available = Math.max(0, bill.rent + bill.water - disputedAmount(disputes, bill.id));
  if (action === 'dispute-open') {
    const amount = integer(input.amount, 'the amount under dispute');
    requireInput(amount > 0 && amount <= available, 'Choose an amount within the remaining undisputed balance.');
    const dispute = { id: crypto.randomUUID(), bill: bill.id, tenancy: bill.tenancy, amount, at, status: 'open',
      note: text(input.note, 'a reason and evidence reference', 320), history: [{ status: 'open', at, by: member.name }] };
    disputes.push(dispute);
    emit(finance, 'Bill dispute awaiting review', 'payments', dispute.id);
    return { summary: 'Bill dispute submitted', target: dispute.id, bookVersion };
  }

  const day = todayInKenya();
  requireInput(bill.due < day && available > 0, 'This bill has no overdue undisputed balance.', 409);
  requireInput(input.amount === available, 'The reminder amount changed. Refresh and review the verified balance.', 409);
  const reminders = data.reminders ??= [];
  requireInput(!reminders.some(row => row.day === day && row.bill === bill.id), 'A reminder for this bill was already sent today.', 409);
  const recipients = tenants(bill.tenancy);
  requireInput(recipients.length, 'Activate the tenant’s portal access before sending a reminder.', 409);
  const locale = data.tenancies.find(row => row.id === bill.tenancy)?.locale === 'sw' ? 'sw' : 'en';
  const amount = new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES' }).format(available / 100);
  const title = locale === 'sw' ? 'Kumbusho la bili ya kodi' : 'Rent bill reminder';
  const body = locale === 'sw' ? `Bili ${bill.id} ina salio la ${amount}. Angalia salio lako la sasa kabla ya kulipa.` :
    `Bill ${bill.id} has ${amount} overdue as of ${day}. Check your current verified balance before paying.`;
  const id = crypto.randomUUID();
  reminders.push({ id, bill: bill.id, day, amount: available, tenancy: bill.tenancy });
  data.deliveries.push({ id, tenancy: bill.tenancy, title, body, locale, at, status: 'delivered', attempts: [{ at, result: 'delivered' }] });
  emit(recipients, title, 'portal', id);
  return { summary: 'Reminder delivered in the tenant portal', target: id, bookVersion };
}

export const latestIssuedVersion = `(select b.id || ':' || b.version from pilot_book b where ${bookPropertyId}=?
  and json_type(b.state_json,'$.issued')='object' and json_extract(b.state_json,'$.config.period')<=?
  order by json_extract(b.state_json,'$.config.period') desc, b.id limit 1)`;
