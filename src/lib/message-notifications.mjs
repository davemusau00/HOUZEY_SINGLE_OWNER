import { portalRoles, staffRoles } from '../../shared/operations.mjs';

const alertIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function messageNotificationId(value) {
  return typeof value === 'string' && alertIdPattern.test(value) ? value : null;
}

// Resolve the opaque ID from the signed-in workspace. The notification never supplies a route.
export function messageNotificationRoute(id, workspace) {
  const alert = workspace.alerts.find(item => item.id === id);
  const property = alert && workspace.properties.find(item => item.id === alert.propertyId);
  if (!property || !messageNotificationId(alert.target)) return null;
  const membership = property.memberships?.find(item => item.id === alert.membership);
  const role = membership?.role ?? property.role;
  const scoped = { scope: property.id, ...(membership && { membership: membership.id }), target: alert.target };
  if (alert.view === 'portal' && portalRoles.includes(role)) {
    return { view: 'portal', ...scoped };
  }
  if (alert.view === 'inbox' && role === 'caretaker') {
    return { view: 'portal', ...scoped, tab: 'Messages' };
  }
  if (alert.view === 'repairs' && role === 'caretaker') return { view: 'portal', ...scoped, tab: 'Repairs' };
  if (alert.view === 'inbox') return staffRoles.includes(role) ? { view: 'messages', ...scoped } : null;
  const pages = { repairs: ['repairs', [...staffRoles, 'caretaker']], payments: ['payments', ['operator', 'finance', 'desk']],
    'owner-finance': ['owner-finance', ['operator', 'finance', 'manager']], settings: ['settings', ['operator', 'finance']],
    tenants: ['tenants', staffRoles], today: ['today', staffRoles] };
  const page = pages[alert.view];
  return page?.[1].includes(role) ? { view: page[0], ...scoped } : null;
}

export function supportsMessagePush() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
}

export function decodePushKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(value)) throw new Error('Invalid push key');
  const key = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='), char => char.charCodeAt(0));
  if (key.length !== 65 || key[0] !== 4) throw new Error('Invalid push key');
  return key;
}

export async function unsubscribeDevicePush() {
  if (!supportsMessagePush()) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}
