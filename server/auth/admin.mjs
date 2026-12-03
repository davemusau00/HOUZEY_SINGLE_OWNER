import { all, one } from '../db/queries.mjs';
import { requireInput, text } from '../books/inputs.mjs';
import { kenyaPhone } from '../../shared/phone.mjs';
import { verifyPassword } from './passwords.mjs';
import { accountDirectory, activeActor, actorValues, administrators, auditWhen, canRecover, hashToken, legacySubjects, makeToken,
  plusMinutes, provision, resetQueue } from './store.mjs';

export async function accountAdminView(db, actor, at) {
  const [accounts, requests, legacy, audit] = await Promise.all([
    accountDirectory(db, actor), resetQueue(db, actor, at), legacySubjects(db, actor.scope),
    all(db, `select e.id,e.action,e.detail,e.at,target.name,approver.name as actor
      from erp_login_audit e join erp_login_account target on target.subject=e.subject
      left join erp_login_account approver on approver.subject=e.actor
      where target.workspace_subject=? order by e.at desc,e.id limit 40`, actor.scope),
  ]);
  return { accounts, requests, legacy, audit };
}

export async function reauthenticate(db, actor, password) {
  requireInput(administrators.includes(actor.authority), 'Only the workspace owner and technical administrators can take this action.', 403);
  const row = await one(db, "select verifier from erp_login_account where subject=? and auth_version=? and status='active'", actor.id, actor.version);
  requireInput(row && await verifyPassword(password, row.verifier), 'Confirm your own current password to continue.', 403);
}

export async function inviteAccount(db, actor, input, at) {
  await reauthenticate(db, actor, input.currentPassword);
  const authority = input.authority ?? 'member';
  requireInput(authority === 'member' || authority === 'tech' && actor.authority === 'owner',
    'Only the owner can invite a technical administrator.', 403);
  if (input.legacySubject) {
    const choices = await legacySubjects(db, actor.scope);
    requireInput(choices.some(row => row.subject === input.legacySubject), 'Choose an eligible existing identity.');
  }
  return provision(db, { actor, subject: input.legacySubject || crypto.randomUUID(), name: input.name, phone: input.phone, authority }, at);
}

export async function decideReset(db, actor, id, input, at) {
  await reauthenticate(db, actor, input.currentPassword);
  const target = await one(db, `select a.*, r.status as request_status, r.expires_at from erp_login_recovery r
    join erp_login_account a on a.subject=r.subject where r.id=? and r.kind='reset' and a.workspace_subject=?`, id, actor.scope);
  requireInput(target && canRecover(actor, target), 'This reset request is unavailable to your account.', 404);
  requireInput(['approve','decline'].includes(input.decision), 'Choose approve or decline.');
  const approved = input.decision === 'approve';
  const note = text(input.note, approved ? 'how you verified the account holder' : 'a reason for declining or cancelling', 240);
  requireInput(target.status === 'active' && target.expires_at > at && (target.request_status === 'requested' ||
    !approved && target.request_status === 'issued'), 'This request changed or expired. Reload the queue.', 409);
  requireInput(!approved || input.confirmed === true, 'Confirm that you verified the account holder through an existing contact.');
  const token = approved ? makeToken() : null;
  const tokenHash = approved ? await hashToken(token) : null;
  const expiresAt = approved ? plusMinutes(at, 30) : target.expires_at;
  const event = crypto.randomUUID();
  const [changed] = await db.batch([
    db.prepare(`update erp_login_recovery set status=?,token_hash=?,expires_at=?,reviewed_by=?,reviewed_at=?,review_note=?,completion_id=?
      where id=? and status=? and expires_at>? and ${activeActor} and exists (select 1 from erp_login_account where subject=? and auth_version=? and status='active')`)
      .bind(approved ? 'issued' : 'declined', tokenHash, expiresAt, actor.id, at, note, event, id, target.request_status, at,
        ...actorValues(actor), target.subject, target.auth_version),
    auditWhen(db, event, target.subject, actor.id, approved ? 'reset-approved' : 'reset-declined', at, note,
      'exists (select 1 from erp_login_recovery where id=? and completion_id=?)', [id, event]),
  ]);
  requireInput(changed.meta.changes === 1, 'This request changed. Reload the queue.', 409);
  return { id, status: approved ? 'issued' : 'declined', ...(token && { token, expiresAt }) };
}

