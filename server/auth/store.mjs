import { all, bookPropertyId, one } from '../db/queries.mjs';
import { requireInput, text } from '../books/inputs.mjs';
import { kenyaPhone } from '../../shared/phone.mjs';

export const administrators = ['owner', 'tech'];
export const plusMinutes = (at, minutes) => new Date(Date.parse(at) + minutes * 60_000).toISOString();
export const tokenPattern = /^[a-f0-9]{64}$/;

export const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
export const makeToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hashToken = async token => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));

export function sessionAccount(row) {
  return { id: row.subject, name: row.name, mode: 'phone', authority: row.authority, scope: row.workspace_subject,
    version: row.auth_version, phone: row.phone };
}

export const ownerSubjects = db => all(db, "select owner_subject as subject from erp_property union select subject from pilot_member where role='owner' order by 1");

export async function legacySubjects(db, owner) {
  const rows = await all(db, `select json_extract(g.value,'$.subject') as subject, json_extract(g.value,'$.name') as name
    from erp_property p join erp_operations o on o.property_id=p.id, json_each(o.data_json,'$.grants') g
    where p.owner_subject=? and json_extract(g.value,'$.revoked') is null
    union select m.subject, m.subject from pilot_book b join pilot_member m on m.book_id=b.id and m.role='reviewer'
    join pilot_member op on op.book_id=b.id and op.role='owner' where op.subject=?
    and (${bookPropertyId}=b.id or ${bookPropertyId} in (select id from erp_property where owner_subject=?))`, owner, owner, owner);
  const existing = new Set((await all(db, 'select subject from erp_login_account')).map(row => row.subject));
  return [...new Map(rows.filter(row => row.subject && row.subject !== owner && !existing.has(row.subject)).map(row => [row.subject, row])).values()];
}

export function auditWhen(db, eventId, subject, actor, action, at, detail = null, condition = '1', params = []) {
  return db.prepare('insert into erp_login_audit(id,subject,actor,action,detail,at) select ?,?,?,?,?,? where ' + condition)
    .bind(eventId, subject, actor, action, detail, at, ...params);
}

export async function provision(db, { actor = null, subject, name, phone, authority }, at = new Date().toISOString()) {
  const number = kenyaPhone(phone);
  requireInput(number, 'Enter a Kenyan mobile number, for example 0712 345 678.');
  name = text(name, 'an account name', 90);
  requireInput(typeof subject === 'string' && /^[a-z0-9_-]{1,180}$/i.test(subject), 'Choose a valid account identity.');
  const scope = actor?.scope ?? subject;
  const event = crypto.randomUUID();
  const id = crypto.randomUUID();
  const token = makeToken();
  const hash = await hashToken(token);
  const expiresAt = plusMinutes(at, 24 * 60);
  const guard = actor ? activeActor : "not exists (select 1 from erp_login_account where authority='owner')";
  const write = await db.batch([
    db.prepare(`insert into erp_login_account(subject,workspace_subject,name,phone,authority,status,created_at,last_change)
      select ?,?,?,?,?,'invited',?,? where ${guard} on conflict do nothing`)
      .bind(subject, scope, name, number, authority, at, event, ...actorValues(actor)),
    db.prepare(`insert into erp_login_recovery(id,subject,kind,status,requested_at,expires_at,token_hash,reviewed_by,reviewed_at)
      select ?,subject,'activation','issued',?,?,?,?,? from erp_login_account where subject=? and last_change=?`)
      .bind(id, at, expiresAt, hash, actor?.id ?? null, at, subject, event),
    auditWhen(db, event, subject, actor?.id ?? null, 'account-invited', at, null,
      'exists (select 1 from erp_login_account where subject=? and last_change=?)', [subject, event]),
  ]);
  requireInput(write[0].meta.changes === 1, actor ? 'That phone number or identity is already assigned, or your access changed.' :
    'An owner account already exists, or this identity is unavailable.', 409);
  return { subject, token, expiresAt };
}

