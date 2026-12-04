import { apiRoute } from '../shared/api.mjs';
import { PilotError, requireInput } from './books/inputs.mjs';
import { clientKey, createBook, getBook, getFile, listBooks, updateBook } from './books/repository.mjs';
import { listLearning, saveLearning } from './learning.mjs';
import { createProcedure, listProcedures, updateProcedure } from './procedures.mjs';
import { searchBooks } from './search.mjs';
import { createProperty, getProperty, listProperties, updateProperty } from './properties.mjs';
import { workspace, operationView, updateOperations } from './operations/workspace.mjs';
import { generateRoll, previewRegisterImport, registerImportSource } from './operations/register.mjs';
import { propertyContext } from './operations/access.mjs';
import { previewCollectionMigration } from './operations/collections.mjs';
import { portfolio } from './operations/portfolio.mjs';
import { markQueueSeen, reviewQueue } from './review-queue.mjs';
import { requestReceiptPrint } from './operations/documents.mjs';
import { markFinanceAlert } from './operations/finance-alerts.mjs';
import { readEvidence } from './operations/evidence-files.mjs';
import { accountDirectory, resetQueue } from './auth/store.mjs';
import { one } from './db/queries.mjs';
import { CollectionReferenceError } from '../shared/collection-reference.mjs';
import { campaignsRead } from './operations/campaigns.mjs';

const maxBody = 200_000;
const privateHeaders = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
};

export async function readJSON(request, origin, byteLimit = maxBody) {
  requireInput(request.headers.get('origin') === origin && request.headers.get('sec-fetch-site') !== 'cross-site', 'Use this application to submit changes.', 403);
  requireInput(request.headers.get('content-type')?.split(';')[0] === 'application/json', 'Send JSON for this request.', 415);
  const read = request.body?.getReader();
  requireInput(read, 'Send a request body.', 400);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '', bytes = 0;
  try {
    while (true) {
      const { value, done } = await read.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > byteLimit) {
        await read.cancel().catch(() => {});
        throw new PilotError(413, 'This request is too large.');
      }
      buffer += decoder.decode(value, { stream: true });
    }
    const data = JSON.parse(buffer + decoder.decode());
    requireInput(data && typeof data === 'object' && !Array.isArray(data), 'Send a JSON object.', 400);
    return data;
  } catch (failure) {
    if (failure instanceof PilotError) throw failure;
    throw new PilotError(400, 'The request body is not valid JSON.');
  } finally {
    read.releaseLock();
  }
}

const json = (data, status = 200) => Response.json(data, { status, headers: privateHeaders });

