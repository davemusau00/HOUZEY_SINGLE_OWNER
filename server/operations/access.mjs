import { propertySettings, requireInput } from '../books/inputs.mjs';
import { all, bookPropertyId, one } from '../db/queries.mjs';
import { teamRoles } from '../../shared/operations.mjs';

export const emptyOperations = () => ({
  units: [], tenancies: [], census: [], grants: [], repairs: [], fieldNotes: [], enquiries: [], expenses: [],
  threads: [], alerts: [], deliveries: [], noticeReads: [], promises: [], settings: { instructions: '', instructionsSw: '' },
});

const configOf = row => JSON.parse(row.settings_json);
const recipient = (data, subject) => data.grants.find(grant => grant.active && grant.subject === subject);
export const team = (data, owner) => [owner, ...data.grants.filter(grant => grant.active && teamRoles.includes(grant.role))];

export function propertyMemberships(ctx) {
  const subject = ctx.subject ?? ctx.member?.subject;
  const memberships = [];
  if (ctx.owner.subject === subject) memberships.push({ id: 'owner', subject, role: 'operator', scope: null, units: [], name: ctx.owner.name });
  memberships.push(...ctx.data.grants.filter(grant => grant.active && grant.subject === subject));
  return memberships;
}

export async function propertyContext(db, id, subject, acceptingInvitation = false, membershipId = null) {
  const row = await one(db, 'select p.*, o.version as ops_version, o.data_json from erp_property p left join erp_operations o on o.property_id=p.id where p.id=?', id);
  if (row) {
    const data = row.data_json ? JSON.parse(row.data_json) : emptyOperations();
    const config = configOf(row);
    const owner = { id: 'owner', subject: row.owner_subject, role: 'operator', name: config.operator, scope: null, units: [] };
    const draft = acceptingInvitation ? data.grants.find(row => row.subject === subject && !row.revoked && !row.active && row.invitation) : null;
    const memberships = [
      ...(owner.subject === subject ? [owner] : []),
      ...data.grants.filter(grant => grant.active && grant.subject === subject),
    ];
    const selected = membershipId ? memberships.find(item => item.id === membershipId) : null;
    requireInput(!membershipId || selected, 'This property role or tenancy is unavailable for this account.', 404);
    const member = selected ?? (acceptingInvitation
      ? draft ?? (owner.subject === subject ? owner : recipient(data, subject))
      : owner.subject === subject ? owner : recipient(data, subject));
    requireInput(member, 'This property workspace is unavailable.', 404);
    return { id, config, owner, member, memberships, subject, data, version: row.ops_version ?? 0 };
  }
  const legacy = await one(db, "select b.state_json, b.created_at from pilot_book b join pilot_member m on m.book_id=b.id where b.id=? and m.subject=? and m.role='owner' and " + bookPropertyId + '=?', id, subject, id);
  requireInput(legacy, 'This property workspace is unavailable.', 404);
  const config = propertySettings(JSON.parse(legacy.state_json).config);
  const owner = { id: 'owner', subject, role: 'operator', name: config.operator, scope: null, units: [] };
  return { id, config, owner, member: owner, memberships: [owner], subject, version: 0, data: emptyOperations(), legacy };
}

export async function accessibleProperties(db, subject) {
  const rows = await all(db, "select distinct p.id from erp_property p left join erp_operations o on o.property_id=p.id where p.owner_subject=? or exists (select 1 from json_each(o.data_json,'$.grants') g where json_extract(g.value,'$.subject')=? and json_extract(g.value,'$.active')=1) union select b.id from pilot_book b join pilot_member m on m.book_id=b.id where m.role='owner' and m.subject=? and b.property_id is null and b.id=" + bookPropertyId + ' and not exists (select 1 from erp_property p where p.id=b.id)', subject, subject, subject);
  const views = await Promise.allSettled(rows.map(({ id }) => propertyContext(db, id, subject)));
  return views.flatMap(result => {
    if (result.status === 'fulfilled') return [result.value];
    if (result.reason?.status === 404) return [];
    throw result.reason;
  }).sort((a, b) => a.config.property.localeCompare(b.config.property));
}

export function tenancyUnits(ctx) {
  if (ctx.member.role === 'tenant') {
    return ctx.data.tenancies.filter(row => row.id === ctx.member.scope).map(row => row.unit);
  }
  return ctx.member.units ?? [];
}

export function canReadThread(ctx, thread) {
  return teamRoles.includes(ctx.member.role) && thread.participants.includes(ctx.member.subject);
}

export function visibleRepair(ctx, repair) {
  const { role, subject, scope, units } = ctx.member;
  if (role === 'tenant') return repair.tenancy === scope;
  if (role === 'caretaker') return units.includes(repair.unit) && (repair.assignee === subject || repair.reporter === subject);
  return ['operator', 'manager', 'desk'].includes(role);
}