export async function renewUnclaimedOwner(db, at = new Date().toISOString()) {
  const owner = await one(db, "select subject from erp_login_account where authority='owner' and status='invited' and verifier is null");
  requireInput(owner, 'Only a workspace owner who has never activated can receive a replacement setup link from this command.', 409);
  const { subject } = owner;
  const event = crypto.randomUUID();
  const token = makeToken();
  const expiresAt = plusMinutes(at, 24 * 60);
  const hash = await hashToken(token);
  const [changed] = await db.batch([
    db.prepare("update erp_login_account set last_change=? where subject=? and status='invited' and verifier is null").bind(event, subject),
    db.prepare(`update erp_login_recovery set status='expired',token_hash=null where subject=? and kind='activation' and status='issued'
      and exists (select 1 from erp_login_account where subject=? and last_change=?)`).bind(subject, subject, event),
    db.prepare(`insert into erp_login_recovery(id,subject,kind,status,requested_at,expires_at,token_hash,reviewed_at)
      select ?,subject,'activation','issued',?,?,?,? from erp_login_account where subject=? and last_change=?`)
      .bind(crypto.randomUUID(), at, expiresAt, hash, at, subject, event),
    auditWhen(db, event, subject, null, 'activation-replaced', at, null,
      'exists (select 1 from erp_login_account where subject=? and last_change=?)', [subject, event]),
  ]);
  requireInput(changed.meta.changes === 1, 'The workspace owner already activated their account.', 409);
  return { subject, token, expiresAt };
}

export const activeActor = `exists (select 1 from erp_login_account approver where approver.subject=? and approver.workspace_subject=?
  and approver.auth_version=? and approver.authority in ('owner','tech') and approver.status='active')`;
export const actorValues = actor => actor ? [actor.id, actor.scope, actor.version] : [];

// An administrator can recover another account in their workspace. Technical administrators
// are trusted for owner recovery. The owner handles recovery for technical administrators.
export function canRecover(actor, target) {
  return administrators.includes(actor.authority) && actor.scope === target.workspace_subject && actor.id !== target.subject &&
    (actor.authority === 'owner' || target.authority !== 'tech');
}

export async function accountDirectory(db, actor) {
  requireInput(administrators.includes(actor.authority), 'Only the workspace owner and technical administrators manage login accounts.', 403);
  const rows = await all(db, `select subject,name,phone,authority,status,workspace_subject,
    (select expires_at from erp_login_recovery r where r.subject=a.subject and r.kind='activation' and r.status='issued') as activation_expires
    from erp_login_account a where workspace_subject=? order by authority='owner' desc, name, subject`, actor.scope);
  return rows.map(row => ({ id: row.subject, name: row.name, phone: row.phone, authority: row.authority, status: row.status,
    activationExpires: row.activation_expires, canRecover: canRecover(actor, row) }));
}

export async function resetQueue(db, actor, at, pendingOnly = false) {
  if (!administrators.includes(actor.authority)) return [];
  const rows = await all(db, `select r.id,r.status,r.requested_at,r.expires_at,r.reviewed_at,r.review_note,
    a.subject,a.name,a.phone,a.authority,a.workspace_subject from erp_login_recovery r join erp_login_account a on a.subject=r.subject
    where a.workspace_subject=? and a.subject<>? and a.status='active' and (?='owner' or a.authority<>'tech') and r.kind='reset'
    and r.status in ('requested','issued') and r.expires_at>? and (?=0 or r.status='requested')
    order by r.requested_at desc limit 100`, actor.scope, actor.id, actor.authority, at, Number(pendingOnly));
  return rows.map(row => ({ id: row.id, subject: row.subject, name: row.name, phone: row.phone, role: row.authority,
    status: row.status, at: row.requested_at, expiresAt: row.expires_at, reviewedAt: row.reviewed_at, note: row.review_note }));
}
