import { meterKinds, meterRoles, readingFromInput } from '../../shared/meters.mjs';
import { todayInKenya } from '../../shared/operations.mjs';
import { identifier, isDay, memo, periodDates, requireInput } from '../books/inputs.mjs';
import { all, one } from '../db/queries.mjs';
import { operationWrite } from './write.mjs';

function canSee(ctx, row) {
  return meterRoles.includes(ctx.member.role) &&
    (ctx.member.role !== 'caretaker' || ctx.member.units.includes(row.unit_id));
}

export async function meterView(db, ctx) {
  if (!meterRoles.includes(ctx.member.role)) return null;
  const unitScope = ctx.member.role === 'caretaker' ? ctx.member.units : null;
  const rows = await all(db, 'select * from erp_meter_reading where property_id=? and (? is null or unit_id in (select value from json_each(?))) order by period desc, updated_at desc',
    ctx.id, unitScope && 'assigned', JSON.stringify(unitScope ?? []));
  return rows.map(({ recorded_by, details_json, history_json, ...row }) => ({
    ...row, mine: recorded_by === ctx.member.subject, details: JSON.parse(details_json), history: JSON.parse(history_json),
  }));
}

export async function meterTasks(db, ctx) {
  if (!meterRoles.includes(ctx.member.role)) return [];
  const rows = await all(db, 'select id, unit_id, meter_code, period, status, updated_at, recorded_by from erp_meter_reading where property_id=? and status in (?,?)',
    ctx.id, 'review', 'returned');
  return rows.filter(row => canSee(ctx, row) && (row.status === 'review'
    ? ctx.member.role !== 'caretaker' && ctx.member.subject !== row.recorded_by : ctx.member.subject === row.recorded_by))
    .map(row => ({ propertyId: ctx.id, property: ctx.config.property, target: row.id, view: 'readings', group: 'Meter readings',
      label: (row.status === 'review' ? 'Review ' : 'Correct ') + row.meter_code, mine: true, period: row.period, at: row.updated_at }));
}

export async function applyMeterReading(db, ctx, action, input, at, notify) {
  const { member, data, owner } = ctx;
  requireInput(meterRoles.includes(member.role), 'Your role cannot manage readings.', 403);
  const row = input.id ? await one(db, 'select * from erp_meter_reading where id=? and property_id=?',
    typeof input.id === 'string' ? input.id : '', ctx.id) : null;
  requireInput(!input.id || row && canSee(ctx, row), 'This reading is unavailable.', 404);
  if (action === 'meter-review') {
    requireInput(member.role !== 'caretaker' && row?.recorded_by !== member.subject, 'A separate staff member must review this reading.', 403);
    requireInput(row?.status === 'review', 'This reading is no longer waiting for review.', 409);
    requireInput(['approved', 'returned'].includes(input.decision), 'Choose approve or return.');
    if (input.decision === 'approved') {
      const next = await one(db, 'select id from erp_meter_reading where property_id=? and unit_id=? and meter_code=? and kind=? and period>? and status=?',
        ctx.id, row.unit_id, row.meter_code, row.kind, row.period, 'approved');
      requireInput(!next, 'A newer reading is already approved for this meter. Review the earlier period outside this reading chain.', 409);
      const latest = await previousApproved(db, ctx.id, row.unit_id, row.meter_code, row.kind, row.period);
      requireInput(!latest || row.previous_value === latest.current_value, 'The previous reading changed. Return this reading for correction.', 409);
    }
    const note = memo(input.note, 'a decision note', 350, input.decision === 'returned');
    const history = [...JSON.parse(row.history_json), { status: input.decision, by: member.name, at, note }];
    const write = operationWrite(db, ctx, 'update erp_meter_reading set status=?,history_json=?,updated_at=? where id=? and property_id=? and ',
      [input.decision, JSON.stringify(history), at, row.id, ctx.id]);
    const summary = input.decision === 'approved' ? 'Meter reading approved' : 'Meter reading returned';
    notify([row.recorded_by], summary, 'readings', row.id);
    return { summary, target: row.id, writes: [write] };
  }

  requireInput(!row || row.status === 'returned' && row.recorded_by === member.subject,
    'Only the person who recorded it can revise a returned reading.', 409);
  const unit = row?.unit_id ?? input.unit;
  requireInput(data.units.some(item => item.id === unit) && canSee(ctx, { unit_id: unit }), 'Choose a unit assigned to your account.', 403);
  const code = row?.meter_code ?? identifier(input.code, 'the meter ID', 40).toUpperCase();
  const kind = row?.kind ?? input.kind;
  requireInput(Object.hasOwn(meterKinds, kind), 'Choose water or electricity.');
  const period = row?.period ?? input.period;
  const dates = periodDates(period);
  const observed = input.observed;
  requireInput(isDay(observed) && observed >= dates.start && observed <= dates.cutoff && observed <= todayInKenya(),
    'Enter a reading date within the period and up to today.');
  const existing = await one(db, 'select id from erp_meter_reading where property_id=? and unit_id=? and meter_code=? and kind=? and period=?',
    ctx.id, unit, code, kind, period);
  requireInput(!existing || existing.id === row?.id, 'A reading already exists for this meter and period.', 409);

  const latest = await previousApproved(db, ctx.id, unit, code, kind, period);
  const previous = readingFromInput(input.previous);
  const current = readingFromInput(input.current);
  requireInput(previous != null && current != null, 'Enter both readings with up to three decimal places.');
  requireInput(!latest || previous === latest.current_value, 'Use the last approved reading as the starting value.');
  requireInput(current >= previous, 'The current value must be at least the previous value. Log a meter replacement as a new meter ID.');
  const details = { evidence: memo(input.evidence, 'the reading evidence reference', 120), note: memo(input.note, 'a reading note', 350, false) };
  const history = [...(row ? JSON.parse(row.history_json) : []), { status: 'review', at, by: member.name, note: '' }];
  const id = row?.id ?? crypto.randomUUID();
  const write = row
    ? operationWrite(db, ctx, 'update erp_meter_reading set observed_on=?,previous_value=?,current_value=?,status=?,details_json=?,history_json=?,updated_at=? where id=? and property_id=? and ',
      [observed, previous, current, 'review', JSON.stringify(details), JSON.stringify(history), at, id, ctx.id])
    : operationWrite(db, ctx, 'insert into erp_meter_reading(id,property_id,unit_id,meter_code,kind,period,observed_on,previous_value,current_value,status,details_json,history_json,recorded_by,updated_at) select ?,?,?,?,?,?,?,?,?,?,?,?,?,? where ',
      [id, ctx.id, unit, code, kind, period, observed, previous, current, 'review', JSON.stringify(details), JSON.stringify(history), member.subject, at]);
  const reviewers = [owner.subject, ...data.grants.filter(item => item.active && ['finance', 'manager'].includes(item.role)).map(item => item.subject)];
  notify(reviewers, 'Meter reading needs review · ' + code, 'readings', id);
  return { summary: 'Meter reading submitted', target: id, writes: [write] };
}

function previousApproved(db, id, unit, code, kind, period) {
  return one(db, 'select current_value from erp_meter_reading where property_id=? and unit_id=? and meter_code=? and kind=? and period<? and status=? order by period desc limit 1',
    id, unit, code, kind, period, 'approved');
}
