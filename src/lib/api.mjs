import { apiBase } from '../../shared/api.mjs';

export async function request(path, options) {
  const response = await fetch(apiBase + path, options);
  const reply = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/session' && !path.startsWith('/auth/login') && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('houzey-auth-required'));
    }
    const error = new Error(reply?.error ?? 'HOUZEY could not complete the request.');
    error.status = response.status;
    error.details = reply?.details;
    throw error;
  }
  if (!reply || typeof reply !== 'object') throw new Error('The working server returned an incomplete response.');
  return reply;
}

export const sendJSON = (path, input, { method = 'POST', key } = {}) => request(path, {
  method, headers: { 'Content-Type': 'application/json', ...(key && { 'Idempotency-Key': key }) }, body: JSON.stringify(input),
});
