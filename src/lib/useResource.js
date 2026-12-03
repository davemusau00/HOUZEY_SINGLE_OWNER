import { useEffect, useState } from 'react';
import { request } from './api.mjs';

export function useResource(path, revision = 0, { retain = false } = {}) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    request(path, { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setState({ path, revision, value });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ path, revision, error });
    });
    return () => controller.abort();
  }, [path, revision]);
  const current = !!path && state.path === path && state.revision === revision;
  return { value: current || retain && state.path === path ? state.value : null, error: current ? state.error : null, loading: !!path && !current };
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return online;
}
