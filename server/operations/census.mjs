import { censusReviewRoles, checkOccupancy, checkRecords, todayInKenya, unitConditions, walkRoles } from '../../shared/operations.mjs';
import { isDay, memo, requireInput, text } from '../books/inputs.mjs';
import { addUnit, sameUnitLocation, unitDetails } from './register.mjs';

const editable = ['draft', 'returned'];

export function visibleUnitChecks({ data, member }) {
  if (!walkRoles.includes(member.role)) return [];
  return (data.census ?? []).filter(check => check.status !== 'discarded' && (
    check.author === member.subject || censusReviewRoles.includes(member.role) && check.status !== 'draft'
  ));
}

function choice(options, value, message) {
  const key = value ?? 'unknown';
  requireInput(typeof key === 'string' && Object.hasOwn(options, key), message);
  return key;
}

function saveCheck(data, member, input, check, at) {
  const unit = input.unitId ? data.units.find(row => row.id === input.unitId) : null;
  requireInput(!input.unitId || unit, 'Choose a unit from this property.', 404);
  const location = unitDetails(unit ?? input);
  requireInput(unit || !data.units.some(row => sameUnitLocation(location, row)),
    'This unit label is already used in that block. Choose the existing unit.', 409);
  const observedOn = input.observedOn || null;
  requireInput(!observedOn || isDay(observedOn) && observedOn <= todayInKenya(), 'Choose a check date up to today.');
  const details = {
    ...location, observedOn,
    occupancy: choice(checkOccupancy, input.occupancy, 'Choose what you found about occupancy.'),
    condition: choice(unitConditions, input.condition, 'Choose the condition you found.'),
    records: choice(checkRecords, input.records, 'Choose the status of the tenancy records.'),
    source: input.source ? text(input.source, 'the source or record reference', 120) : '',
    note: memo(input.note, 'a note', 500, false),
  };
  const unitId = unit?.id ?? null;
  if (check) {
    Object.assign(check, { details, unitId, updated: at });
    return check;
  }
  const entry = { id: crypto.randomUUID(), author: member.subject, status: 'draft', unitId, details, updated: at,
    history: [{ status: 'draft', by: member.name, at }] };
  (data.census ??= []).push(entry);
  return entry;
}

function validateReview(data, check) {
  const { details } = check;
  requireInput(details.observedOn, 'Enter the date you checked the unit before sending it for review.');
  requireInput(details.records !== 'none' || details.occupancy === 'vacant', 'Choose Vacant if there are no tenancy records for this unit.');
  requireInput(details.records !== 'checked' || details.source, 'Enter the record you checked, such as a notebook page or lease reference.');
  requireInput(details.records !== 'follow_up' || details.note, 'Describe which details still need checking.');
  requireInput(check.unitId || !data.units.some(unit => sameUnitLocation(details, unit)),
    'This unit is already in the register. Edit the check to choose that unit.', 409);
  requireInput(!data.census.some(row => row !== check && row.status === 'review' && (
    check.unitId && check.unitId === row.unitId || sameUnitLocation(details, row.details)
  )), 'A check for this unit is already waiting for review.', 409);
}

function publishCheck(data, check) {
  const { observedOn, occupancy, condition, records, code, block, floor, type } = check.details;
  let unit = data.units.find(row => row.id === check.unitId);
  if (check.unitId) {
    requireInput(unit && sameUnitLocation(unit, check.details),
      'The unit label or block changed. Send the check back to confirm which unit it covers.', 409);
  } else {
    requireInput(!data.units.some(row => sameUnitLocation(row, check.details)),
      'This unit is already in the register. Send the check back so it can be linked to that unit.', 409);
    unit = addUnit(data, { code, block, floor, type }, null);
  }
  if (!unit.census || unit.census.observedOn <= observedOn) {
    unit.census = { id: check.id, observedOn, occupancy, condition, records };
  }
  check.unitId = unit.id;
}

export function applyUnitCheck({ data, member }, action, input, at, emit, recipients) {
  const reviewing = action === 'census-publish' || action === 'census-return';
  requireInput((reviewing ? censusReviewRoles : walkRoles).includes(member.role),
    reviewing ? 'Only the property operator or manager can review unit checks.' : 'Your property role cannot record unit checks.', 403);

  const check = (data.census ?? []).find(row => row.id === input.id);
  if (action !== 'census-save' || input.id != null) {
    requireInput(check && (reviewing || check.author === member.subject), 'This unit check is unavailable.', 404);
    requireInput((reviewing ? ['review'] : editable).includes(check.status),
      'This unit check has changed. Refresh and look at its latest status.', 409);
  }

  if (action === 'census-save') {
    const entry = saveCheck(data, member, input, check, at);
    return { summary: 'Unit check saved', target: entry.id };
  }

  let status, summary, note;
  switch (action) {
    case 'census-submit':
      validateReview(data, check);
      status = 'review';
      summary = 'Unit check sent for review';
      emit(recipients(censusReviewRoles), 'A unit check is ready for review', 'census', check.id);
      break;
    case 'census-return':
      note = memo(input.note, 'what needs to change', 500);
      status = 'returned';
      summary = 'Unit check sent back';
      emit([check.author], 'A unit check needs changes', 'census', check.id);
      break;
    case 'census-publish': {
      const existingUnit = Boolean(check.unitId);
      publishCheck(data, check);
      status = 'published';
      summary = existingUnit ? 'Unit check confirmed' : 'Unit check confirmed and added to the register';
      emit([check.author], existingUnit ? 'A unit check was confirmed' : 'A unit check was added to the register', 'census', check.id);
      break;
    }
    case 'census-discard':
      status = 'discarded';
      summary = 'Unit check discarded';
      break;
    default:
      throw new Error('Unsupported unit check action');
  }
  Object.assign(check, { status, updated: at });
  check.history.push({ status, by: member.name, at, ...(note && { note }) });
  return { summary, target: check.id };
}