export async function refreshActivation(db, actor, subject, input, at) {
  await reauthenticate(db, actor, input.currentPassword);
  const target = await one(db, 'select subject,workspace_subject,authority,status,auth_version from erp_login_account where subject=? and workspace_subject=?', subject, actor.scope);
  requireInput(target && canRecover(actor, target), 'This account is unavailable to your account.', 404);
  requireInput(target.status === 'invited', 'Use password recovery for an already activated account.', 409);
  const id = crypto.randomUUID();
  const token = makeToken();
  const tokenHash = await hashToken(token);
  const expiresAt = plusMinutes(at, 24 * 60);
  const event = crypto.randomUUID();
  const [changed] = await db.batch([
    db.prepare(`update erp_login_account set last_change=? where subject=? and status='invited' and auth_version=? and ${activeActor}`)
      .bind(event, subject, target.auth_version, ...actorValues(actor)),
    db.prepare(`update erp_login_recovery set status='expired',token_hash=null where subject=? and kind='activation' and status='issued'
      and exists (select 1 from erp_login_account where subject=? and last_change=?)`).bind(subject, subject, event),
    db.prepare(`insert into erp_login_recovery(id,subject,kind,status,requested_at,expires_at,token_hash,reviewed_by,reviewed_at)
      select ?,subject,'activation','issued',?,?,?,?,? from erp_login_account where subject=? and last_change=?`)
      .bind(id, at, expiresAt, tokenHash, actor.id, at, subject, event),
    auditWhen(db, event, subject, actor.id, 'activation-replaced', at, null,
      'exists (select 1 from erp_login_account where subject=? and last_change=?)', [subject, event]),
  ]);
  requireInput(changed.meta.changes === 1, 'The account changed. Refresh it before continuing.', 409);
  return { subject, token, expiresAt };
}

export async function updateAccount(db, actor, subject, input, at) {
  await reauthenticate(db, actor, input.currentPassword);
  const row = await one(db, 'select * from erp_login_account where subject=? and workspace_subject=?', subject, actor.scope);
  requireInput(row && canRecover(actor, row), 'This account is unavailable to your account.', 404);
  const action = input.action;
  const note = text(input.note, 'the reason and verified contact reference', 240);
  requireInput(['change-phone','suspend','restore'].includes(action), 'Choose an account action.');
  requireInput(action === 'change-phone' || row.authority !== 'owner', 'The workspace owner account cannot be suspended.', 403);
  const number = action === 'change-phone' ? kenyaPhone(input.phone) : row.phone;
  requireInput(number && (action !== 'change-phone' || number !== row.phone), 'Enter a different Kenyan mobile number.');
  requireInput(action === 'change-phone' || (action === 'suspend' ? row.status === 'active' : row.status === 'suspended'),
    'This account status changed or the account still needs activation.', 409);
  const status = { suspend: 'suspended', restore: 'active' }[action] ?? row.status;
  const event = crypto.randomUUID();
  const bound = 'exists (select 1 from erp_login_account where subject=? and last_change=?)';
  const [changed] = await db.batch([
    db.prepare(`update erp_login_account set phone=?,status=?,auth_version=auth_version+1,last_change=?
      where subject=? and auth_version=? and ${activeActor} and not exists (select 1 from erp_login_account where phone=? and subject<>?)`)
      .bind(number, status, event, subject, row.auth_version, ...actorValues(actor), number, subject),
    db.prepare('delete from erp_login_session where subject=? and ' + bound).bind(subject, subject, event),
    db.prepare("update erp_login_recovery set status='expired',token_hash=null where subject=? and status in ('requested','issued') and " + bound)
      .bind(subject, subject, event),
    auditWhen(db, event, subject, actor.id, action, at, note, bound, [subject, event]),
  ]);
  requireInput(changed.meta.changes === 1, 'That phone number is already assigned or the account changed.', 409);
  return { subject, status };
}
