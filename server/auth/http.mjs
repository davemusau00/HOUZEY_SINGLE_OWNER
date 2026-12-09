import { apiRoute } from '../../shared/api.mjs';
import { kenyaPhone } from '../../shared/phone.mjs';
import { PilotError, requireInput } from '../books/inputs.mjs';
import { clientKey } from '../books/repository.mjs';
import { all, one } from '../db/queries.mjs';
import { readJSON } from '../http.mjs';
import { kcbOnboardingAction } from '../operations/integrations.mjs';
import { updateOperations } from '../operations/workspace.mjs';
import { registerPush, removePush, statusPush } from '../push/store.mjs';
import { applicationFetch } from '../runtime.mjs';
import { accountAdminView, decideReset, inviteAccount, reauthenticate, refreshActivation, updateAccount } from './admin.mjs';
import { newPassword, passwordVerifier, verifyPassword } from './passwords.mjs';
import { administrators, auditWhen, hashToken, makeToken, plusMinutes, sessionAccount, tokenPattern } from './store.mjs';

const minutes = 60_000;
const sharedLifetime = 45;
const phoneHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const acceptedReset = { message: 'If that phone number has an active HOUZEY account, its administrator will receive your request.' };
const invalidLogin = 'The phone number or password is incorrect, or your account is unavailable.';

function result(body, status = 200, cookie) {
  return Response.json(body, { status, headers: { ...phoneHeaders, ...(cookie && { 'set-cookie': cookie }) } });
}

function cookieConfig(request) {
  const { protocol, hostname } = new URL(request.url);
  if (protocol === 'https:') return { name: '__Host-houzey_session', attrs: 'Path=/; HttpOnly; Secure; SameSite=Lax' };
  requireInput(['127.0.0.1','localhost','[::1]'].includes(hostname), 'HOUZEY phone sign-in requires HTTPS.', 503);
  return { name: 'houzey_local_session', attrs: 'Path=/; HttpOnly; SameSite=Lax' };
}

async function cookieToken(request) {
  const { name } = cookieConfig(request);
  const cookies = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith(name + '='));
  const token = cookies.length === 1 ? cookies[0].slice(name.length + 1) : '';
  return tokenPattern.test(token) ? hashToken(token) : null;
}

function sessionCookie(request, token, age) {
  const { name, attrs } = cookieConfig(request);
  return name + '=' + token + '; ' + attrs + (age == null ? '' : '; Max-Age=' + age);
}

async function currentSession(db, hash, at) {
  if (!hash) return null;
  const row = await one(db, `select a.*,s.expires_at,s.created_at as session_created_at from erp_login_session s join erp_login_account a on a.subject=s.subject
    where s.token_hash=? and s.expires_at>? and s.auth_version=a.auth_version and a.status='active'`, hash, at);
  return row ? { ...sessionAccount(row), expiresAt: row.expires_at,
    sharedDevice: Date.parse(row.expires_at) - Date.parse(row.session_created_at) === sharedLifetime * minutes } : null;
}

async function takeBudget(db, action, key, duration, limit, time) {
  const expires = (Math.floor(time / duration) + 1) * duration;
  const bucket = await hashToken([action, key, expires].join(':'));
  const row = await one(db, 'insert into erp_login_throttle(bucket,hits,expires) values(?,1,?) on conflict(bucket) do update set hits=min(hits+1,1000) returning hits', bucket, expires);
  return row.hits <= limit;
}

