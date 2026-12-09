import { portalNotice } from '../../shared/continuous-portal-notice.mjs';
import { expenseIntent } from '../../shared/expense-intent.mjs';
import { covers, moneyRoles, overlaps, roles, staffRoles, teamRoles, todayInKenya, walkRoles } from '../../shared/operations.mjs';
import { isDay, memo, requireInput, text } from '../books/inputs.mjs';
import { canReadThread, team, tenancyUnits, visibleRepair } from './access.mjs';
import { lookupReceipt } from './book-data.mjs';
import { addUnit, commitRegisterImport, filedRegister, mergeRegister, sameUnitLocation, unitDetails } from './register.mjs';
import { applyUnitCheck } from './census.mjs';
import { applyChecklist } from './checklists.mjs';
import { applyExpenseRequest } from './expense-requests.mjs';
import { applyCollection, reportedChannel, verifiedChannel, onboardingCollection, initialCollectionMapping, tenantDestination } from './collections.mjs';
import { canonicalCollectionReference, collectionReferenceScope, validateCollectionReference } from '../../shared/collection-reference.mjs';
import { applyKcbOnboarding, kcbOnboardingAction } from './integrations.mjs';
import { applyMeterReading } from './meters.mjs';
import { applyBillingPolicy } from './billing-policy.mjs';
import { applyArrears } from './arrears.mjs';
import { attachEvidence } from './evidence-files.mjs';
import { digest } from '../books/commands.mjs';
import { applyCampaignAction } from './campaigns.mjs';
import { markAllTenantNoticesRead, markNoticeRead } from './notice-state.mjs';
import { noticeCategory } from '../../shared/notices.mjs';

const uuid = () => crypto.randomUUID();
const find = (rows, id) => rows.find(row => row.id === id);
const day = (value, label) => {
  requireInput(isDay(value), 'Enter a valid ' + label + '.');
  return value;
};
const money = (value, label, min = 0) => {
  requireInput(Number.isSafeInteger(value) && value >= min && value <= 100_000_000_000, 'Enter ' + label + ' in KES.');
  return value;
};
const code = (value, label, limit = 32) => {
  requireInput(typeof value === 'string' && new RegExp('^[a-z0-9][a-z0-9._/-]{0,' + (limit - 1) + '}$', 'i').test(value.trim()),
    'Use letters, digits, dots, underscores, slashes or hyphens for ' + label + '.');
  return value.trim().toUpperCase();
};
const locale = value => {
  requireInput(['en', 'sw'].includes(value), 'Choose English or Kiswahili.');
  return value;
};
const allowed = (member, list) => requireInput(list.includes(member.role), 'Your property role cannot perform this action.', 403);
const adminRoles = ['operator', 'manager'];

function leaseTerm(input, defaults = {}) {
  const start = day(input.start, 'lease start');
  const end = input.end ? day(input.end, 'lease end') : null;
  requireInput(!end || end > start, 'The end date must be after the start date.');
  const dueDay = input.dueDay ?? defaults.dueDay;
  requireInput(Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 28, 'Choose a due day from 1 to 28.');
  return {
    start, end, dueDay,
    rent: money(input.rent ?? defaults.rent, 'the rent', 1),
    water: money(input.water ?? defaults.water ?? 0, 'the utility charge'),
    deposit: money(input.deposit ?? defaults.deposit ?? 0, 'the deposit'),
    reference: validateCollectionReference(input.reference ?? defaults.reference, 'the collection reference', 80),
  };
}

function checkTerm(data, unit, next, omit, nextDestination, propertyName) {
  requireInput(!data.tenancies.some(lease => lease.terms.some(term => {
    if (term === omit || !overlaps(term, next.start, next.end)) return false;
    if (lease.unit === unit) return true;
    if (canonicalCollectionReference(term.reference) !== canonicalCollectionReference(next.reference)) return false;
    const overlapStart = term.start > next.start ? term.start : next.start;
    const leaseAtDate = tenantDestination(data.collection, lease, data.units.find(row => row.id === lease.unit), propertyName, overlapStart);
    if (!leaseAtDate || !nextDestination) return true;
    return collectionReferenceScope(leaseAtDate) === collectionReferenceScope(nextDestination);
  })),
  'A lease or collection reference already covers part of that period.');
}

