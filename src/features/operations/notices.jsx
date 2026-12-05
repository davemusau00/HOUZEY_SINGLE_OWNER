import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Icon } from '../../components.jsx';
import { noticeDeliveryTime, noticeCategory } from '../../../shared/notices.mjs';
import './notices.css';

const categoryIcons = {
  general: 'message', payments: 'receipt', inspections: 'checklist', maintenance: 'wrench', operations: 'settings', tenancy: 'document',
};

export function noticeDateLabel(value, locale, unavailable) {
  if (!value || !Number.isFinite(Date.parse(value))) return unavailable;
  return new Intl.DateTimeFormat(locale === 'sw' ? 'sw-KE' : 'en-KE', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi',
  }).format(new Date(value));
}

export function UnreadIndicator({ unread, t }) {
  return <span className={'notice-state' + (unread ? ' is-unread' : '')}>
    <span className="notice-state-mark" aria-hidden="true">{unread ? '•' : '✓'}</span>
    {t(unread ? 'Unread' : 'Read')}
  </span>;
}

export function NoticeSearch({ value, onChange, t }) {
  return <label className="notice-search">
    <Icon name="search" size={18} />
    <span className="sr-only">{t('Search notices')}</span>
    <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={t('Search notices')} />
  </label>;
}

export function NoticeFilters({ readState, setReadState, category, setCategory, categories, t }) {
  return <div className="notice-filters">
    <div className="notice-filter-group" role="group" aria-label={t('Filter notices by read state')}>
      {['all', 'unread'].map(value => <button type="button" key={value} aria-pressed={readState === value}
        className={readState === value ? 'is-active' : ''} onClick={() => setReadState(value)}>
        {t(value === 'all' ? 'All' : 'Unread')}
      </button>)}
    </div>
    {categories.length > 0 && <div className="notice-filter-group notice-category-filters" role="group" aria-label={t('Filter notices by category')}>
      {[['all', 'All categories'], ...categories.map(value => [value, value])].map(([value, label]) =>
        <button type="button" key={value} aria-pressed={category === value}
          className={category === value ? 'is-active' : ''} onClick={() => setCategory(value)}>
          {t(label === value ? value[0].toUpperCase() + value.slice(1) : label)}
        </button>)}
    </div>}
  </div>;
}

export function NoticeEmptyState({ kind, t }) {
  const content = {
    notices: ['bell', 'No notices yet.'],
    unread: ['check', 'You have no unread notices.'],
    search: ['search', 'No notices match your search.'],
    filters: ['search', 'No notices match these filters.'],
    selection: ['message', 'Choose a notice to read.'],
    unavailable: ['alert', 'This notice is unavailable.'],
  }[kind] ?? ['bell', 'No notices yet.'];
  return <div className="notice-empty" role="status">
    <span className="notice-empty-icon"><Icon name={content[0]} size={22} /></span>
    <p>{t(content[1])}</p>
  </div>;
}

export function NoticeCard({ notice, selected, locale, t, onSelect, registerCard }) {
  const category = noticeCategory(notice.category);
  const date = noticeDateLabel(noticeDeliveryTime(notice), locale, t('Delivery time unavailable'));
  const preview = String(notice.body ?? '').replace(/\s+/g, ' ').trim();
  return <button type="button" ref={element => registerCard(notice.id, element)} data-notice-id={notice.id}
    className={'notice-card' + (selected ? ' is-selected' : '')} aria-current={selected ? 'page' : undefined}
    onClick={() => onSelect(notice.id)}>
    <span className="notice-card-icon"><Icon name={categoryIcons[category]} size={19} /></span>
    <span className="notice-card-content">
      <span className="notice-card-topline"><span className="notice-category-label">{t(category[0].toUpperCase() + category.slice(1))}</span>
        <UnreadIndicator unread={!notice.read} t={t} /></span>
      <strong className="notice-card-title">{notice.title}</strong>
      <span className="notice-card-preview">{preview}</span>
      <span className="notice-card-date"><Icon name="calendar" size={14} />{date}</span>
      <span className="notice-card-open">{t('Open notice')} <Icon name="chevronRight" size={15} /></span>
    </span>
  </button>;
}

