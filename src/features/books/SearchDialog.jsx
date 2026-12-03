import { useEffect, useState } from 'react';
import { Icon, Modal, Tag } from '../../components.jsx';
import { periodLabel } from '../../lib/format.mjs';
import { request } from '../../lib/api.mjs';
import { EvidenceLink } from './BookForms.jsx';

const labels = { book: 'Property book', bill: 'Bill', receipt: 'Receipt', evidence: 'Source CSV', unit: 'Unit', tenancy: 'Tenancy', repair: 'Repair', thread: 'Conversation', enquiry: 'Payment evidence' };

export default function SearchDialog({ close, open }) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  const query = search.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      request('/search?' + new URLSearchParams({ q: query }), { signal: controller.signal }).then(reply => {
        setFound({ ...reply, query });
      }).catch(failure => { if (failure.name !== 'AbortError') setFound({ query, error: failure.message }); });
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  const reply = query.length >= 2 && found?.query === query ? found : null;
  return <Modal title="Search workspace" subtitle="Find books, issued documents, units, tenancies, repairs, and conversations you can access." icon="search" size="wide" onClose={close}>
    <div className="stack">
      <label className="pilot-field"><span>Search by name, ID or reference</span>
        <input type="search" maxLength={80} autoComplete="off" value={search} onChange={event => { setSearch(event.target.value); setError(''); }} data-start-focus />
      </label>
      {query.length === 1 && <p className="muted">Enter at least two characters.</p>}
      {query.length >= 2 && !reply && <p className="muted" role="status">Searching your workspace…</p>}
      {(reply?.error || error) && <p className="pilot-error" role="alert">{error || reply.error}</p>}
      {reply?.results && <>
        <p className="muted" role="status">{reply.results.length ? reply.results.length + (reply.more ? '+ results. Refine your search to narrow the list.' : ' results') : 'No matching records in your workspace.'}</p>
        <div className="pilot-help-list">
          {reply.results.map(row => <div className="pilot-search-result" key={(row.bookId ?? row.propertyId) + ':' + row.kind + ':' + row.id}>
            <button className="pilot-help-option" disabled={opening} onClick={async () => {
              setOpening(true);
              setError('');
              const didOpen = await open(row);
              if (!didOpen) { setError('This record could not be opened. Refresh and try again.'); setOpening(false); }
            }}>
              <Icon name={row.kind === 'book' ? 'buildings' : row.kind === 'receipt' ? 'receipt' : 'document'} size={18} />
              <span><strong>{row.title}</strong><small>{[row.kind === 'book' ? null : row.property, row.period && periodLabel(row.period), row.detail].filter(Boolean).join(' · ')}</small></span>
              <Tag dot={false}>{labels[row.kind]}</Tag><Icon name="chevronRight" size={16} />
            </button>
            {row.kind === 'evidence' && <EvidenceLink book={{ id: row.bookId }} file={row}>Download CSV</EvidenceLink>}
          </div>)}
        </div>
      </>}
    </div>
  </Modal>;
}
