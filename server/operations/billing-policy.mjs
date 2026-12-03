import { covers, moneyRoles, overlaps } from '../../shared/operations.mjs';
import { integer, requireInput, text } from '../books/inputs.mjs';
import { all } from '../db/queries.mjs';

export function billingView(ctx) {
  if (!moneyRoles.includes(ctx.member.role)) return null;
  const { active = null, pending = null } = ctx.data.billing ?? {};
  return { active, pending: pending ? { ...pending, mine: pending.maker === ctx.member.subject } : null };
}

export function applyBillingPolicy(ctx, action, input, at, notify) {
  requireInput(moneyRoles.includes(ctx.member.role), 'Only the property operator and finance can manage billing policy.', 403);
  const state = ctx.data.billing ??= {};
  const note = text(input.note, 'the policy and evidence reference', 320);
  if (action === 'billing-propose') {
    requireInput(!state.pending, 'Review the outstanding policy first.', 409);
    const rate = value => value == null ? null : integer(value, 'the rate in KES minor units');
    const policy = { prorate: input.prorate === true, water: rate(input.water), electricity: rate(input.electricity) };
    const id = crypto.randomUUID();
    state.pending = { id, policy, maker: ctx.member.subject, at, note };
    const staff = ctx.data.grants.filter(row => row.active && row.role === 'finance').map(row => row.subject);
    notify([ctx.owner.subject, ...staff], 'Billing policy awaiting review', 'settings', id);
    return { summary: 'Billing policy submitted for independent review', target: id };
  }
  const row = state.pending;
  requireInput(row?.id === input.id, 'This policy is no longer awaiting a decision.', 409);
  requireInput(row.maker !== ctx.member.subject, 'A separate authorised account must review the policy.', 403);
  requireInput(['approve', 'return'].includes(input.decision), 'Choose approve or return.');
  if (input.decision === 'approve') state.active = { ...row.policy, id: row.id, approvedAt: at, note };
  delete state.pending;
  notify([row.maker], input.decision === 'approve' ? 'Billing policy approved' : 'Billing policy returned', 'settings', row.id);
  return { summary: input.decision === 'approve' ? 'Billing policy approved for future register drafts' : 'Billing policy returned', target: row.id };
}

const day = 86_400_000;
const between = (start, end) => Math.round((Date.parse(end) - Date.parse(start)) / day);
const later = (a, b) => a > b ? a : b;
const earlier = (a, b) => a < b ? a : b;
const ratio = (numerator, denominator) => Number((numerator + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));

export async function billingReadings(db, propertyId, start, policy) {
  if (policy.water == null && policy.electricity == null) return null;
  const previous = new Date(Date.parse(start) - day).toISOString().slice(0, 7);
  return { period: previous, rows: await all(db, 'select id, unit_id, meter_code, kind, previous_value, current_value from erp_meter_reading where property_id=? and period=? and status=?', propertyId, previous, 'approved') };
}

export function calcBill({ unit, terms, start, next, policy, readings }) {
  const parts = terms.sort((a, b) => a.term.start.localeCompare(b.term.start));
  const { lease } = parts[0];
  const first = parts[0].term;
  const last = parts.at(-1).term;
  const from = later(first.start, start);
  const until = last.end ? earlier(last.end, next) : next;
  const partial = parts.length > 1 || !covers(first, start) || until < next;
  requireInput(!partial || policy.prorate,
    'Unit ' + unit.code + ' changes tenancy or rent mid-month. Approve a proration policy to stage this bill.');
  const month = between(start, next);
  function weighted(key) {
    const weightedAmount = parts.reduce((sum, { term }) => {
      const days = between(later(term.start, start), term.end ? earlier(term.end, next) : next);
      return sum + BigInt(term[key]) * BigInt(days);
    }, 0n);
    return ratio(weightedAmount, month);
  }
  const rent = partial ? weighted('rent') : first.rent;
  let water = partial ? weighted('water') : first.water;
  const details = [];
  if (partial) details.push('Prorated across ' + between(from, until) + ' of ' + month + ' days');
  if (readings) {
    const previousStart = readings.period + '-01';
    const tenantWasPresent = lease.terms.some(term => term.start <= previousStart && (!term.end || term.end >= start));
    requireInput(tenantWasPresent && !partial, 'Unit ' + unit.code + ' has a tenant change. Verify its final metered charges separately.');
    for (const kind of ['water', 'electricity']) {
      if (policy[kind] == null) continue;
      const found = readings.rows.filter(row => row.unit_id === unit.id && row.kind === kind);
      requireInput(found.length, 'Approve the ' + kind + ' reading for ' + unit.code + ' in ' + readings.period + ' before staging bills.');
      const used = found.reduce((sum, row) => sum + row.current_value - row.previous_value, 0);
      const charge = ratio(BigInt(used) * BigInt(policy[kind]), 1000);
      if (kind === 'water') water = charge;
      else water += charge;
      details.push(kind + ' ' + readings.period + ' · ' + (used / 1000) + ' units · meters ' + found.map(row => row.meter_code).join(', '));
    }
  }
  return { rent, water, from, until, first, last, lease, partial, detail: details.join(' | ').slice(0, 250) };
}

export const applicableTerms = (data, unit, start, next) => data.tenancies.filter(lease => lease.unit === unit.id)
  .map(lease => lease.terms.filter(term => overlaps(term, start, next)).map(term => ({ lease, term }))).filter(group => group.length);
