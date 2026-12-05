import { moneyRoles, todayInKenya } from '../../shared/operations.mjs';
import { integer, isDay, memo, requireInput, text } from '../books/inputs.mjs';
import { bookPropertyId } from '../db/queries.mjs';
import { propertyBooks, proofFor, receiptTenancy } from './book-data.mjs';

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
  const tenancyPromises = (ctx.data.promises ?? []).filter(row => role !== 'tenant' || row.tenancy === scope);
  const promises = role === 'tenant' ? tenancyPromises.map(({ id, tenancy, bill, amount, promisedDate, followUpDue, status, at }) =>
    ({ id, tenancy, bill, amount, promisedDate, followUpDue, status, at })) : tenancyPromises;
  return { disputes, promises, disputedTotal: scopedDisputes.filter(row => row.status === 'open').reduce((sum, row) => sum + row.amount, 0),
    bills: bills.filter(row => role === 'tenant' ? row.tenancy === scope : row.due < today)
    .map(row => ({ id: row.id, ...(role !== 'tenant' && { tenancy: row.tenancy }), due: row.due, amount: row.rent + row.water, unit: [row.block, row.code].filter(Boolean).join(' / '),
      disputed: Math.min(row.rent + row.water, disputedAmount(disputes, row.id)),
      reminded: (ctx.data.reminders ?? []).some(nudge => nudge.bill === row.id && nudge.day === today) })) };
}

function validDay(value, label) {
  requireInput(isDay(value), 'Enter a valid ' + label + '.');
  return value;
}

function followupOwner(ctx, subject, tenancy) {
  const lease = ctx.data.tenancies.find(row => row.id === tenancy);
  const unit = ctx.data.units.find(row => row.id === lease?.unit);
  const owner = ctx.owner.subject === subject ? ctx.owner : null;
  const grant = ctx.data.grants.find(row => row.active && row.subject === subject && ['operator', 'manager', 'finance', 'caretaker'].includes(row.role));
  const target = owner ?? grant;
  requireInput(target, 'Choose an active follow-up owner.', 404);
  if (target.role === 'caretaker') requireInput((target.units ?? []).includes(unit?.id), 'Assign this unit to the caretaker first.', 403);
  return target;
}

async function currentUnpaidBill(db, ctx, billId, tenancy) {
  const { book, bills } = await arrearsPosition(db, ctx.id);
  const bill = bills.find(row => row.id === billId && row.tenancy === tenancy);
  requireInput(bill, 'Choose an outstanding bill for this tenancy.', 404);
  const disputed = disputedAmount(ctx.data.disputes ?? [], bill.id);
  return { book, bill, available: Math.max(0, bill.rent + bill.water - disputed) };
}

