import { useEffect, useRef, useState } from 'react';
import { faqs, guides, learningStatus, orientation, tours } from '../../../shared/help-content.mjs';
import { Button, Icon, Modal, TabBar, Tag } from '../../components.jsx';
import ProcedurePanel from './ProcedurePanel.jsx';

const guideIndex = new Map(guides.map(guide => [guide.id, guide]));
const normal = value => value.normalize('NFKD').toLowerCase().replace(/\p{Diacritic}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function matches(query, values) {
  const index = normal(values.flat().join(' '));
  return normal(query).split(' ').every(word => index.includes(word));
}

export function sectionElement(section) {
  return document.getElementById('pilot-' + section);
}

export function showSection(section, record) {
  const element = record ? sectionElement(record) ?? sectionElement(section) : sectionElement(section);
  if (!element) return;
  const disclosure = element.closest('details');
  if (disclosure) disclosure.open = true;
  (disclosure === element ? disclosure.querySelector('summary') : element)?.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'start' });
}

function GuideArticle({ guide, completed, goBack, jump, target, save }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <article className="pilot-guide-article stack">
    <Button className="pilot-copy" tone="ghost" icon="left" onClick={goBack}>All guides</Button>
    <div className="stack-tight">
      <h3 ref={heading} tabIndex={-1}>{guide.title}</h3>
      <p>{guide.summary}</p>
    </div>
    <dl className="pilot-guide-facts">
      <div><dt>Who does this</dt><dd>{guide.who}</dd></div>
      <div><dt>Before you start</dt><dd>{guide.prepare}</dd></div>
    </dl>
    <div className="stack-tight"><h4>Steps</h4><ol className="pilot-guide-steps">{guide.steps.map(step => <li key={step}>{step}</li>)}</ol></div>
    <dl className="pilot-guide-facts">
      <div><dt>What gets saved</dt><dd>{guide.saved}</dd></div>
      <div><dt>Where to find the evidence</dt><dd>{guide.evidence}</dd></div>
    </dl>
    <p className="pilot-info"><strong>Before you continue</strong><br />{guide.check}</p>
    {error && <p className="pilot-error" role="alert">{error}</p>}
    <div className="inline">
      {target && <Button icon="right" tone="primary" onClick={() => jump(target)}>Go to this section</Button>}
      {completed ? <Tag tone="green">Read</Tag> : <Button icon="check" disabled={saving} onClick={async () => {
        setError('');
        setSaving(true);
        try { await save(guide, 'complete', 0); }
        catch (failure) { setError(failure.message); }
        finally { setSaving(false); }
      }}>{saving ? 'Saving…' : 'Mark as read'}</Button>}
    </div>
  </article>;
}

function GuideList({ progress, query, setQuery, onGuide, onTour }) {
  const filteredGuides = guides.filter(guide => matches(query, [guide.title, guide.summary, guide.who, guide.prepare,
    guide.steps, guide.saved, guide.evidence, guide.check, guide.keywords]));
  const filteredFaqs = faqs.filter(faq => matches(query, [faq.question, faq.answer]));
  const filteredTours = query.trim() ? tours.filter(tour => matches(query, [tour.title, tour.summary, ...tour.steps.map(step => step.title + ' ' + step.text)])) : [];
  return <div className="stack">
    <label className="pilot-field"><span>Search help</span><input type="search" placeholder="Try “settlement” or “issue rent”" maxLength={100}
      value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" data-start-focus /></label>
    {!filteredGuides.length && !filteredFaqs.length && !filteredTours.length && <p className="muted" role="status">No help articles match that search.</p>}
    {filteredGuides.length > 0 && <section className="stack-tight"><h3>Guides</h3><div className="pilot-help-list">
      {filteredGuides.map(guide => <button key={guide.id} className="pilot-help-option" onClick={() => onGuide(guide.id)}>
        <Icon name="document" size={18} /><span><strong>{guide.title}</strong><small>{guide.summary}</small></span>
        {learningStatus(progress, guide)?.completed && <Tag tone="green" dot={false}>Read</Tag>}
        <Icon name="chevronRight" size={16} />
      </button>)}
    </div></section>}
    {filteredFaqs.length > 0 && <section className="stack-tight"><h3>Common questions</h3>
      {filteredFaqs.map(faq => <details className="pilot-help-faq" key={faq.question}><summary>{faq.question}</summary>
        <p>{faq.answer}</p><Button tone="ghost" icon="right" onClick={() => onGuide(faq.guide)}>Read the guide</Button>
      </details>)}
    </section>}
    {filteredTours.length > 0 && <section className="stack-tight"><h3>Tours</h3>
      {filteredTours.map(tour => <button key={tour.id} className="pilot-help-option" onClick={() => onTour(tour)}>
        <Icon name="checklist" size={18} /><span><strong>{tour.title}</strong><small>{tour.summary}</small></span><Icon name="chevronRight" size={16} />
      </button>)}
    </section>}
  </div>;
}