async function signIn(db, request, input, previous, ip, at) {
  const time = Date.parse(at);
  const number = kenyaPhone(input.phone);
  await db.prepare('delete from erp_login_throttle where expires<=?').bind(time).run();
  const allowed = await takeBudget(db, 'login-ip', ip, 15 * minutes, 60, time) &&
    await takeBudget(db, 'login-phone', number ?? 'invalid', 15 * minutes, 10, time);
  requireInput(allowed, 'Too many sign-in attempts. Wait a few minutes and try again.', 429);
  const row = number ? await one(db, "select * from erp_login_account where phone=? and status='active'", number) : null;
  const good = await verifyPassword(input.password, row?.verifier);
  requireInput(row && good, invalidLogin, 401);
  const token = makeToken();
  const hash = await hashToken(token);
  const shared = input.shared === true;
  const lifetime = shared ? sharedLifetime : administrators.includes(row.authority) ? 240 : 480;
  const expires = plusMinutes(at, lifetime);
  const [written] = await db.batch([
    db.prepare(`insert into erp_login_session(token_hash,subject,auth_version,created_at,expires_at)
      select ?,subject,auth_version,?,? from erp_login_account where subject=? and auth_version=? and status='active'`)
      .bind(hash, at, expires, row.subject, row.auth_version),
    ...(previous && !shared ? [db.prepare(`update erp_push_subscription set session_hash=?
      where session_hash=? and subject=? and auth_version=?
      and exists (select 1 from erp_login_session where token_hash=?)`)
      .bind(hash, previous, row.subject, row.auth_version, hash)] : []),
    ...(previous ? [db.prepare(`delete from erp_push_subscription where session_hash=?
      and exists (select 1 from erp_login_session where token_hash=?)`).bind(previous, hash)] : []),
    db.prepare('delete from erp_login_session where expires_at<=? or token_hash=?').bind(at, previous),
  ]);
  requireInput(written.meta.changes === 1, invalidLogin, 401);
  return result({ signedIn: true }, 200, sessionCookie(request, token, shared ? null : lifetime * 60));
}

async function requestReset(db, input, ip, at) {
  const number = kenyaPhone(input.phone);
  requireInput(number, 'Enter a Kenyan mobile number, for example 0712 345 678.');
  const time = Date.parse(at);
  await db.prepare('delete from erp_login_throttle where expires<=?').bind(time).run();
  const allowed = await takeBudget(db, 'reset-ip', ip, 60 * minutes, 30, time) && await takeBudget(db, 'reset-phone', number, 60 * minutes, 3, time);
  if (!allowed) return result(acceptedReset);
  await db.batch([
    db.prepare(`update erp_login_recovery set status='expired',token_hash=null where expires_at<=? and kind='reset' and status in ('requested','issued')
      and subject=(select subject from erp_login_account where phone=?)`).bind(at, number),
    db.prepare(`insert into erp_login_recovery(id,subject,kind,status,requested_at,expires_at)
      select ?,subject,'reset','requested',?,? from erp_login_account where phone=? and status='active' on conflict do nothing`)
      .bind(crypto.randomUUID(), at, plusMinutes(at, 48 * 60), number),
  ]);
  return result(acceptedReset);
}

async function redeem(db, input, ip, at) {
  requireInput(typeof input.token === 'string' && tokenPattern.test(input.token) && ['activation','reset'].includes(input.kind),
    'This link is invalid, expired or already used.', 404);
  requireInput(await takeBudget(db, 'redeem-ip', ip, 15 * minutes, 60, Date.parse(at)), 'Too many attempts. Try again in a few minutes.', 429);
  const hash = await hashToken(input.token);
  const current = input.kind === 'activation' ? 'invited' : 'active';
  const row = await one(db, `select r.id,a.subject,a.phone,a.auth_version from erp_login_recovery r join erp_login_account a on a.subject=r.subject
    where r.token_hash=? and r.kind=? and r.status='issued' and r.expires_at>? and a.status=?`, hash, input.kind, at, current);
  requireInput(row, 'This link is invalid, expired or already used.', 404);
  const verifier = await passwordVerifier(newPassword(input.password, input.confirmation, row.phone));
  const event = crypto.randomUUID();
  const now = new Date().toISOString();
  const changedAccount = 'exists (select 1 from erp_login_account where subject=? and last_change=?)';
  const [link] = await db.batch([
    db.prepare(`update erp_login_recovery set status='used',token_hash=null,completion_id=? where id=? and token_hash=? and status='issued' and expires_at>?
      and exists (select 1 from erp_login_account where subject=? and auth_version=? and status=?)`)
      .bind(event, row.id, hash, now, row.subject, row.auth_version, current),
    db.prepare(`update erp_login_account set status='active',verifier=?,auth_version=auth_version+1,last_change=?
      where subject=? and exists (select 1 from erp_login_recovery where id=? and completion_id=?)`)
      .bind(verifier, event, row.subject, row.id, event),
    db.prepare('delete from erp_login_session where subject=? and ' + changedAccount).bind(row.subject, row.subject, event),
    db.prepare("update erp_login_recovery set status='expired',token_hash=null where subject=? and status in ('requested','issued') and " + changedAccount)
      .bind(row.subject, row.subject, event),
    auditWhen(db, event, row.subject, row.subject, input.kind === 'activation' ? 'account-activated' : 'password-reset', now, null,
      changedAccount, [row.subject, event]),
  ]);
  requireInput(link.meta.changes === 1, 'This link is invalid, expired or already used.', 404);
}

