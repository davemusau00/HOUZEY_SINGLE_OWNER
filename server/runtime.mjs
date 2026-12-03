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

export async function applicationFetch(request, db, serveAssets, { identity = null, phone = false, pushEnabled = false } = {}) {
  const url = new URL(request.url);
  if (apiRoute(url.pathname) !== null) return apiRequest(request, db, identity, { pushEnabled });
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
