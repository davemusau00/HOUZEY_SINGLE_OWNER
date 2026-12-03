// History markers contain no account, property, or form data.
export const marker = 'houzeyShellOverlay';
export function planNavigation({ url, currentURL, overlayEntry }) {
  if (url === currentURL) return overlayEntry ? 'back' : 'none';
  return overlayEntry ? 'replace' : 'push';
}
export function isOverlayEntry(state, owner) {
  return Boolean(owner && state?.[marker] === owner);
}