export function NoticeList({ notices, selectedId, search, onSearch, readState, setReadState, category, setCategory,
  categories, locale, t, onSelect, busy, registerCard, onMarkAllRead, unreadCount }) {
  const visible = notices.filter(notice => (readState !== 'unread' || !notice.read) &&
    (category === 'all' || noticeCategory(notice.category) === category) &&
    (!search.trim() || (notice.title + ' ' + notice.body).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const emptyKind = !notices.length ? 'notices' : readState === 'unread' && !visible.length ? 'unread'
    : search.trim() && !visible.length ? 'search' : 'filters';
  return <section className="notice-list-pane" aria-label={t('Notices')}>
    <header className="notice-list-heading">
      <div><p className="notice-eyebrow">{t('Property messages')}</p><h2>{t('Inbox')}</h2></div>
      <span className="notice-unread-total">{t('Unread')}: <strong>{unreadCount}</strong></span>
    </header>
    <NoticeSearch value={search} onChange={onSearch} t={t} />
    <NoticeFilters readState={readState} setReadState={setReadState} category={category} setCategory={setCategory}
      categories={categories} t={t} />
    {!!unreadCount && <Button className="notice-mark-all" icon="check" disabled={busy} onClick={onMarkAllRead}>
      {t('Mark all notices as read')}
    </Button>}
    <div className="notice-list-scroll" aria-label={t('Notice list')}>
      {visible.length ? visible.map(notice => <NoticeCard key={notice.id} notice={notice} selected={selectedId === notice.id}
        locale={locale} t={t} onSelect={onSelect} registerCard={registerCard} />)
        : <NoticeEmptyState kind={emptyKind} t={t} />}
    </div>
  </section>;
}

export function NoticeReader({ notice, locale, t, onBack, available }) {
  if (!available) return <NoticeEmptyState kind="unavailable" t={t} />;
  const category = noticeCategory(notice.category);
  return <article id={notice.id} className="notice-reader" tabIndex={-1} aria-labelledby={'notice-title-' + notice.id}>
    <div className="notice-reader-topline">
      <Button className="notice-reader-back" icon="left" tone="ghost" onClick={onBack}>{t('Back to notices')}</Button>
      <span className="notice-category-label"><Icon name={categoryIcons[category]} size={16} />{t(category[0].toUpperCase() + category.slice(1))}</span>
      <UnreadIndicator unread={!notice.read} t={t} />
    </div>
    <h2 id={'notice-title-' + notice.id} className="notice-reader-title" tabIndex={-1}>{notice.title}</h2>
    <div className="notice-reader-meta">
      {notice.sender && <span><strong>{t('From')}</strong> {notice.sender}</span>}
      <span><strong>{t('Delivered')}</strong> {noticeDateLabel(noticeDeliveryTime(notice), locale, t('Delivery time unavailable'))}</span>
    </div>
    <div className="notice-reader-body">{notice.body}</div>
    <p className="notice-reader-feedback" role="status">{t(notice.read ? 'Read in inbox' : 'Opening notice')}</p>
  </article>;
}

export function ResponsiveInboxLayout({ mobile, selected, list, reader, t }) {
  return <div className={'responsive-notice-inbox' + (mobile ? ' is-mobile' : '') + (selected ? ' has-selection' : '')}>
    {(!mobile || !selected) && list}
    {(!mobile || selected) && <section className="notice-reader-pane" aria-label={t('Notice reader')}>{reader}</section>}
  </div>;
}

export function NoticeInbox({ notices, selectedId, locale, t, busy, onSelect, onMarkAllRead, onRead }) {
  const [search, setSearch] = useState('');
  const [readState, setReadState] = useState('all');
  const [category, setCategory] = useState('all');
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 820px)').matches);
  const lastSelected = useRef(null);
  const cards = useRef(new Map());
  const notice = notices.find(row => row.id === selectedId);
  const categories = useMemo(() => [...new Set(notices.map(row => noticeCategory(row.category)))].sort(), [notices]);
  const newestFirst = useMemo(() => [...notices].sort((a, b) => {
    const aTime = noticeDeliveryTime(a), bTime = noticeDeliveryTime(b);
    if (aTime && bTime) return bTime.localeCompare(aTime) || b.id.localeCompare(a.id);
    if (aTime) return -1;
    if (bTime) return 1;
    return b.id.localeCompare(a.id);
  }), [notices]);
  const unreadCount = notices.filter(row => !row.read).length;

  useEffect(() => {
    const query = window.matchMedia('(max-width: 820px)');
    const update = event => setMobile(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (selectedId) {
      lastSelected.current = selectedId;
      if (notice) onRead(selectedId);
      return;
    }
    if (lastSelected.current && mobile) {
      const card = cards.current.get(lastSelected.current);
      requestAnimationFrame(() => card?.isConnected && card.focus({ preventScroll: true }));
    }
  // The route's selected ID owns this effect; server updates must not reopen a notice in a loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const select = id => { if (id) lastSelected.current = id; onSelect(id); };
  const registerCard = (id, element) => {
    if (element) cards.current.set(id, element);
    else cards.current.delete(id);
  };
  const list = <NoticeList notices={newestFirst} selectedId={selectedId} search={search} onSearch={setSearch}
    readState={readState} setReadState={setReadState} category={category} setCategory={setCategory} categories={categories}
    locale={locale} t={t} onSelect={select} busy={busy} registerCard={registerCard} onMarkAllRead={onMarkAllRead} unreadCount={unreadCount} />;
  const reader = notice ? <NoticeReader notice={notice} locale={locale} t={t} onBack={() => select(null)} available />
    : selectedId ? <NoticeReader notice={null} locale={locale} t={t} onBack={() => select(null)} available={false} />
      : <NoticeEmptyState kind="selection" t={t} />;

  return <ResponsiveInboxLayout mobile={mobile} selected={Boolean(selectedId)} list={list} reader={reader} t={t} />;
}
