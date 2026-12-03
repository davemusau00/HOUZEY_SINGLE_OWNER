export const apiBase = '/api/v1';
const bases = [apiBase, '/api/pilot'];

export function apiRoute(path) {
  const base = bases.find(prefix => path === prefix || path.startsWith(prefix + '/'));
  return base ? path.slice(base.length) : null;
}
