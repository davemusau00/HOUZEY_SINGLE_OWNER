import { createECDH } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { all, one } from '../db/queries.mjs';
import { canReadThread, propertyContext } from '../operations/access.mjs';
import { validPushEndpoint } from './store.mjs';

const lifetimeMs = 10 * 60 * 1000;
const claimLifetimeMs = 30_000;
const requestTimeoutMs = 8_000;
const maxAttempts = 3;
const alertIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const timestamp = milliseconds => new Date(milliseconds).toISOString();

export function pushConfiguration(publicOrigin, env = process.env) {
  const filename = env.HOUZEY_PUSH_KEY_FILE;
  if (!filename) return null;
  const subject = new URL(env.HOUZEY_PUSH_SUBJECT ?? publicOrigin?.origin);
  if (subject.protocol !== 'https:' || subject.username || subject.password || subject.pathname !== '/' || subject.search || subject.hash) {
    throw new Error('The push contact must be a public HTTPS origin.');
  }
  const file = statSync(filename);
  if (!file.isFile() || file.size > 1024) throw new Error('Invalid push key file.');
  const { publicKey, privateKey } = JSON.parse(readFileSync(filename, 'utf8'));
  if (typeof publicKey !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(publicKey) ||
      typeof privateKey !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)) {
    throw new Error('Invalid push key pair.');
  }
  const privateBytes = Buffer.from(privateKey, 'base64url');
  try {
    const curve = createECDH('prime256v1');
    curve.setPrivateKey(privateBytes);
    if (curve.getPublicKey().toString('base64url') !== publicKey) throw new Error('Push keys do not match.');
  } finally {
    privateBytes.fill(0);
  }
  return { subject: subject.origin, publicKey, privateKey };
}

export function createPushSender(vapidDetails, generateRequestDetails, request = fetch) {
  return async ({ endpoint, p256dh, auth }, alertId, ttl) => {
    if (!validPushEndpoint(endpoint)) throw new Error('Unsupported push destination.');
    if (!alertIdPattern.test(alertId)) throw new Error('Invalid push alert reference.');
    const encrypted = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ alertId }), {
      vapidDetails, TTL: ttl, contentEncoding: 'aes128gcm', urgency: 'normal',
    });
    const response = await request(endpoint, {
      method: 'POST',
      headers: encrypted.headers,
      body: encrypted.body,
      redirect: 'error',
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    await response.body?.cancel().catch(() => {});
    return { status: response.status, retryAfter: response.headers.get('retry-after') };
  };
}

const currentDevice = (db, job, at) => one(db, `
  select s.endpoint,s.p256dh,s.auth,s.created_at
  from erp_push_subscription s join erp_login_account a on a.subject=s.subject
  where s.endpoint=? and s.subject=? and a.auth_version=s.auth_version
    and a.status='active' and (s.expires_at is null or s.expires_at>?)
`, job.endpoint, job.subject, at);

async function mayReceive(db, job) {
  let ctx;
  try { ctx = await propertyContext(db, job.property_id, job.subject); }
  catch (error) {
    if (error.status === 404) return false;
    throw error;
  }
  const alert = ctx.data.alerts.find(row => row.id === job.alert_id);
  if (!alert || alert.subject !== job.subject || alert.read || alert.view !== job.view || alert.target !== job.target) return false;
  if (job.view === 'inbox') {
    const thread = ctx.data.threads.find(row => row.id === job.target);
    return thread && canReadThread(ctx, thread);
  }
  return job.view === 'portal' && ctx.member.role === 'tenant' && (ctx.data.deliveries.some(row =>
    row.id === job.target && row.tenancy === ctx.member.scope && row.status === 'delivered') ||
    (ctx.data.promises ?? []).some(row => row.id === job.target && row.tenancy === ctx.member.scope));
}

const removeJobWrite = (db, job, claim) => db.prepare('delete from erp_push_job where alert_id=? and endpoint=? and claimed_at=?')
  .bind(job.alert_id, job.endpoint, claim);
const removeJob = (db, job, claim) => removeJobWrite(db, job, claim).run();

function nextRetry(now, retryAfter, attempt) {
  const providerDelay = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now;
  return now + Math.max(20_000 * attempt, Number.isFinite(providerDelay) ? providerDelay : 0);
}