const repairNext = {
  assigned: ['in_progress', 'done', 'new'],
  in_progress: ['done', 'assigned'],
  done: ['closed', 'assigned'],
  closed: ['assigned', 'new'],
};
const repairState = {
  new: 'Reported', assigned: 'Assigned', in_progress: 'In progress', done: 'Work done', closed: 'Closed',
};

export async function applyOperation(db, ctx, action, input, at) {
  const { data, member, owner, config } = ctx;
  const { subject } = member;
  const active = team(data, owner);
  const recipients = list => active.filter(account => list.includes(account.role)).map(account => account.subject);
  const tenants = id => data.grants.filter(row => row.active && row.role === 'tenant' && row.scope === id).map(row => row.subject);
  const emit = (subjects, title, view, target, metadata = {}) => {
    for (const person of new Set(subjects.filter(person => person && person !== subject))) {
      data.alerts.unshift({ id: uuid(), subject: person, title, view, target, at, read: false, ...metadata });
    }
  };
  const saveRepairUpdate = (repair, status, note, tenantNote) => {
    repair.status = status;
    repair.updated = at;
    repair.history.push({ status, at, by: member.name, note, tenantNote });
    const title = 'Repair ' + repairState[status].toLowerCase();
    emit([...recipients(adminRoles), repair.assignee], title, 'repairs', repair.id);
    emit(tenants(repair.tenancy), title, 'portal', repair.id);
  };
  switch (action) {
    case 'attach-evidence':
      return attachEvidence(db, ctx, input, at);
    case 'dispute-open':
    case 'dispute-review':
    case 'arrears-remind':
    case 'promise-create':
    case 'promise-revise':
    case 'promise-contact':
    case 'promise-mark-missed':
    case 'promise-fulfill':
    case 'promise-cancel':
      return applyArrears(db, ctx, action, input, at, emit, tenants, recipients(moneyRoles));
    case 'campaign-draft':
    case 'campaign-preview':
    case 'campaign-confirm':
    case 'campaign-cancel':
      return applyCampaignAction(db, ctx, action, input, at, emit);
    case 'billing-propose':
    case 'billing-review':
      return applyBillingPolicy(ctx, action, input, at, emit);
    case 'unit-save': {
      allowed(member, adminRoles);
      const before = input.id ? find(data.units, input.id) : null;
      requireInput(!input.id || before, 'This unit is unavailable.', 404);
      const details = unitDetails(input, before);
      if (before && (before.block !== details.block || before.houseNumber !== details.houseNumber)) {
        const activeStructuredLease = data.tenancies.some(lease => lease.unit === before.id &&
          lease.terms.some(term => !term.end || term.end > todayInKenya()) &&
          (lease.collectionReferences ?? []).some(row => row.status === 'approved' && row.destination?.referenceMode === 'structured'));
        requireInput(!activeStructuredLease, 'This unit has an approved structured payment reference. Propose an effective-dated reference change before changing its building or house number.', 409);
      }
      requireInput(!data.units.some(unit => unit !== before && sameUnitLocation(unit, details)),
        'This unit label is already used in that block.');
      const rent = input.rent === null ? null : money(input.rent, 'the usual rent');
      const unit = before ? Object.assign(before, details, { rent }) : addUnit(data, details, rent);
      return { summary: before ? 'Unit updated' : 'Unit added', target: unit.id };
    }
    case 'census-save':
    case 'census-submit':
    case 'census-return':
    case 'census-publish':
    case 'census-discard':
      return applyUnitCheck(ctx, action, input, at, emit, recipients);
    case 'checklist-create':
    case 'checklist-stop':
    case 'checklist-save':
    case 'checklist-submit':
    case 'checklist-review':
      return applyChecklist(db, ctx, action, input, at, emit);
    case 'meter-submit':
    case 'meter-review':
      return applyMeterReading(db, ctx, action, input, at, emit);
    case 'import-register': {
      allowed(member, adminRoles);
      if (input.csv != null) return commitRegisterImport(db, ctx, input, at);
      const register = await filedRegister(db, ctx.id);
      requireInput(register, 'Issue a rent roll before importing the filed register.');
      mergeRegister(data, register.rows);
      requireInput(data.units.length <= 100, 'This register supports up to 100 units.');
      return { summary: 'Units and tenancy terms imported' };
    }
    case 'lease-create': {
      allowed(member, walkRoles);
      if (input.channel) allowed(member, moneyRoles);
      const unit = find(data.units, input.unit);
      requireInput(unit, 'Choose an existing unit.');
      const id = uuid();
      const prepared = onboardingCollection(data.collection, unit, input,
        { id, unit: unit.id, terms: [] }, input, config.property);
      const term = leaseTerm({ ...input, reference: prepared.reference });
      checkTerm(data, input.unit, term, null, prepared.destination, config.property);
      const row = { id, unit: input.unit, name: text(input.name, 'the tenant name', 90),
        contact: text(input.contact, 'the verified contact reference', 128), locale: locale(input.locale), movedOut: null, terms: [term] };
      initialCollectionMapping(row, prepared.channel, prepared.destination, term, at);
      data.tenancies.push(row);
      return { summary: 'Tenancy recorded', target: row.id };
    }
    case 'lease-renew': {
      allowed(member, walkRoles);
      const lease = find(data.tenancies, input.id);
      requireInput(lease && !lease.movedOut, 'Choose a tenancy that has not moved out.');
      const previous = lease.terms.at(-1);
      const next = leaseTerm(input, previous);
      requireInput(canonicalCollectionReference(next.reference) === canonicalCollectionReference(previous.reference),
        'Use the independently reviewed payment reference override to change a tenancy destination.');
      requireInput(next.start > previous.start && (!previous.end || next.start === previous.end), 'The renewal must start at the previous term’s end.');
      const unit = find(data.units, lease.unit);
      const nextDestination = tenantDestination(data.collection, { ...lease, terms: [...lease.terms, next] }, unit, config.property, next.start);
      checkTerm(data, lease.unit, next, previous, nextDestination, config.property);
      previous.end = next.start;
      lease.terms.push(next);
      for (const mapping of lease.collectionReferences ?? []) {
        if (['approved', 'historical'].includes(mapping.status) && mapping.effectiveTo === previous.end) mapping.effectiveTo = next.end ?? null;
      }
      return { summary: 'Lease renewal recorded', target: lease.id };
    }
    case 'lease-move-out': {
      allowed(member, walkRoles);
      const lease = find(data.tenancies, input.id);
      const end = day(input.date, 'move-out date');
      requireInput(lease && !lease.movedOut, 'Choose a tenancy that has not moved out.');
      const term = lease.terms.at(-1);
      requireInput(end > term.start && (!term.end || end <= term.end), 'End the tenancy within its last term.');
      term.end = end;
      for (const mapping of lease.collectionReferences ?? []) {
        if (['approved', 'historical'].includes(mapping.status) && (!mapping.effectiveTo || mapping.effectiveTo > end) && mapping.effectiveFrom < end)
          mapping.effectiveTo = end;
      }
      lease.movedOut = { at, date: end, note: memo(input.note, 'a handover or move-out note', 500), financeReviewed: false };
      emit(recipients(moneyRoles), 'Move-out needs a finance review', 'tenants', lease.id);
      emit(tenants(lease.id), 'Move-out recorded', 'portal', lease.id);
      return { summary: 'Move-out recorded', target: lease.id };
    }
    case 'move-out-review': {
      allowed(member, moneyRoles);
      const lease = find(data.tenancies, input.id);
      requireInput(lease?.movedOut && !lease.movedOut.financeReviewed, 'The move-out review is unavailable.', 409);
      lease.movedOut.financeReviewed = { at, by: member.name, note: memo(input.note, 'the balance or refund review', 500) };
      return { summary: 'Move-out finance review saved', target: lease.id };
    }
    case 'draft-grant': {
      allowed(member, ['operator']);
      requireInput(Object.hasOwn(roles, input.role) && input.role !== 'operator', 'Choose the recipient’s property role.');
      const id = text(input.subject, 'the signed-in account ID', 180);
      requireInput(/^[a-z0-9_-]+$/i.test(id) && id !== owner.subject, 'Enter a separate HOUZEY account ID.');
      const scope = input.role === 'tenant' ? input.scope : null;
      requireInput(!data.grants.some(grant => grant.subject === id && !grant.revoked && grant.role === input.role && grant.scope === scope),
        'This account already has this property role or tenancy.', 409);
      requireInput(input.role !== 'tenant' || find(data.tenancies, scope), 'Choose the tenant’s exact tenancy.');
      const units = input.role === 'caretaker' && Array.isArray(input.units) ? [...new Set(input.units)] : [];
      requireInput(units.every(unit => find(data.units, unit)), 'Choose units from this property.');
      const grant = { id: uuid(), subject: id, name: text(input.name, 'the person’s name', 90), role: input.role, scope, units, active: false, at };
      data.grants.push(grant);
      return { summary: 'Property access draft saved', target: grant.id };
    }
    case 'grant-link': {
      allowed(member, ['operator']);
      const grant = find(data.grants, input.id);
      requireInput(grant && !grant.revoked && !grant.active, 'Choose a pending property access draft.', 409);
      requireInput(typeof input.hash === 'string' && /^[0-9a-f]{64}$/.test(input.hash), 'Generate an invitation from HOUZEY Settings.');
      grant.invitation = { hash: input.hash, expiresAt: new Date(Date.parse(at) + 24 * 60 * 60 * 1000).toISOString() };
      return { summary: 'Invitation created for the named account', target: grant.id };
    }
    case 'grant-accept': {
      const invite = member.invitation;
      requireInput(!member.active && invite && invite.expiresAt > at && typeof input.token === 'string' && /^[0-9a-f]{64}$/.test(input.token) &&
        invite.hash === await digest(input.token), 'This invitation is unavailable for this account or has expired.', 404);
      delete member.invitation;
      member.active = true;
      member.activated = at;
      emit([owner.subject], 'Property invitation accepted', 'settings', member.id);
      return { summary: 'Property access activated', target: member.id };
    }
    case 'grant-activate':
    case 'grant-revoke': {
      allowed(member, ['operator']);
      const grant = find(data.grants, input.id);
      requireInput(grant && !grant.revoked, 'This property access record is unavailable.');
      delete grant.invitation;
      if (action === 'grant-activate') {
        requireInput(!grant.active, 'This access is already active.', 409);
        grant.active = true;
        grant.activated = at;
        emit([grant.subject], 'Property access is ready', grant.role === 'tenant' || grant.role === 'owner' || grant.role === 'delegate' || grant.role === 'caretaker' ? 'portal' : 'today', grant.id);
      } else {
        grant.active = false;
        grant.revoked = at;
      }
      return { summary: action === 'grant-activate' ? 'Property access activated' : 'Property access revoked' };
    }
    case 'grant-assign-units': {
      allowed(member, ['operator']);
      const grant = find(data.grants, input.id);
      requireInput(grant && !grant.revoked && grant.role === 'caretaker', 'This caretaker grant is unavailable.');
      requireInput(Array.isArray(input.units) && input.units.every(unit => find(data.units, unit)), 'Select units from this property.');
      grant.units = [...new Set(input.units)];
      emit([grant.subject], 'Your unit assignments changed', 'portal', grant.id);
      return { summary: 'Caretaker unit assignments updated' };
    }
    case 'settings-save': {
      allowed(member, ['operator']);
      data.settings = { instructions: memo(input.instructions, 'English payment instructions', 500, false),
        instructionsSw: memo(input.instructionsSw, 'Kiswahili payment instructions', 500, false) };
      return { summary: 'Payment instructions saved' };
    }
    case 'collection-propose':
    case 'collection-review':
    case 'collection-reference-propose':
    case 'collection-migration-propose':
      return applyCollection(db, ctx, action, input, at, emit);
    case kcbOnboardingAction:
      return applyKcbOnboarding(ctx, input, at);
    case 'repair-create': {
      allowed(member, [...walkRoles, 'tenant', 'caretaker']);
      const ownUnit = member.role === 'tenant' ? tenancyUnits(ctx)[0] : input.unit;
      const unit = find(data.units, ownUnit);
      requireInput(unit && (member.role !== 'caretaker' || tenancyUnits(ctx).includes(unit.id)), 'Choose an assigned unit.');
      const lease = member.role === 'tenant' ? find(data.tenancies, member.scope) :
        data.tenancies.find(row => row.unit === unit.id && row.terms.some(term => covers(term, todayInKenya())));
      requireInput(member.role !== 'tenant' || lease?.terms.some(term => covers(term, todayInKenya())), 'Only a current tenancy can request a repair.');
      requireInput(['normal', 'urgent'].includes(input.priority), 'Choose a repair priority.');
      const repair = { id: uuid(), unit: unit.id, tenancy: lease?.id ?? null, reporter: subject,
        title: text(input.title, 'a repair title', 100), detail: memo(input.detail, 'what needs repair', 500),
        priority: input.priority, assignee: null, at, history: [] };
      saveRepairUpdate(repair, 'new', '', '');
      data.repairs.push(repair);
      return { summary: 'Repair request logged', target: repair.id };
    }
    case 'repair-update': {
      allowed(member, [...adminRoles, 'caretaker']);
      const repair = find(data.repairs, input.id);
      requireInput(repair && visibleRepair(ctx, repair), 'This repair is unavailable.', 404);
      const caretaker = member.role === 'caretaker';
      if (input.status === 'assigned' && !caretaker) {
        const assignee = active.find(row => row.subject === input.assignee && ['operator', 'caretaker', 'manager'].includes(row.role));
        requireInput(assignee, 'Choose an active assignee.');
        requireInput(assignee.role !== 'caretaker' || assignee.units.includes(repair.unit), 'Assign this unit to the caretaker first.');
        repair.assignee = assignee.subject;
      } else if (caretaker) {
        requireInput(repair.assignee === subject && ['in_progress', 'done'].includes(input.status), 'Only the assignee can update field work.', 403);
      }
      const possible = repair.status === 'new' ? ['assigned'] : repairNext[repair.status] ?? [];
      requireInput(possible.includes(input.status) || !caretaker && input.status === 'assigned' && repair.status === 'assigned', 'This repair status has changed.', 409);
      if (input.status === 'new') repair.assignee = null;
      saveRepairUpdate(repair, input.status, memo(input.note, 'a work update', 500, false), memo(input.tenantNote, 'a tenant update', 500, false));
      return { summary: 'Repair ' + repairState[input.status].toLowerCase(), target: repair.id };
    }
    case 'field-note': {
      allowed(member, [...adminRoles, 'caretaker']);
      requireInput(find(data.units, input.unit) && (member.role !== 'caretaker' || tenancyUnits(ctx).includes(input.unit)), 'Choose an assigned unit.');
      requireInput(['Reading', 'Inspection', 'Handover'].includes(input.kind), 'Choose a field-note type.');
      const entry = { id: uuid(), unit: input.unit, kind: input.kind, note: memo(input.note, 'the observation', 500), author: subject, by: member.name, at };
      data.fieldNotes.push(entry);
      emit(recipients(adminRoles), 'Field note recorded', 'repairs', entry.id);
      return { summary: 'Field note recorded', target: entry.id };
    }
    case 'payment-enquiry':
    case 'payment-evidence': {
      allowed(member, action === 'payment-enquiry' ? ['tenant'] : [...moneyRoles, 'desk']);
      const tenancy = action === 'payment-enquiry' ? member.scope : input.tenancy;
      const lease = find(data.tenancies, tenancy);
      requireInput(lease, 'Choose the tenancy the payment belongs to.');
      const date = day(input.date, 'payment value date');
      const amount = money(input.amount, 'the amount', 1);
      const reference = validateCollectionReference(input.reference, 'the transaction reference', 80);
      requireInput(!data.enquiries.some(row => row.tenancy === tenancy && row.date === date && row.reference === reference && row.amount === amount && row.status === 'new'),
        'This evidence is already awaiting review.', 409);
      const row = { id: uuid(), tenancy, date, amount, reference, reported: reportedChannel(ctx, input.channel),
        detail: memo(input.detail, 'an evidence note', 400, false), at,
        origin: action === 'payment-enquiry' ? 'tenant' : 'staff', status: 'new', history: [{ status: 'new', at, by: member.name }] };
      data.enquiries.push(row);
      emit(recipients(moneyRoles), 'Payment evidence needs review', 'payments', row.id);
      return { summary: 'Payment evidence submitted', target: row.id };
    }
    case 'payment-decision': {
      allowed(member, moneyRoles);
      const row = find(data.enquiries, input.id);
      requireInput(row?.status === 'new', 'This payment evidence has already been reviewed.', 409);
      requireInput(['verified', 'unconfirmed'].includes(input.decision), 'Choose a review outcome.');
      row.receipt = input.decision === 'verified' ? await lookupReceipt(db, ctx.id, row, input.book, input.receipt) : null;
      if (row.receipt) {
        requireInput(!data.enquiries.some(other => other !== row && other.receipt?.bookId === row.receipt.bookId && other.receipt.id === row.receipt.id),
          'This receipt is already linked to a reviewed enquiry.', 409);
        row.channelVerified = verifiedChannel(ctx, input, row.receipt);
      }
      row.status = input.decision;
      row.reply = memo(input.reply, 'the review result', 500);
      row.reviewed = at;
      (row.history ??= []).push({ status: row.status, at, by: member.name, note: row.reply });
      emit(tenants(row.tenancy), 'Payment review completed', 'portal', row.id);
      return { summary: 'Payment review completed', target: row.id };
    }
    case 'expense-create': {
      allowed(member, [...adminRoles, 'finance']);
      const amount = money(input.amount, 'the expense amount', 1);
      const repair = input.repair ? find(data.repairs, input.repair) : null;
      requireInput(!input.repair || repair, 'Choose a repair from this property.');
      const reference = code(input.reference, 'the supplier or invoice reference', 80);
      requireInput(!data.expenses.some(row => row.reference === reference), 'This invoice reference already exists for the property.', 409);
      let intent;
      try { intent = expenseIntent(config.mode, member.role, input); }
      catch (error) {
        if (![403, 422].includes(error.status)) throw error;
        requireInput(false, error.message, error.status);
      }
      const row = { id: uuid(), amount, repair: repair?.id ?? null, title: text(input.title, 'an expense description', 120),
        reference, maker: subject, at, status: intent.status,
        ...(intent.status === 'approved' && { review: { note: intent.note, at, by: member.name } }) };
      data.expenses.push(row);
      if (intent.status === 'review') emit(recipients(moneyRoles), 'Expense awaiting approval', 'owner-finance', row.id);
      return { summary: intent.status === 'approved' ? 'Expense recorded and approved; payment not yet matched' : 'Expense submitted', target: row.id };
    }
    case 'spend-request':
    case 'spend-review':
    case 'spend-resubmit':
    case 'spend-incur':
    case 'spend-verify':
      return applyExpenseRequest(ctx, action, input, at, emit);
    case 'expense-decision': {
      allowed(member, moneyRoles);
      const row = find(data.expenses, input.id);
      requireInput(row?.status === 'review', 'This expense is no longer awaiting approval.', 409);
      requireInput(config.mode !== 'agency_managed' || row.maker !== subject, 'An agency expense needs a separate finance approver.', 403);
      requireInput(['approved', 'returned'].includes(input.decision), 'Choose approve or return.');
      row.status = input.decision;
      row.review = { note: memo(input.note, 'the review note', 500), at, by: member.name };
      emit([row.maker], 'Expense ' + row.status, 'owner-finance', row.id);
      return { summary: 'Expense ' + row.status, target: row.id };
    }
    case 'expense-resubmit': {
      allowed(member, [...adminRoles, 'finance']);
      const row = find(data.expenses, input.id);
      requireInput(row?.status === 'returned' && row.maker === subject, 'Only the expense maker can resubmit.', 403);
      row.amount = money(input.amount, 'the corrected amount', 1);
      row.title = text(input.title, 'the corrected expense description', 120);
      row.status = 'review';
      emit(recipients(moneyRoles), 'Expense resubmitted for approval', 'owner-finance', row.id);
      return { summary: 'Expense resubmitted', target: row.id };
    }
    case 'thread-create': {
      allowed(member, teamRoles);
      const people = input.to === 'team' ? active : active.filter(row => row.subject === input.to);
      const other = people.filter(row => row.subject !== subject).map(row => row.subject);
      requireInput(other.length > 0, 'Choose an active colleague or team.');
      const title = text(input.title, 'a conversation subject', 120);
      const message = { id: uuid(), subject, by: member.name, body: memo(input.body, 'a message', 1000), at };
      const thread = { id: uuid(), title, participants: [subject, ...other], messages: [message], read: { [subject]: message.id }, updated: at };
      data.threads.push(thread);
      emit(other, title, 'inbox', thread.id);
      return { summary: 'Message sent', target: thread.id };
    }
    case 'thread-reply':
    case 'thread-read': {
      const thread = find(data.threads, input.id);
      requireInput(thread && canReadThread(ctx, thread), 'This conversation is unavailable.', 404);
      const permitted = new Set(active.map(row => row.subject));
      if (action === 'thread-reply') {
        requireInput(thread.participants.some(person => person !== subject && permitted.has(person)), 'No other participant still has access.');
        const message = { id: uuid(), subject, by: member.name, body: memo(input.body, 'a reply', 1000), at };
        thread.messages.push(message);
        thread.updated = at;
        emit(thread.participants.filter(person => permitted.has(person)), thread.title, 'inbox', thread.id);
      }
      thread.read = { ...thread.read, [subject]: thread.messages.at(-1).id };
      for (const alert of data.alerts) {
        if (alert.subject === subject && alert.view === 'inbox' && alert.target === thread.id) alert.read = true;
      }
      return { summary: action === 'thread-reply' ? 'Reply sent' : 'Conversation opened', target: thread.id };
    }
    case 'continuous-portal-notice': {
      allowed(member, ['operator']);
      let plan;
      try { plan = portalNotice(data, input, at, member.name); }
      catch (error) { requireInput(false, error.message, error.status || 409); }
      if (plan.status === 'skipped') return { summary: 'No active tenant recipient' };
      if (!plan.existing) {
        data.deliveries.push({ ...plan.notice, category: noticeCategory(plan.notice.category) });
        emit(plan.subjects, plan.notice.title, 'portal', plan.id);
      }
      return { summary: 'Account update delivered in the tenant portal', target: plan.id };
    }
    case 'notice-draft': {
      allowed(member, walkRoles);
      const lease = find(data.tenancies, input.tenancy);
      requireInput(lease, 'Choose a tenancy for the notice.');
      data.deliveries.push({ id: uuid(), tenancy: lease.id, title: text(input.title, 'a notice subject', 120),
        body: memo(input.body, 'the notice', 1000), locale: locale(input.locale), sender: member.name,
        category: noticeCategory(input.category), at, status: 'draft', attempts: [] });
      return { summary: 'Tenant notice drafted' };
    }
    case 'notice-send': {
      allowed(member, walkRoles);
      const notice = find(data.deliveries, input.id);
      requireInput(notice && ['draft', 'failed'].includes(notice.status), 'This notice is no longer queued for delivery.', 409);
      const to = tenants(notice.tenancy);
      notice.attempts.push({ at, result: to.length ? 'delivered' : 'failed' });
      notice.status = to.length ? 'delivered' : 'failed';
      notice.deliveredAt = to.length ? at : null;
      if (to.length) emit(to, notice.title, 'portal', notice.id);
      return { summary: to.length ? 'Notice delivered in the tenant portal' : 'Notice delivery failed. Check tenant access.' };
    }
    case 'notice-read': {
      allowed(member, ['tenant']);
      const notice = find(data.deliveries, input.id);
      requireInput(notice?.status === 'delivered' && notice.tenancy === member.scope, 'This notice is unavailable.', 404);
      markNoticeRead(data, notice, subject, at, true);
      return { summary: 'Notice opened', target: notice.id };
    }
    case 'notices-read-all': {
      allowed(member, ['tenant']);
      const count = markAllTenantNoticesRead(data, member.scope, subject, at);
      return { summary: 'Notices marked as read', count };
    }
    case 'alert-read': {
      const alert = find(data.alerts, input.id);
      requireInput(alert?.subject === subject, 'This notification is unavailable.', 404);
      alert.read = true;
      const notice = member.role === 'tenant' && alert.view === 'portal'
        ? data.deliveries.find(row => row.id === alert.target && row.tenancy === member.scope && row.status === 'delivered') : null;
      if (notice) markNoticeRead(data, notice, subject, at, true);
      const thread = alert.view === 'inbox' ? find(data.threads, alert.target) : null;
      if (thread && canReadThread(ctx, thread)) {
        thread.read = { ...thread.read, [subject]: thread.messages.at(-1).id };
        for (const item of data.alerts) {
          if (item.subject === subject && item.view === 'inbox' && item.target === thread.id) item.read = true;
        }
      }
      return { summary: 'Notification opened', target: alert.target };
    }
    case 'alerts-read-all': {
      const unread = data.alerts.filter(alert => alert.subject === subject && !alert.read);
      for (const alert of unread) {
        alert.read = true;
        const thread = alert.view === 'inbox' ? find(data.threads, alert.target) : null;
        if (thread && canReadThread(ctx, thread)) {
          thread.read = { ...thread.read, [subject]: thread.messages.at(-1).id };
          for (const item of data.alerts) {
            if (item.subject === subject && item.view === 'inbox' && item.target === thread.id) item.read = true;
          }
        }
      }
      return { summary: 'Notifications marked as read', count: unread.length };
    }
    default:
      requireInput(false, 'This property action is unavailable.', 404);
  }
}
