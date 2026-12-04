import { requireInput } from '../books/inputs.mjs';
import { auditWhen } from '../auth/store.mjs';

const pushHosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']);
const enrollmentLimit = 12;

export function validPushEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !/^[\x21-\x7e]+$/.test(endpoint)) return false;
  try {
    const url = new URL(endpoint);
    if (url.href !== endpoint || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
        url.pathname === '/') return false;
    return pushHosts.has(url.hostname) || url.hostname.endsWith('.push.apple.com') || url.hostname.endsWith('.notify.windows.com');
  } catch {
    return false;
  }
}

function endpointOf(input) {
  requireInput(validPushEndpoint(input.endpoint), 'This browser push service is not supported.');
  return input.endpoint;
}

function decodedKey(value, chars, bytes) {
  requireInput(typeof value === 'string' && value.length === chars && /^[\w-]+$/.test(value),
    'This browser subscription is invalid.');
  const decoded = Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
  requireInput(decoded.length === bytes, 'This browser subscription is invalid.');
  return decoded;
}

async function subscriptionOf(input, at) {
  const endpoint = endpointOf(input);
  const { p256dh, auth } = input.keys ?? {};
  const publicKey = decodedKey(p256dh, 87, 65);
  decodedKey(auth, 22, 16);
  requireInput(publicKey[0] === 4, 'This browser subscription is invalid.');
  try {
    await crypto.subtle.importKey('raw', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  } catch {
    requireInput(false, 'This browser subscription is invalid.');
  }
  const { expirationTime } = input;
  requireInput(expirationTime == null || Number.isSafeInteger(expirationTime) &&
    expirationTime > Date.parse(at) && expirationTime <= 8.64e15, 'This browser subscription has expired.');
  return { endpoint, p256dh, auth, expiresAt: expirationTime == null ? null : new Date(expirationTime).toISOString() };
}

const activeSession = `exists (select 1 from erp_login_session s join erp_login_account a on a.subject=s.subject
  where s.token_hash=? and s.subject=? and s.auth_version=? and s.expires_at>? and a.auth_version=s.auth_version and a.status='active')`;
const sessionValues = (actor, current, at) => [current, actor.id, actor.version, at];

export async function registerPush(db, actor, current, input, at) {
  const { endpoint, p256dh, auth, expiresAt } = await subscriptionOf(input, at);
  const [, written] = await db.batch([
    db.prepare('delete from erp_push_subscription where subject=? and expires_at<=?').bind(actor.id, at),
    db.prepare(`insert into erp_push_subscription(endpoint,subject,auth_version,session_hash,p256dh,auth,expires_at,created_at)
      select ?,?,?,?,?,?,?,? where ${activeSession} and (
        (select count(*) from erp_push_subscription where subject=?) < ?
        or exists (select 1 from erp_push_subscription where endpoint=? and subject=?))
      on conflict(endpoint) do update set auth_version=excluded.auth_version, session_hash=excluded.session_hash,
        p256dh=excluded.p256dh, auth=excluded.auth, expires_at=excluded.expires_at, created_at=excluded.created_at
      where erp_push_subscription.subject=excluded.subject`)
      .bind(endpoint, actor.id, actor.version, current, p256dh, auth, expiresAt, at,
        ...sessionValues(actor, current, at), actor.id, enrollmentLimit, endpoint, actor.id),
    auditWhen(db, crypto.randomUUID(), actor.id, actor.id, 'push-enabled', at, null, 'changes()=1'),
  ]);
  requireInput(written.meta.changes === 1,
    'This browser could not be enrolled. Clear its previous subscription or disable notifications on an unused device.', 409);
  return { subscribed: true };
}

export async function statusPush(db, actor, current, input, at) {
  const endpoint = endpointOf(input);
  const result = await db.prepare(`update erp_push_subscription set session_hash=?
    where endpoint=? and subject=? and auth_version=? and (expires_at is null or expires_at>?) and ${activeSession}`)
    .bind(current, endpoint, actor.id, actor.version, at, ...sessionValues(actor, current, at)).run();
  return { subscribed: result.meta.changes === 1 };
}

export async function removePush(db, actor, current, input, at) {
  const endpoint = endpointOf(input);
  await db.batch([
    db.prepare(`delete from erp_push_subscription where endpoint=? and subject=? and ${activeSession}`)
      .bind(endpoint, actor.id, ...sessionValues(actor, current, at)),
    auditWhen(db, crypto.randomUUID(), actor.id, actor.id, 'push-disabled', at, null, 'changes()=1'),
  ]);
  return { subscribed: false };
}

export function pushOutboxWrite(db, { property, next, previous, actor, key, fingerprint, at, alerts }) {
  const jobs = db.prepare(`insert into erp_push_job(alert_id,endpoint,subject,property_id,view,target,created_at,next_attempt_at,campaign_id,recipient_id)
    select json_extract(item.value,'$.id'), device.endpoint, device.subject, ?,
      json_extract(item.value,'$.view'), json_extract(item.value,'$.target'), ?, ?,
      json_extract(item.value,'$.campaignId'), json_extract(item.value,'$.recipientId')
    from json_each(?) item
    join erp_push_subscription device on device.subject=json_extract(item.value,'$.subject')
    join erp_login_account recipient on recipient.subject=device.subject
    where recipient.status='active' and recipient.auth_version=device.auth_version
      and (device.expires_at is null or device.expires_at>?) and device.created_at<=?
      and exists (select 1 from erp_operations_event event join erp_operations operations on operations.property_id=event.property_id
        where event.property_id=? and event.revision=? and event.actor=? and event.client_key=? and event.fingerprint=?
        and operations.version=?)
    on conflict(alert_id,endpoint) do nothing`)
    .bind(property, at, at, JSON.stringify(alerts.map(({ id, subject, view, target, campaignId, recipientId }) => ({ id, subject, view, target, campaignId, recipientId }))),
      at, at, property, next, actor, key, fingerprint, previous);
  const outcomes = db.prepare(`insert into erp_push_delivery(alert_id,endpoint,subject,property_id,campaign_id,recipient_id,status,attempts,created_at,updated_at)
    select job.alert_id,job.endpoint,job.subject,job.property_id,job.campaign_id,job.recipient_id,'queued',0,job.created_at,job.created_at
    from erp_push_job job join json_each(?) item on json_extract(item.value,'$.id')=job.alert_id
      and json_extract(item.value,'$.subject')=job.subject
    where job.property_id=? and job.created_at=? on conflict(alert_id,endpoint) do nothing`)
    .bind(JSON.stringify(alerts.map(({ id, subject }) => ({ id, subject }))), property, at);
  return [jobs, outcomes];
}
