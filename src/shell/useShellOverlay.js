import { useCallback, useEffect, useRef, useState } from 'react';
import { isOverlayEntry, marker, planNavigation } from './overlay-history.mjs';

// Workspace owns one primary surface. No passwords or route payloads enter history.
export function useShellOverlay() {
  const [dialog, update] = useState(null);
  const active = useRef(null);
  const dirty = useRef(false);
  const locked = useRef(false);
  const closing = useRef(false);
  const owner = useRef(null);
  const origin = useRef('');
  const setActive = useCallback(next => { active.current = next; update(next); }, []);
  const allowClose = useCallback(() => !locked.current && (!dirty.current || window.confirm('Discard unsaved changes?')), []);
  const reset = useCallback(() => { dirty.current = false; locked.current = false; setActive(null); }, [setActive]);
  const ownedEntry = () => isOverlayEntry(history.state, owner.current);
  const setDialog = useCallback(next => {
    if (closing.current || !allowClose()) return false;
    if (!next && !active.current) return true;
    dirty.current = false;
    if (next) {
      if (!active.current) {
        owner.current = crypto.randomUUID();
        origin.current = location.pathname + location.search + location.hash;
        history.pushState({ ...history.state, [marker]: owner.current }, '', location.href);
      }
      setActive(next);
    } else {
      reset();
      if (ownedEntry()) { closing.current = true; history.back(); }
    }
    return true;
  }, [allowClose, reset, setActive]);
  const navigate = useCallback(url => {
    if (closing.current || !allowClose()) return false;
    const action = planNavigation({ url, currentURL: location.pathname + location.search, overlayEntry: ownedEntry() });
    reset();
    if (action === 'replace') history.replaceState(null, '', url);
    if (action === 'push') history.pushState(null, '', url);
    if (action === 'back') { closing.current = true; history.back(); }
    return true;
  }, [allowClose, reset]);
  const handlePop = useCallback(() => {
    const samePage = origin.current === location.pathname + location.search + location.hash;
    if (closing.current) { closing.current = false; return samePage; }
    if (active.current && samePage && !ownedEntry()) {
      if (!allowClose()) {
        history.pushState({ ...history.state, [marker]: owner.current }, '', location.href);
      } else reset();
      return true;
    }
    // A forward navigation into an old marker must not reopen sensitive forms.
    if (history.state?.[marker]) {
      const { [marker]: discarded, ...state } = history.state;
      history.replaceState(state, '', location.href);
    }
    reset();
    return false;
  }, [allowClose, reset]);
  useEffect(() => {
    // A reload or new authenticated workspace invalidates old overlay markers.
    if (history.state?.[marker]) {
      const { [marker]: discarded, ...state } = history.state;
      history.replaceState(state, '', location.href);
    }
  }, []);
  const closeAccountMenu = useCallback(() => {
    if (active.current?.kind === 'account' && active.current.section === 'menu') setDialog(null);
  }, [setDialog]);
  const setDirty = useCallback(value => { dirty.current = value; }, []);
  const setLocked = useCallback(value => { locked.current = value; }, []);
  return { dialog, setDialog, reset, navigate, handlePop, setDirty, setLocked, closeAccountMenu };
}