export async function apiRequest(request, db, identity, { pushEnabled = false } = {}) {
  const url = new URL(request.url);
  try {
    const route = apiRoute(url.pathname);
    if (route === '/auth/status' && request.method === 'GET') return json({ mode: 'platform' });
    const subject = identity?.id;
    requireInput(typeof subject === 'string' && subject.length > 0 && subject.length <= 180, 'Sign in to HOUZEY to open your property books.', 401);
    requireInput(db, 'The working database is unavailable.', 503);
    const phone = identity.mode === 'phone';
    if (route === '/session' && request.method === 'GET') {
      await db.prepare('select id from erp_property limit 1').first();
      return json({ id: subject, name: identity.name ?? null, mode: phone ? 'phone' : 'platform',
        ...(phone && { authority: identity.authority, phone: identity.phone, expiresAt: identity.expiresAt,
          remainingMs: Math.max(0, Date.parse(identity.expiresAt) - Date.now()) }) });
    }
    if (route === '/properties' && request.method === 'GET') return json(await listProperties(db, subject));
    if (route === '/properties' && request.method === 'POST') {
      requireInput(!phone || identity.authority === 'owner', 'Only the workspace owner can register a property.', 403);
      return json(await createProperty(db, subject, await readJSON(request, url.origin), clientKey(request.headers.get('idempotency-key'))), 201);
    }
    const property = /^\/properties\/([0-9a-f-]{36})(\/books)?$/.exec(route);
    if (property) {
      const [, id, books] = property;
      if (!books && request.method === 'GET') return json(await getProperty(db, id, subject));
      if (!books && request.method === 'PUT') return json(await updateProperty(db, id, subject, await readJSON(request, url.origin)));
      if (books && request.method === 'POST') {
        return json(await createBook(db, subject, await readJSON(request, url.origin), clientKey(request.headers.get('idempotency-key')), id), 201);
      }
    }
    if (route === '/workspace' && request.method === 'GET') {
      const model = await workspace(db, subject);
      if (phone) {
        model.accountsAdmin = ['owner','tech'].includes(identity.authority);
        if (!model.properties.length && !model.books && identity.authority !== 'owner') model.staff = false;
        if (model.accountsAdmin) {
          const resets = await resetQueue(db, identity, new Date().toISOString(), true);
          model.alerts.push(...resets.map(row => ({ id: row.id, at: row.at, target: row.id, property: 'Account access',
            title: 'Password reset requested · ' + row.name, accountReset: true, read: false })));
          model.alerts.sort((a, b) => b.at.localeCompare(a.at));
        }
      }
      return json(model);
    }
    if (route === '/portfolio' && request.method === 'GET') return json(await portfolio(db, subject, url.searchParams));
    const invitation = /^\/properties\/([0-9a-f-]{36})\/accept-invitation$/.exec(route);
    if (invitation && request.method === 'POST') {
      const input = await readJSON(request, url.origin);
      return json(await updateOperations(db, invitation[1], subject, 'grant-accept', { input }, clientKey(request.headers.get('idempotency-key'))));
    }
    const financeAlert = /^\/finance-alerts\/([0-9a-f]{32})\/read$/.exec(route);
    if (financeAlert && request.method === 'POST') {
      await readJSON(request, url.origin);
      return json(await markFinanceAlert(db, subject, financeAlert[1]));
    }
    const print = /^\/properties\/([0-9a-f-]{36})\/receipt-prints$/.exec(route);
    if (print && request.method === 'POST') return json(await requestReceiptPrint(
      db, print[1], subject, await readJSON(request, url.origin), clientKey(request.headers.get('idempotency-key'))), 201);
    const evidence = /^\/properties\/([0-9a-f-]{36})\/files\/([0-9a-f-]{36})$/.exec(route);
    if (evidence && request.method === 'GET') {
      const file = await readEvidence(db, await propertyContext(db, evidence[1], subject), evidence[2]);
      return new Response(file.bytes, { headers: { ...privateHeaders, 'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="' + file.name + '"', 'cross-origin-resource-policy': 'same-origin' } });
    }
    const registerSource = /^\/properties\/([0-9a-f-]{36})\/register-imports\/([0-9a-f-]{36})$/.exec(route);
    if (registerSource && request.method === 'GET') {
      const [, propertyId, importId] = registerSource;
      const file = await registerImportSource(db, await propertyContext(db, propertyId, subject), importId);
      return new Response(file.contents, { headers: { ...privateHeaders, 'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="' + file.filename.replace(/[^A-Za-z0-9_.-]/g, '_') + '"' } });
    }
    const campaigns = /^\/properties\/([0-9a-f-]{36})\/operations\/campaigns(?:\/([0-9a-f-]{36}))?$/.exec(route);
    if (campaigns && request.method === 'GET') {
      const [, propertyId, campaignId] = campaigns;
      const ctx = await propertyContext(db, propertyId, subject, false, url.searchParams.get('membership'));
      requireInput(ctx.memberships.length <= 1 || url.searchParams.has('membership'), 'Select an authorised property role and tenancy context.', 409);
      return json(await campaignsRead(db, ctx, campaignId ?? null, url.searchParams.get('cursor') ?? ''));
    }
    const operations = /^\/properties\/([0-9a-f-]{36})\/operations(?:\/([a-z-]{1,48}))?$/.exec(route);
    if (operations) {
      const [, id, action] = operations;
      if (!action && request.method === 'GET') {
        const model = await operationView(db, id, subject, { showIntegrations: phone && identity.authority === 'owner',
          membership: url.searchParams.get('membership') });
        if (phone && model.role === 'operator' && identity.authority === 'owner') {
          model.loginAccounts = (await accountDirectory(db, identity)).filter(row => row.id !== subject && row.status !== 'suspended')
            .map(({ id, name, phone, status }) => ({ id, name, phone, status }));
        }
        return json(model);
      }
      if (action === 'rent-roll' && request.method === 'GET') {
        return json(await generateRoll(db, await propertyContext(db, id, subject), url.searchParams.get('period')));
      }
      if (action === 'register-preview' && request.method === 'POST') {
        return json(await previewRegisterImport(db, await propertyContext(db, id, subject), await readJSON(request, url.origin)));
      }
      if (action === 'collection-migration-preview' && request.method === 'POST') {
        return json(await previewCollectionMigration(db, await propertyContext(db, id, subject), await readJSON(request, url.origin)));
      }
      if (action && request.method === 'POST') {
        requireInput(action !== 'grant-accept', 'Use the property invitation link.', 404);
        const body = await readJSON(request, url.origin, action === 'attach-evidence' ? 1_000_000 : maxBody);
        body.membership ??= url.searchParams.get('membership');
        if (phone && action === 'draft-grant') {
          const account = await one(db, "select name from erp_login_account where subject=? and workspace_subject=? and status<>'suspended'", body.input?.subject ?? '', identity.scope);
          requireInput(account, 'Choose an available login account from your workspace.', 422);
          body.input.name = account.name;
        }
        return json(await updateOperations(db, id, subject, action, body, clientKey(request.headers.get('idempotency-key')), {
          pushEnabled: phone && pushEnabled,
        }));
      }
    }
    if (route === '/work-queue/seen' && request.method === 'POST') return json(await markQueueSeen(db, subject, await readJSON(request, url.origin)));
    if (route === '/work-queue' && request.method === 'GET') return json(await reviewQueue(db, subject));
    if (route === '/books' && request.method === 'GET') return json(await listBooks(db, subject));
    if (route === '/books' && request.method === 'POST') {
      requireInput(!phone || identity.authority === 'owner', 'Only the workspace owner can register a property book.', 403);
      const input = await readJSON(request, url.origin);
      return json(await createBook(db, subject, input, clientKey(request.headers.get('idempotency-key'))), 201);
    }
    if (route === '/learning' && request.method === 'GET') return json(await listLearning(db, subject));
    if (route === '/learning' && request.method === 'POST') return json(await saveLearning(db, subject, await readJSON(request, url.origin)));
    if (route === '/search' && request.method === 'GET') return json(await searchBooks(db, subject, url.searchParams.get('q')));
    const procedures = /^\/books\/([0-9a-f-]{36})\/procedures(?:\/([0-9a-f-]{36}))?$/.exec(route);
    if (procedures) {
      const [, book, id] = procedures;
      if (request.method === 'GET' && !id) return json(await listProcedures(db, book, subject));
      if (request.method === 'POST') {
        const input = await readJSON(request, url.origin);
        return id ? json(await updateProcedure(db, book, subject, id, input)) : json(await createProcedure(db, book, subject, input), 201);
      }
    }
    const match = /^\/books\/([0-9a-f-]{36})(?:\/(commands|evidence)\/([a-z0-9-]{1,64}))?$/.exec(route);
    if (match) {
      const [, id, sub, key] = match;
      if (!sub && request.method === 'GET') return json(await getBook(db, id, subject));
      if (sub === 'commands' && request.method === 'POST') {
        const input = await readJSON(request, url.origin);
        return json(await updateBook(db, id, subject, key, input, clientKey(request.headers.get('idempotency-key'))));
      }
      if (sub === 'evidence' && request.method === 'GET') {
        const file = await getFile(db, id, key, subject);
        return new Response(file.contents, { headers: { ...privateHeaders, 'content-type': 'application/octet-stream',
          'content-disposition': 'attachment; filename="' + file.name.replace(/[^A-Za-z0-9_.-]/g, '_') + '"' } });
      }
    }
    return json({ error: 'This HOUZEY route is unavailable.' }, 404);
  } catch (failure) {
    if (failure instanceof PilotError) return json({ error: failure.message, details: failure.details }, failure.status);
    if (failure instanceof CollectionReferenceError) return json({ error: failure.message }, 422);
    const reference = crypto.randomUUID();
    console.error('HOUZEY request failed', reference, failure?.name);
    return json({ error: 'The server could not complete this request. Retry the same action or contact support with ' + reference + '.' }, 500);
  }
}
