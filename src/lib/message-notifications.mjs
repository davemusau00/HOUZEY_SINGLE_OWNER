import { staffRoles } from '../../shared/operations.mjs';

const alertIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function messageNotificationId(value) {
  return typeof value === 'string' && alertIdPattern.test(value) ? value : null;
}

// Resolve the opaque ID from the signed-in workspace. The notification never supplies a route.
export function messageNotificationRoute(id, workspace) {
  const alert = workspace.alerts.find(item => item.id === id);
  const property = alert && workspace.properties.find(item => item.id === alert.propertyId);
  if (!property || !messageNotificationId(alert.target)) return null;
  if (alert.view === 'portal' && property.role === 'tenant') {
    return { view: 'portal', scope: property.id, target: alert.target };
  }
  if (alert.view !== 'inbox') return null;
  if (property.role === 'caretaker') {
    return { view: 'portal', scope: property.id, tab: 'Messages', target: alert.target };
  }
  return staffRoles.includes(property.role) ? { view: 'messages', scope: property.id, target: alert.target } : null;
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