async function revokeSessions(db, actor, input, at, change = false) {
  const row = await one(db, 'select verifier,phone from erp_login_account where subject=? and auth_version=?', actor.id, actor.version);
  requireInput(row && await verifyPassword(input.currentPassword, row.verifier), 'Confirm your current password.', 403);
  let verifier = row.verifier;
  if (change) {
    const value = newPassword(input.password, input.confirmation, row.phone);
    requireInput(value !== input.currentPassword.normalize('NFC'), 'Choose a different password.');
    verifier = await passwordVerifier(value);
  }
  const event = crypto.randomUUID();
  const bound = 'exists (select 1 from erp_login_account where subject=? and last_change=?)';
  const [changed] = await db.batch([
    db.prepare("update erp_login_account set verifier=?,auth_version=auth_version+1,last_change=? where subject=? and auth_version=? and status='active'")
      .bind(verifier, event, actor.id, actor.version),
    db.prepare('delete from erp_login_session where subject=? and ' + bound).bind(actor.id, actor.id, event),
    db.prepare("update erp_login_recovery set status='expired',token_hash=null where subject=? and status in ('requested','issued') and " + bound)
      .bind(actor.id, actor.id, event),
    auditWhen(db, event, actor.id, actor.id, change ? 'password-changed' : 'sessions-revoked', at, null, bound, [actor.id, event]),
  ]);
  requireInput(changed.meta.changes === 1, 'Your session changed. Sign in again and retry.', 409);
}

async function clearSession(db, current) {
  if (!current) return;
  await db.batch([
    db.prepare('delete from erp_push_subscription where session_hash=?').bind(current),
    db.prepare('delete from erp_login_session where token_hash=?').bind(current),
  ]);
}

async function authRoute(request, db, route, actor, current, context, at) {
  if (route === '/auth/status' && request.method === 'GET') {
    const owner = await one(db, "select subject from erp_login_account where authority='owner' limit 1");
    return result({ mode: 'phone', needsSetup: !owner });
  }
  if (route === '/auth/admin' && request.method === 'GET') {
    requireInput(actor, 'Sign in to manage accounts.', 401);
    requireInput(administrators.includes(actor.authority), 'Account management is available to the owner and technical administrators.', 403);
    return result(await accountAdminView(db, actor, at));
  }
  if (route === '/auth/sessions' && request.method === 'GET') {
    requireInput(actor, 'Sign in to review your sessions.', 401);
    const rows = await all(db, `select created_at,expires_at,token_hash=? as current from erp_login_session
      where subject=? and auth_version=? and expires_at>? order by created_at desc limit 50`, current, actor.id, actor.version, at);
    return result(rows.map(row => ({ createdAt: row.created_at, expiresAt: row.expires_at, current: !!row.current })));
  }
  requireInput(request.method === 'POST', 'This authentication route is unavailable.', 404);
  const input = await readJSON(request, new URL(request.url).origin, 8_192);
  const ip = context.ip ?? 'local';
  if (route === '/auth/login') return signIn(db, request, input, current, ip, at);
  if (route === '/auth/request-reset') return requestReset(db, input, ip, at);
  if (route === '/auth/redeem') {
    await redeem(db, input, ip, at);
    await clearSession(db, current);
    return result({ completed: true }, 200, sessionCookie(request, '', 0));
  }
  if (route === '/auth/logout') {
    await clearSession(db, current);
    return result({ signedOut: true }, 200, sessionCookie(request, '', 0));
  }
  requireInput(actor, 'Sign in to continue.', 401);
  requireInput(await takeBudget(db, 'signed-action', actor.id, 15 * minutes, 45, Date.parse(at)), 'Too many account requests. Try again in a few minutes.', 429);
  if (route === '/auth/change-password' || route === '/auth/logout-all') {
    await revokeSessions(db, actor, input, at, route === '/auth/change-password');
    return result({ completed: true }, 200, sessionCookie(request, '', 0));
  }
  if (route === '/auth/admin/invite') return result(await inviteAccount(db, actor, input, at), 201);
  const decision = /^\/auth\/admin\/resets\/([a-f0-9-]{36})$/.exec(route);
  if (decision) return result(await decideReset(db, actor, decision[1], input, at));
  const account = /^\/auth\/admin\/accounts\/([a-z0-9_-]{1,180})\/(activation|details)$/i.exec(route);
  if (account) return result(await (account[2] === 'activation' ? refreshActivation(db, actor, account[1], input, at)
    : updateAccount(db, actor, account[1], input, at)));
  return result({ error: 'This authentication route is unavailable.' }, 404);
}