function TourList({ progress, recommend, onTour, onOrientation }) {
  const intro = learningStatus(progress, orientation);
  return <div className="stack">
    <div className="pilot-section-heading"><div className="stack-tight"><h3>Getting started</h3><p className="muted">Find your account, book and approval responsibilities.</p></div>
      <Button icon="right" onClick={onOrientation}>{intro?.completed ? 'Review setup' : intro ? 'Resume setup' : 'Start setup'}</Button></div>
    <div className="pilot-help-list">{tours.map(tour => {
      const saved = learningStatus(progress, tour);
      return <button key={tour.id} className="pilot-help-option" onClick={() => onTour(tour)}>
        <Icon name="checklist" size={18} /><span><strong>{tour.title}{recommend === tour.id && <small className="pilot-recommended">Recommended</small>}</strong>
          <small>{tour.summary}</small></span>
        <span className="pilot-tour-action">{saved?.completed ? 'Replay' : saved?.position > 0 ? 'Resume' : 'Start'}</span><Icon name="chevronRight" size={16} />
      </button>;
    })}</div>
  </div>;
}

export function HelpCenter({ initial, close, book, progress, recommend, save, jump, onTour, onOrientation, learningError, retry }) {
  const agency = book?.config.mode === 'agency_managed' && book.role !== 'maker';
  const [tab, setTab] = useState(initial.view ?? 'guides');
  const [id, setId] = useState(initial.id);
  const [query, setQuery] = useState('');
  const active = tab === 'procedures' && !agency ? 'guides' : tab;
  const guide = guideIndex.get(id);
  const candidate = initial.id === id && initial.section ? initial.section : guide?.target;
  const target = candidate && sectionElement(candidate) ? candidate : undefined;
  const tabs = [{ id: 'guides', label: 'Guides' }, { id: 'tours', label: 'Tours' }];
  if (agency) tabs.push({ id: 'procedures', label: 'Property procedures' });
  return <Modal title="Help Center" subtitle={active === 'procedures' ? book.config.property + ' · Property procedures' : undefined}
    icon="help" size="document" onClose={close}>
    <div className="stack pilot-help">
      <TabBar label="Help Center sections" items={tabs} active={active} onChange={next => { setTab(next); setId(null); }} />
      {learningError && active !== 'procedures' && <div className="pilot-info inline" role="status">Learning progress is unavailable. <Button onClick={retry} icon="retry">Retry</Button></div>}
      {active === 'guides' && (guide ? <GuideArticle key={guide.id} guide={guide} completed={learningStatus(progress, guide)?.completed}
        goBack={() => setId(null)} jump={jump} target={target} save={save} /> : <GuideList progress={progress} query={query} setQuery={setQuery} onGuide={setId} onTour={onTour} />)}
      {active === 'tours' && <TourList progress={progress} recommend={recommend} onTour={onTour} onOrientation={onOrientation} />}
      {active === 'procedures' && <ProcedurePanel key={book.id} book={book} initialRecord={initial.record} />}
    </div>
  </Modal>;
}

