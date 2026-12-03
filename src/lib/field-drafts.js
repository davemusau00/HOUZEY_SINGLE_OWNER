import { useEffect, useState } from 'react';
import { useOnline } from './useResource.js';

const prefix = 'houzey.field.v1.';
const fieldActions = new Set(['repair-create', 'repair-update', 'field-note', 'checklist-save', 'spend-request', 'meter-submit']);
const keyFor = (subject, property) => prefix + subject + '.' + property;

function activeRows(key) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(rows) ? rows.filter(row => row?.expires > Date.now() && fieldActions.has(row.action)) : [];
  } catch { return []; }
}

function saveRows(key, rows) {
  if (rows.length) localStorage.setItem(key, JSON.stringify(rows));
  else localStorage.removeItem(key);
}

export function pruneFieldDrafts(subject, properties = []) {
  try {
    const allowed = new Set(properties.map(property => keyFor(subject, property)));
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys.filter(key => key?.startsWith(prefix))) {
      if (!allowed.has(key)) localStorage.removeItem(key);
      else saveRows(key, activeRows(key));
    }
  } catch { /* The browser may disable all local storage. */ }
}

export function useFieldDrafts({ subject, id: property, version }) {
  const key = keyFor(subject, property);
  const online = useOnline();
  const [notice, setNotice] = useState('');
  const [rows, setRows] = useState(() => activeRows(key));
  useEffect(() => {
    const update = () => {
      const current = activeRows(key);
      try { saveRows(key, current); } catch {}
      setRows(current);
    };
    update();
    const timer = setInterval(update, 60_000);
    const sync = event => { if (event.key === key || event.key === null) setRows(activeRows(key)); };
    window.addEventListener('storage', sync);
    return () => { clearInterval(timer); window.removeEventListener('storage', sync); };
  }, [key]);

  function change(transform) {
    const next = transform(activeRows(key));
    saveRows(key, next);
    setRows(next);
  }

  return {
    rows, online, notice,
    save(action, input) {
      if (!fieldActions.has(action)) throw new Error('This action requires an online connection.');
      change(current => [...current, { id: crypto.randomUUID(), action, input, version,
        expires: Date.now() + 86_400_000 }]);
      setNotice('Draft saved on this device.');
    },
    remove(id) {
      change(current => current.filter(row => row.id !== id));
      setNotice('');
    },
    recheck(id) {
      change(current => current.map(row => row.id === id ? { ...row, version, conflict: false } : row));
      setNotice('Draft ready to retry against the current property revision.');
    },
    async send(row, submit) {
      try {
        const baseVersion = row.version ?? version;
        if (row.version == null) change(current => current.map(item => item.id === row.id ? { ...item, version: baseVersion } : item));
        const result = await submit(row.action, row.input, { version: baseVersion, key: row.id, onError: failure => {
          if (failure.status === 409) change(current => current.map(item => item.id === row.id ? { ...item, conflict: true } : item));
        } });
        if (result) {
          change(current => current.filter(item => item.id !== row.id));
          setNotice('');
        }
      } catch { setNotice('This browser could not update its saved draft.'); }
    },
  };
}