async function pushRoute(request, db, route, actor, current, push, at) {
  requireInput(actor, 'Sign in to manage push notifications.', 401);
  const publicKey = actor.sharedDevice ? null : push?.publicKey ?? null;
  if (route === '/push/config' && request.method === 'GET') return result({ publicKey });
  if (route === '/push/subscriptions/status' && request.method === 'POST') {
    const input = await readJSON(request, new URL(request.url).origin, 6_144);
    return result(publicKey ? await statusPush(db, actor, current, input, at) : { subscribed: false });
  }
  if (route === '/push/subscriptions' && ['POST', 'DELETE'].includes(request.method)) {
    const input = await readJSON(request, new URL(request.url).origin, 6_144);
    requireInput(await takeBudget(db, 'push-changes', actor.id, 15 * minutes, 30, Date.parse(at)), 'Too many notification changes. Try again in a few minutes.', 429);
    if (request.method === 'DELETE') return result(await removePush(db, actor, current, input, at));
    requireInput(publicKey, 'Push notifications are unavailable in this session.', 503);
    return result(await registerPush(db, actor, current, input, at));
  }
  return result({ error: 'This notification route is unavailable.' }, 404);
}

export async function phoneFetch(request, db, serveAssets, context = {}) {
  const url = new URL(request.url);
  const route = apiRoute(url.pathname);
  const pushEnabled = !!context.push?.publicKey;
  if (route === null) return applicationFetch(request, db, serveAssets, { phone: true, pushEnabled });
  try {
    const at = new Date().toISOString();
    const current = await cookieToken(request);
    const actor = await currentSession(db, current, at);
    if (route.startsWith('/auth/')) return await authRoute(request, db, route, actor, current, context, at);
    if (route.startsWith('/push/')) return await pushRoute(request, db, route, actor, current, context.push, at);
    const kcb = /^\/properties\/([0-9a-f-]{36})\/integrations\/kcb-buni$/.exec(route);
    if (kcb && request.method === 'POST') {
      requireInput(actor, 'Sign in to change integration settings.', 401);
      requireInput(actor.authority === 'owner', 'Only the workspace owner can change integration settings.', 403);
      const body = await readJSON(request, url.origin, 8_192);
      const allowed = ['version', 'channelId', 'mode', 'currentPassword'];
      requireInput(Object.keys(body).every(key => allowed.includes(key)), 'Use the available integration settings.');
      const { version, channelId, mode, currentPassword } = body;
      const key = clientKey(request.headers.get('idempotency-key'));
      requireInput(await takeBudget(db, 'signed-action', actor.id, 15 * minutes, 45, Date.parse(at)), 'Too many account requests. Try again in a few minutes.', 429);
      await reauthenticate(db, actor, currentPassword);
      return result(await updateOperations(db, kcb[1], actor.id, kcbOnboardingAction,
        { version, membership: 'owner', input: { channelId, mode } }, key, { actor }));
    }
    return await applicationFetch(request, db, serveAssets, { identity: actor, phone: true, pushEnabled, continuous: context.continuous ?? null });
  } catch (error) {
    if (error instanceof PilotError) return result({ error: error.message }, error.status);
    const reference = crypto.randomUUID();
    console.error('HOUZEY sign-in request failed', reference, error?.name);
    return result({ error: 'HOUZEY could not complete the account request. Reference ' + reference + '.' }, 500);
  }
}