export async function dispatchPushJobs(db, send, { clock = Date.now, stopped = () => false, reportFailure = () => {} } = {}) {
  const now = clock();
  const at = timestamp(now);
  await db.batch([
    db.prepare(`update erp_push_delivery set status='expired',updated_at=? where status in ('queued','processing') and created_at<=?`)
      .bind(at, timestamp(now - lifetimeMs)),
    db.prepare('delete from erp_push_job where created_at<=? or claimed_at<=?')
      .bind(timestamp(now - lifetimeMs), timestamp(now - claimLifetimeMs)),
    db.prepare('delete from erp_push_subscription where expires_at<=?').bind(at),
  ]);
  const jobs = await all(db, `select * from erp_push_job where claimed_at is null and next_attempt_at<=?
    order by next_attempt_at, created_at limit 12`, at);
  for (const job of jobs) {
    if (stopped()) break;
    const claim = timestamp(clock());
    const claimed = await one(db, `update erp_push_job set claimed_at=?,attempts=attempts+1
      where alert_id=? and endpoint=? and claimed_at is null and next_attempt_at<=? returning attempts`,
    claim, job.alert_id, job.endpoint, claim);
    if (!claimed) continue;
    await db.prepare(`update erp_push_delivery set status='processing',attempts=?,updated_at=? where alert_id=? and endpoint=?`)
      .bind(claimed.attempts, claim, job.alert_id, job.endpoint).run();
    const expires = Date.parse(job.created_at) + lifetimeMs;
    const ttl = Math.floor((expires - clock()) / 1000);
    const device = await currentDevice(db, job, claim);
    if (!Number.isFinite(ttl) || ttl <= 0 || !device || !validPushEndpoint(job.endpoint) || !await mayReceive(db, job)) {
      await db.batch([
        db.prepare(`update erp_push_delivery set status='expired',updated_at=? where alert_id=? and endpoint=?`)
          .bind(timestamp(clock()), job.alert_id, job.endpoint),
        removeJobWrite(db, job, claim),
      ]);
      continue;
    }
    let result;
    try { result = await send(device, job.alert_id, ttl); }
    catch {
      reportFailure('transport failure');
      const retry = nextRetry(clock(), null, claimed.attempts);
      if (claimed.attempts < maxAttempts && retry < expires) {
        await db.batch([
          db.prepare(`update erp_push_job set claimed_at=null,next_attempt_at=? where alert_id=? and endpoint=? and claimed_at=?`)
            .bind(timestamp(retry), job.alert_id, job.endpoint, claim),
          db.prepare(`update erp_push_delivery set status='queued',updated_at=? where alert_id=? and endpoint=?`)
            .bind(timestamp(clock()), job.alert_id, job.endpoint),
        ]);
      } else {
        await db.batch([
          db.prepare(`update erp_push_delivery set status='failed',updated_at=? where alert_id=? and endpoint=?`)
            .bind(timestamp(clock()), job.alert_id, job.endpoint),
          removeJobWrite(db, job, claim),
        ]);
      }
      continue;
    }
    if (!Number.isInteger(result?.status) || result.status < 200 || result.status > 599) {
      reportFailure('invalid provider response');
      result = { status: 503, retryAfter: null };
    }
    if (result.status === 404 || result.status === 410) {
      await db.prepare('delete from erp_push_subscription where endpoint=? and subject=? and created_at=?')
        .bind(job.endpoint, job.subject, device.created_at).run();
    }
    const retryable = result.status === 408 || result.status === 425 || result.status === 429 || result.status >= 500;
    if (retryable && claimed.attempts < maxAttempts) {
      const retry = nextRetry(clock(), result.retryAfter, claimed.attempts);
      if (retry < expires) {
        await db.batch([
          db.prepare(`update erp_push_job set claimed_at=null,next_attempt_at=? where alert_id=? and endpoint=? and claimed_at=?`)
            .bind(timestamp(retry), job.alert_id, job.endpoint, claim),
          db.prepare(`update erp_push_delivery set status='queued',provider_status=?,updated_at=? where alert_id=? and endpoint=?`)
            .bind(result.status, timestamp(clock()), job.alert_id, job.endpoint),
        ]);
        continue;
      }
    }
    if (result.status >= 300 && result.status !== 404 && result.status !== 410) {
      reportFailure('HTTP ' + result.status);
    }
    await db.batch([
      db.prepare(`update erp_push_delivery set status=?,provider_status=?,updated_at=? where alert_id=? and endpoint=?`)
        .bind(result.status >= 200 && result.status < 300 ? 'accepted' : (result.status === 404 || result.status === 410 ? 'expired' : 'failed'),
          result.status, timestamp(clock()), job.alert_id, job.endpoint),
      removeJobWrite(db, job, claim),
    ]);
  }
}

export function startPushDispatcher(db, send) {
  let stopped = false;
  let task;
  let lastWarning = 0;
  const reportFailure = reason => {
    const now = Date.now();
    if (now - lastWarning < 60_000) return;
    console.warn('HOUZEY message push did not complete: ' + reason + '. The in-app inbox remains available.');
    lastWarning = now;
  };
  const tick = () => {
    if (stopped || task) return;
    task = dispatchPushJobs(db, send, { stopped: () => stopped, reportFailure })
      .catch(() => reportFailure('queue processing error')).finally(() => { task = null; });
  };
  const timer = setInterval(tick, 3_000);
  timer.unref();
  tick();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await task;
  };
}