async function applyPromise(db, ctx, action, input, at, emit, tenants) {
  const { member, data } = ctx;
  const promises = data.promises ??= [];
  if (action === 'promise-create') {
    requireInput(moneyRoles.includes(member.role), 'Only the property operator or finance role can create a payment promise.', 403);
    requireInput(promises.length < 1000, 'This property has reached the collection promise storage limit.', 409);
    const tenancy = data.tenancies.find(row => row.id === input.tenancy);
    requireInput(tenancy, 'Choose a tenancy in this property.', 404);
    const { book, bill, available } = await currentUnpaidBill(db, ctx, input.bill, tenancy.id);
    const amount = integer(input.amount, 'the promised amount');
    requireInput(amount > 0 && amount <= available, 'The promised amount must fit the current undisputed balance.', 409);
    const promisedDate = validDay(input.promisedDate, 'promised payment date');
    const followUpDue = validDay(input.followUpDue, 'follow-up date');
    const today = todayInKenya();
    requireInput(promisedDate >= today && followUpDue >= today && followUpDue <= promisedDate, 'Choose a future promise date and a follow-up date no later than the promise.');
    requireInput(!promises.some(row => row.bill === bill.id && ['open', 'missed'].includes(row.status)), 'This bill already has an open collection promise.', 409);
    const assigned = followupOwner(ctx, input.assignedTo || member.subject, tenancy.id);
    const note = memo(input.note, 'the collection note', 320, false);
    const row = { id: crypto.randomUUID(), tenancy: tenancy.id, bill: bill.id, amount, promisedDate, followUpDue,
      assignedTo: assigned.subject, status: 'open', at, note, contacts: [], evidence: [],
      history: [{ status: 'open', at, by: member.name, note: 'Promise recorded' }] };
    promises.push(row);
    emit(tenants(tenancy.id), 'Payment promise recorded', 'portal', row.id);
    return { summary: 'Payment promise recorded; the verified balance is unchanged', target: row.id,
      bookVersion: { id: book.id, revision: book.version, period: book.state.config.period } };
  }
  const row = promises.find(item => item.id === input.id);
  requireInput(row, 'This collection follow-up is unavailable.', 404);
  if (action === 'promise-contact') {
    const caretaker = member.role === 'caretaker';
    requireInput(moneyRoles.includes(member.role) || caretaker && row.assignedTo === member.subject,
      'Only finance or the assigned caretaker can record this contact.', 403);
    requireInput(['open', 'missed'].includes(row.status), 'This promise is no longer active.', 409);
    const kind = input.kind;
    requireInput(['call', 'visit', 'message'].includes(kind), 'Choose a call, visit or message.');
    requireInput(row.contacts.length < 100, 'This promise has reached the contact history limit.', 409);
    const note = memo(input.note, 'the contact or visit outcome', 320);
    const contact = { id: crypto.randomUUID(), kind, note, at, by: member.name, actor: member.subject };
    row.contacts.push(contact);
    if (input.followUpDue) {
      const followUpDue = validDay(input.followUpDue, 'follow-up date');
      requireInput(followUpDue >= todayInKenya(), 'The follow-up date cannot be in the past.');
      requireInput(row.status === 'missed' || followUpDue <= row.promisedDate, 'Schedule the follow-up no later than the promised payment date.');
      row.followUpDue = followUpDue;
    }
    row.history.push({ status: row.status, at, by: member.name, note: `${kind}: ${note}` });
    return { summary: 'Collection contact recorded', target: row.id };
  }
  requireInput(moneyRoles.includes(member.role), 'Only the property operator or finance role can change a payment promise.', 403);
  requireInput(row.history.length < 250, 'This promise has reached the audit history limit.', 409);
  if (action === 'promise-revise') {
    requireInput(row.status === 'open', 'Only an open promise can be revised.', 409);
    const { book, bill, available } = await currentUnpaidBill(db, ctx, row.bill, row.tenancy);
    const before = { amount: row.amount, promisedDate: row.promisedDate, followUpDue: row.followUpDue, assignedTo: row.assignedTo };
    const amount = integer(input.amount, 'the revised promised amount');
    requireInput(amount > 0 && amount <= available, 'The revised promise must fit the current undisputed balance.', 409);
    const promisedDate = validDay(input.promisedDate, 'promised payment date');
    const followUpDue = validDay(input.followUpDue, 'follow-up date');
    requireInput(promisedDate >= todayInKenya() && followUpDue >= todayInKenya() && followUpDue <= promisedDate,
      'Choose a future promise date and a follow-up date no later than the promise.');
    const assigned = followupOwner(ctx, input.assignedTo, row.tenancy);
    row.amount = amount;
    row.promisedDate = promisedDate;
    row.followUpDue = followUpDue;
    row.assignedTo = assigned.subject;
    row.history.push({ status: row.status, at, by: member.name, note: memo(input.note, 'the revision reason', 320), before,
      after: { amount, promisedDate, followUpDue, assignedTo: row.assignedTo } });
    return { summary: 'Payment promise revised', target: row.id, bookVersion: { id: book.id, revision: book.version, period: book.state.config.period } };
  }
  if (action === 'promise-mark-missed') {
    requireInput(row.status === 'open' && row.promisedDate < todayInKenya(), 'This promise is not overdue.', 409);
    row.status = 'missed';
    row.history.push({ status: 'missed', at, by: member.name, note: memo(input.note, 'the missed-promise reason', 320) });
    return { summary: 'Promise marked missed; no penalty was posted', target: row.id };
  }
  if (action === 'promise-cancel') {
    requireInput(['open', 'missed'].includes(row.status), 'This promise can no longer be cancelled.', 409);
    row.status = 'cancelled';
    row.history.push({ status: 'cancelled', at, by: member.name, note: memo(input.note, 'the cancellation reason', 320) });
    return { summary: 'Payment promise cancelled', target: row.id };
  }
  if (action === 'promise-fulfill') {
    requireInput(['open', 'missed'].includes(row.status), 'This promise is no longer awaiting verification.', 409);
    const books = await propertyBooks(db, ctx.id);
    const proofs = books.map(book => ({ book, proof: proofFor(book.state) }));
    const corrected = new Set(proofs.flatMap(({ proof }) => proof.reversals ?? []).map(item => item.rail + ':' + item.original));
    const matched = [];
    let applied = 0;
    for (const { book, proof } of proofs) {
      for (const receipt of proof.receipts ?? []) {
        if (receipt.reversed || corrected.has(receipt.rail + ':' + receipt.key) || receipt.date < row.at.slice(0, 10) ||
            receipt.date > row.promisedDate || receiptTenancy(receipt, book.state, proof) !== row.tenancy) continue;
        const amount = (receipt.allocations ?? []).filter(part => part.bill === row.bill)
          .reduce((sum, part) => sum + part.rent + part.water, 0);
        if (amount > 0) { applied += amount; matched.push({ book: book.id, receipt: receipt.id, amount }); }
      }
    }
    requireInput(applied >= row.amount, 'No current approved receipt evidence matches this tenancy, bill, period and promised amount. Leave it open for review.', 409);
    row.status = 'fulfilled';
    row.evidence = matched;
    row.history.push({ status: 'fulfilled', at, by: member.name, note: `Matched ${applied} minor units to approved receipts.` });
    emit(tenants(row.tenancy), 'Payment promise matched to an approved receipt', 'portal', row.id);
    const currentBook = proofs.filter(({ book }) => book.state.config.period <= todayInKenya().slice(0, 7)
      && book.state.issued).sort((a, b) => b.book.state.config.period.localeCompare(a.book.state.config.period))[0]?.book;
    return { summary: 'Payment promise fulfilled from approved receipt allocations', target: row.id,
      ...(currentBook && { bookVersion: { id: currentBook.id, revision: currentBook.version, period: currentBook.state.config.period } }) };
  }
  requireInput(false, 'This collection follow-up action is unavailable.', 404);
}

export async function applyArrears(db, ctx, action, input, at, emit, tenants, finance) {
  const { member, data } = ctx;
  const disputes = data.disputes ??= [];
  const authorised = moneyRoles.includes(member.role);
  if (action.startsWith('promise-')) return applyPromise(db, ctx, action, input, at, emit, tenants);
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
  data.deliveries.push({ id, tenancy: bill.tenancy, title, body, locale, at, deliveredAt: at, category: 'payments',
    status: 'delivered', attempts: [{ at, result: 'delivered' }] });
  emit(recipients, title, 'portal', id);
  return { summary: 'Reminder delivered in the tenant portal', target: id, bookVersion };
}

export const latestIssuedVersion = `(select b.id || ':' || b.version from pilot_book b where ${bookPropertyId}=?
  and json_type(b.state_json,'$.issued')='object' and json_extract(b.state_json,'$.config.period')<=?
  order by json_extract(b.state_json,'$.config.period') desc, b.id limit 1)`;
