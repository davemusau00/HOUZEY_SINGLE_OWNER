import { useEffect, useState } from 'react';
import { Button, Icon, TabBar, Tag } from '../../components.jsx';
import { dayLabel } from '../../lib/format.mjs';
import { request, sendJSON } from '../../lib/api.mjs';

const states = { draft: 'Draft', in_review: 'In review', published: 'Published' };

function ProcedureEditor({ item, operator, busy, apply, back }) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(item?.title ?? '');
  const [body, setBody] = useState(item?.body ?? '');
  const [note, setNote] = useState('');
  const editing = operator && (!item || item.status === 'draft');
  const changed = item && (item.title !== title.trim() || item.body !== body.trim());
  const send = (action, data) => apply(item?.id, { action, revision: item?.revision, ...data });
  return <article className="pilot-guide-article stack">
    <Button className="pilot-copy" tone="ghost" icon="left" onClick={back} disabled={busy}>All procedures</Button>
    <div className="pilot-section-heading"><h3>{item?.title ?? 'New procedure draft'}</h3>
      <Tag tone={item?.status === 'published' ? 'green' : item?.status === 'in_review' ? 'amber' : 'neutral'}>{states[item?.status ?? 'draft']}</Tag></div>
    {item?.reviewNote && <p className="pilot-info"><strong>Reviewer’s note</strong><br />{item.reviewNote}</p>}
    {editing ? <form className="stack-tight" onSubmit={event => {
      event.preventDefault();
      if (item) void send('save', { title, body });
      else void apply(null, { id, title, body });
    }}>
      <label className="pilot-field"><span>Title</span><input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} data-start-focus /></label>
      <label className="pilot-field"><span>Procedure</span><textarea required rows={7} maxLength={6000} value={body} onChange={event => setBody(event.target.value)} /></label>
      <div className="inline">
        <Button type="submit" icon="document" disabled={busy || item && !changed}>{item ? 'Save draft' : 'Create draft'}</Button>
        {item && <Button tone="primary" icon="right" disabled={busy || changed} onClick={() => send('submit')}>Send for review</Button>}
      </div>
      {changed && <small className="muted">Save the updated draft before sending it for review.</small>}
    </form> : <p className="pilot-procedure-text">{item.body}</p>}
    {!operator && item?.status === 'in_review' && <>
      <Button className="pilot-copy" tone="primary" icon="approved" disabled={busy} onClick={() => send('publish')}>Publish procedure</Button>
      <form className="stack-tight" onSubmit={event => { event.preventDefault(); void send('return', { note }); }}>
        <label className="pilot-field"><span>Return with a review note</span><input required maxLength={300} value={note} onChange={event => setNote(event.target.value)} /></label>
        <Button className="pilot-copy" icon="left" type="submit" disabled={busy}>Return to draft</Button>
      </form>
    </>}
    {operator && item?.status === 'published' && <Button className="pilot-copy" icon="document" disabled={busy} onClick={() => send('revise')}>Start a revision</Button>}
    {item?.publication && item.status !== 'published' && <p className="muted">The version published on {dayLabel(item.publication.at)} is still available under Published.</p>}
  </article>;
}

export default function ProcedurePanel({ book, initialRecord }) {
  const [entries, setEntries] = useState([]);
  const [tab, setTab] = useState(initialRecord ? 'manage' : 'published');
  const [selected, setSelected] = useState(initialRecord ?? null);
  const [query, setQuery] = useState('');
  const [failure, setFailure] = useState(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const path = '/books/' + encodeURIComponent(book.id) + '/procedures';
  const operator = book.role === 'owner';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailure(null);
    request(path, { signal: controller.signal }).then(rows => {
      setEntries(rows);
      setSelected(current => current === 'new' || rows.some(row => row.id === current) ? current : null);
    }).catch(error => {
      if (error.name !== 'AbortError') { setEntries([]); setSelected(null); setFailure(error); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, reload]);

  const apply = async (id, input) => {
    setSaving(true);
    setFailure(null);
    setNotice('');
    try {
      const next = await sendJSON(id ? path + '/' + id : path, input);
      setEntries(rows => [next, ...rows.filter(row => row.id !== next.id)]);
      setSelected(next.id);
      setNotice({ submit: 'Draft sent for independent review.', publish: 'Procedure published.', return: 'Procedure returned to draft.',
        revise: 'Revision opened. The published version is available to readers.' }[input.action] ?? 'Draft saved.');
    } catch (error) { setFailure(error); }
    finally { setSaving(false); }
  };

  const row = entries.find(entry => entry.id === selected);
  const options = tab === 'published' ? entries.filter(entry => entry.publication) : entries;
  const visible = options.filter(entry => {
    const content = tab === 'published' ? entry.publication : entry;
    return (content.title + ' ' + content.body).toLowerCase().includes(query.trim().toLowerCase());
  });
  return <div className="stack">
    <div className="pilot-section-heading">
      <TabBar label="Procedure library" items={[{ id: 'published', label: 'Published' }, { id: 'manage', label: 'Manage & review' }]}
        active={tab} onChange={next => { if (!saving) { setTab(next); setSelected(null); setNotice(''); } }} />
      {operator && !loading && tab === 'manage' && !selected && <Button icon="plus" onClick={() => { setSelected('new'); setNotice(''); }}>New draft</Button>}
    </div>
    {loading && <p role="status" className="muted">Loading procedures…</p>}
    {failure && <div className="pilot-alert" role="alert"><Icon name="alert" /><div>{failure.message}
      <br /><Button icon="retry" disabled={loading || saving} onClick={() => { setReload(value => value + 1); setNotice(''); }}>Reload procedures</Button>
    </div></div>}
    {notice && <p className="pilot-info" role="status">{notice}</p>}
    {!loading && (selected === 'new' && operator || row && tab === 'manage') && <ProcedureEditor key={row ? row.id + ':' + row.revision : 'new'} item={row}
      operator={operator} busy={saving} apply={apply} back={() => { setSelected(null); setNotice(''); }} />}
    {!loading && row?.publication && tab === 'published' && <article className="pilot-guide-article stack">
      <Button className="pilot-copy" tone="ghost" icon="left" onClick={() => setSelected(null)}>All procedures</Button>
      <h3>{row.publication.title}</h3><small className="muted">Published {dayLabel(row.publication.at)}</small>
      <p className="pilot-procedure-text">{row.publication.body}</p>
    </article>}
    {!loading && !selected && <>
      {options.length > 0 && <label className="pilot-field"><span>Find procedures</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>}
      <div className="pilot-help-list">
        {visible.map(entry => <button className="pilot-help-option" key={entry.id} onClick={() => { setSelected(entry.id); setNotice(''); }}>
          <Icon name="document" size={18} /><span><strong>{tab === 'published' ? entry.publication.title : entry.title}</strong>
            <small>{tab === 'published' ? 'Published ' + dayLabel(entry.publication.at) : states[entry.status]}</small></span><Icon name="chevronRight" size={16} />
        </button>)}
        {!visible.length && !failure && <p className="muted">{query ? 'No procedures match that search.' : tab === 'published' ? 'No procedures have been published for this book.' : 'No procedure drafts exist for this book.'}</p>}
      </div>
    </>}
  </div>;
}
