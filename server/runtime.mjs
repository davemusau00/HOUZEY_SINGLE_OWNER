import { apiRoute } from '../shared/api.mjs';
import { apiRequest } from './http.mjs';

const healthHeaders = { 'cache-control': 'no-store' };

export function isApplicationRoute(path) {
  return apiRoute(path) !== null || ['/live', '/ready', '/demo', '/demo/'].includes(path);
}

export function sitesIdentity(headers) {
  const id = headers.get('oai-authenticated-user-id');
  const name = headers.get('oai-authenticated-user-full-name');
  if (!id) return null;
  if (name && headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { return { id, name: decodeURIComponent(name) }; }
    catch { return { id, name: null }; }
  }
  return { id, name };
}

export async function applicationFetch(request, db, serveAssets, { identity = null, phone = false, pushEnabled = false, continuous = null } = {}) {
  const url = new URL(request.url);
  const route = apiRoute(url.pathname);
  if (route === '/continuous/status' && request.method === 'GET') {
    if (!identity?.id) return Response.json({error:'Sign in to HOUZEY'}, {status:401,headers:healthHeaders});
    return Response.json({enabled:!!continuous}, {headers:healthHeaders});
  }
  // Legacy rent campaigns still read historical books. Disable their dispatch in the isolated continuous runtime.
  if (continuous && request.method === 'POST' && /^\/properties\/[A-Za-z0-9_-]{1,80}\/operations\/(campaign-draft|campaign-preview|campaign-confirm|arrears-remind)$/.test(route ?? '')) {
    return Response.json({error:'Legacy campaigns are unavailable in the isolated continuous-finance rehearsal. Use scoped portal account updates only.'}, {status:409,headers:healthHeaders});
  }
  if (route !== null && /^\/properties\/[A-Za-z0-9_-]{1,80}\/continuous(?:\/|$)/.test(route)) {
    if (!continuous) return Response.json({ error: 'Continuous finance is not enabled.' }, { status: 404, headers: healthHeaders });
    return continuous.handle(request, identity, route);
  }
  if (route !== null) return apiRequest(request, db, identity, { pushEnabled });
  if (url.pathname === '/demo' || url.pathname === '/demo/') {
    return Response.redirect(new URL('/', url), 308);
  }
  if (url.pathname === '/live') return Response.json({ status: 'up' }, { headers: healthHeaders });
  if (url.pathname === '/ready') {
    try {
      await db.prepare('select property_id from pilot_book limit 1').first();
      await db.prepare('select id from erp_property limit 1').first();
      await db.prepare('select property_id from erp_operations limit 1').first();
      await db.prepare('select id from erp_register_import limit 1').first();
      await db.prepare('select template_id from erp_checklist_run limit 1').first();
      await db.prepare('select id from erp_meter_reading limit 1').first();
      await db.prepare('select id from erp_receipt_print limit 1').first();
      await db.prepare('select id from erp_finance_alert limit 1').first();
      await db.prepare('select id from erp_record_file limit 1').first();
      if (phone) await db.prepare('select subject from erp_login_account limit 1').first();
      if (phone && pushEnabled) await db.prepare('select alert_id from erp_push_job limit 1').first();
      return Response.json({ status: 'ready' }, { headers: healthHeaders });
    } catch {
      return Response.json({ status: 'unavailable' }, { status: 503, headers: healthHeaders });
    }
  }
  return serveAssets ? serveAssets(request) : new Response('Page unavailable', { status: 404 });
}