export function GettingStarted({ start, postpone, status }) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  return <section className="pilot-onboarding" aria-labelledby="pilot-getting-started">
    <div><h2 id="pilot-getting-started">Get started with HOUZEY</h2><p>Learn how to open a book, work with a reviewer and find help.</p>
      {error && <p className="pilot-error" role="alert">{error}</p>}</div>
    <div className="inline">
      <Button tone="primary" icon="right" onClick={start}>{status?.position > 0 ? 'Resume setup' : 'Start setup'}</Button>
      <Button tone="ghost" disabled={waiting} onClick={async () => {
        setError(''); setWaiting(true);
        try { await postpone(); }
        catch (failure) { setError(failure.message); }
        finally { setWaiting(false); }
      }}>Remind me tomorrow</Button>
    </div>
  </section>;
}

function useWalkthrough(item, saved, save, finish) {
  const [position, setPosition] = useState(saved?.completed ? 0 : saved?.position ?? 0);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const last = position === item.steps.length - 1;
  const advance = async (postpone = false) => {
    setWaiting(true); setError('');
    try {
      await save(item, postpone ? 'postpone' : last ? 'complete' : 'advance', postpone || last ? position : position + 1);
      if (postpone || last) finish();
      else setPosition(position + 1);
    } catch (failure) { setError(failure.message); }
    finally { setWaiting(false); }
  };
  return { position, step: item.steps[position], last, waiting, error, advance, previous: () => setPosition(current => Math.max(0, current - 1)) };
}

export function OrientationDialog({ progress, save, close }) {
  const walkthrough = useWalkthrough(orientation, learningStatus(progress, orientation), save, close);
  const { step, position, waiting, last, advance, previous, error } = walkthrough;
  return <Modal title="Getting started" subtitle={`Step ${position + 1} of ${orientation.steps.length}`} icon="help" onClose={close}
    footer={<><Button tone="ghost" disabled={waiting} onClick={() => advance(true)}>Remind me tomorrow</Button>
      <Button disabled={waiting || position === 0} onClick={previous}>Back</Button>
      <Button tone="primary" disabled={waiting} onClick={() => advance()} data-start-focus>{last ? 'Finish setup' : 'Next'}</Button></>}>
    <div className="stack-tight" aria-live="polite"><h3>{step.title}</h3><p>{step.text}</p></div>
    {error && <p role="alert" className="pilot-error">{error}</p>}
  </Modal>;
}

export function TourCard({ tour, progress, save, book, close, openGuide }) {
  const { position, step, waiting, last, advance, previous, error } = useWalkthrough(tour, learningStatus(progress, tour), save, close);
  const heading = useRef(null);
  const [canShow, setCanShow] = useState(false);
  const reviewer = tour.id === 'reviewer-tour';
  const eligible = !!book && book.config.mode === tour.mode && book.role === (reviewer ? 'reviewer' : 'owner');
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const target = eligible ? sectionElement(step.target) : null;
    setCanShow(!!target);
    if (!target) return;
    target.classList.add('pilot-tour-highlight');
    return () => target.classList.remove('pilot-tour-highlight');
  }, [eligible, step.target, book?.id, book?.stage]);
  useEffect(() => {
    const escape = event => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [close]);

  return <aside className="pilot-tour-card stack-tight" aria-label={`${tour.title} tour`}>
    <div className="pilot-section-heading"><p className="pilot-tour-progress">{tour.title} · Step {position + 1} of {tour.steps.length}</p>
      <Button tone="ghost" icon="close" onClick={close}>Exit tour</Button></div>
    <div className="stack-tight" aria-live="polite"><h2 tabIndex={-1} ref={heading}>{step.title}</h2><p>{step.text}</p></div>
    {error && <p role="alert" className="pilot-error">{error}</p>}
    <div className="inline">
      {canShow && <Button icon="right" onClick={() => showSection(step.target)}>Show section</Button>}
      <Button tone="ghost" icon="help" onClick={() => openGuide(step.guide, canShow ? step.target : undefined)}>Read guide</Button>
    </div>
    <div className="inline"><Button disabled={waiting || position === 0} onClick={previous}>Back</Button>
      <Button tone="primary" disabled={waiting} onClick={() => advance()}>{last ? 'Finish tour' : 'Next'}</Button></div>
  </aside>;
}
