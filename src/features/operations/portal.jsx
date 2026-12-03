import { useRef, useState } from 'react';
import { ArrearsDesk } from './arrears.jsx';
import { Button, Icon, Tag } from '../../components.jsx';
import { covers, roles, todayInKenya, unitName } from '../../../shared/operations.mjs';
import { dayLabel, kes, periodLabel } from '../../lib/format.mjs';
import { useFieldDrafts } from '../../lib/field-drafts.js';
import { Enquiries, Inbox } from './communications.jsx';
import { SpendingRequests } from './expenses.jsx';
import { DraftTray } from './drafts.jsx';
import { MoneyMetrics, Panel, Reveal, Table } from './forms.jsx';
import { Repairs } from './maintenance.jsx';
import { ReceiptActions, tenantStatement } from '../documents.jsx';
import { downloadCSV } from '../../lib/download.mjs';
import './tenant-navigation.css';

const swahili = {
  'Tenant': 'Mpangaji', 'Owner': 'Mmiliki', 'Delegated owner': 'Mwakilishi wa mmiliki', 'Caretaker': 'Msimamizi wa jengo',
  'Tenant portal': 'Tovuti ya mpangaji', 'Rent': 'Kodi', 'Report a payment': 'Ripoti malipo',
  'Balance': 'Salio', 'History': 'Historia', 'Help': 'Msaada', 'Overview': 'Muhtasari', 'Statements': 'Taarifa', 'Activity': 'Shughuli',
  'Today': 'Leo', 'Units': 'Vyumba', 'Repairs': 'Matengenezo', 'Messages': 'Ujumbe', 'Expenses': 'Gharama', 'Checklists': 'Orodha za ukaguzi',
  'Meter readings': 'Usomaji wa mita',
  'Tenant statement': 'Taarifa ya mpangaji', 'Download CSV': 'Pakua CSV', 'Reference': 'Kumbukumbu',
  'Verified activity': 'Miamala iliyothibitishwa', 'Approved close': 'Taarifa iliyoidhinishwa', 'Charge or reversal': 'Tozo au marejesho', 'Payment': 'Malipo',
  'Rent and payments': 'Kodi na malipo', 'Verified amount due': 'Deni lililothibitishwa', 'Deposit held': 'Amana iliyohifadhiwa',
  'Credit held': 'Salio la ziada', 'Issued bills': 'Bili zilizotolewa', 'Payment instructions': 'Maelekezo ya malipo',
  'Copy instructions': 'Nakili maelekezo', 'Instructions copied.': 'Maelekezo yamenakiliwa.',
  'Collection reference': 'Kumbukumbu ya malipo', 'Your property team has not added payment instructions.': 'Timu ya jengo bado haijaweka maelekezo ya malipo.',
  'PayBill number': 'Nambari ya PayBill', 'Account field': 'Sehemu ya akaunti', 'Reported payment destination': 'Malipo yalitumwa wapi',
  'Unknown or not listed': 'Haijulikani au haijaorodheshwa', 'Different or external recipient': 'Mpokeaji mwingine',
  'Reported destination': 'Mpokeaji aliyeripotiwa', 'Verified destination': 'Mpokeaji aliyethibitishwa',
  'Contact your property team to confirm where to pay.': 'Wasiliana na timu ya jengo uthibitishe mahali pa kulipa.',
  'No bills have been issued.': 'Bado hakuna bili zilizotolewa.', 'No approved receipts yet.': 'Bado hakuna risiti zilizoidhinishwa.',
  'No notices yet.': 'Bado hakuna taarifa.', 'No statements have been approved.': 'Bado hakuna taarifa zilizoidhinishwa.',
  'Tenant notices': 'Taarifa kwa wapangaji', 'Month': 'Mwezi', 'Bill': 'Bili', 'Due date': 'Tarehe ya mwisho',
  'Amount': 'Kiasi', 'Pending': 'Inasubiri', 'Print bill': 'Chapisha bili', 'Print receipt': 'Chapisha risiti',
  'Print 80 mm': 'Chapisha mm 80', 'Print statement': 'Chapisha taarifa', 'Receipt': 'Risiti', 'Date': 'Tarehe', 'Channel': 'Njia ya malipo',
  'Reversed': 'Malipo yamerejeshwa', 'Bank': 'Benki', 'Payment enquiries': 'Maswali kuhusu malipo', 'Report a missing payment': 'Ripoti malipo yasiyoonekana',
  'Send for review': 'Tuma ili yakaguliwe', 'Transaction reference': 'Kumbukumbu ya muamala', 'Value date': 'Tarehe ya muamala',
  'Amount (KSh)': 'Kiasi (KSh)', 'Evidence note': 'Maelezo ya ushahidi', 'Awaiting review': 'Inasubiri ukaguzi',
  'Verified': 'Imethibitishwa', 'Unconfirmed': 'Haijathibitishwa', 'Verified receipt': 'Risiti iliyothibitishwa',
  'No payment enquiries in this view.': 'Hakuna maswali ya malipo hapa.',
  'Your repair requests': 'Maombi yako ya matengenezo', 'Assigned jobs': 'Kazi ulizopewa', 'Request a repair': 'Omba matengenezo',
  'Repair title': 'Kichwa cha ombi', 'Priority': 'Kipaumbele', 'Normal': 'Kawaida', 'Urgent': 'Dharura',
  'Describe the problem': 'Eleza tatizo', 'Submit repair request': 'Tuma ombi la matengenezo',
  'Open a job to see its work and handover history.': 'Fungua kazi uone hatua na historia yake.',
  'Show repairs': 'Onyesha matengenezo', 'Open': 'Wazi', 'Closed': 'Imefungwa', 'All': 'Zote', 'No repairs in this view.': 'Hakuna maombi ya matengenezo hapa.',
  'Reported': 'Imeripotiwa', 'Assigned': 'Imepangiwa mhusika', 'In progress': 'Inaendelea', 'Work done': 'Kazi imekamilika',
  'Start work': 'Anza kazi', 'Mark work done': 'Weka kuwa imekamilika', 'Next step': 'Hatua inayofuata', 'Work update': 'Maelezo ya kazi',
  'Update visible to the tenant': 'Ujumbe unaoonekana kwa mpangaji', 'Save repair update': 'Hifadhi taarifa ya kazi',
  'Field notes': 'Maelezo ya ukaguzi', 'Add a field note': 'Ongeza maelezo', 'Note type': 'Aina ya taarifa', 'Unit': 'Chumba',
  'Reading': 'Usomaji wa mita', 'Inspection': 'Ukaguzi', 'Handover': 'Makabidhiano', 'Observation': 'Maelezo',
  'Submit field note': 'Tuma maelezo', 'No field notes yet.': 'Bado hakuna maelezo.',
  'Saved on this device': 'Imehifadhiwa kwenye kifaa hiki', 'Drafts expire after 24 hours.': 'Rasimu huisha baada ya saa 24.',
  'Draft saved on this device.': 'Rasimu imehifadhiwa kwenye kifaa hiki.', 'Submit draft': 'Tuma rasimu', 'Discard': 'Futa',
  'Units in your work list': 'Vyumba ulivyopewa', 'No units assigned.': 'Bado hujapewa vyumba.', 'Type': 'Aina',
  'Approved property position': 'Hali ya jengo iliyothibitishwa', 'Rent collected': 'Kodi iliyokusanywa',
  'Outstanding bills': 'Bili ambazo hazijalipwa', 'Protected funds': 'Fedha zilizotengwa', 'Owner payable': 'Fedha za mmiliki',
  'Issued rent and utilities': 'Kodi na huduma zilizotozwa', 'Repairs paid': 'Matengenezo yaliyolipwa', 'Management fee': 'Ada ya usimamizi',
  'Approved statement': 'Taarifa iliyoidhinishwa', 'External remittance confirmed': 'Malipo kwa mmiliki yamehakikishwa',
  'Property activity': 'Shughuli za jengo', 'Team inbox': 'Ujumbe wa timu', 'New message': 'Ujumbe mpya',
  'Start a conversation with a colleague or the property team.': 'Anzisha mazungumzo na mwenzako au timu ya jengo.',
  'Invite a team member to start a conversation.': 'Alika mwenzako ili kuanza mazungumzo.',
  'Conversations': 'Mazungumzo', 'Unread': 'Haijasomwa', 'No conversations yet.': 'Bado hakuna mazungumzo.',
  'Choose a conversation to read and reply.': 'Chagua mazungumzo ili kusoma na kujibu.',
  'Reply': 'Jibu', 'Your reply': 'Jibu lako', 'To': 'Kwa', 'Subject': 'Kichwa', 'Message': 'Ujumbe',
  'Property team': 'Timu ya jengo', 'Send message': 'Tuma ujumbe',
  'You’re offline. Save a draft on this device and submit it after reconnecting.': 'Huna mtandao. Hifadhi rasimu kwenye kifaa hiki na uitume ukipata mtandao.',
};

function Tabs({ tabs, active, change, t }) {
  return <nav className="tabs ops-portal-tabs" aria-label={t('Overview')}>{tabs.map(tab =>
    <button type="button" key={tab} className={tab === active ? 'active' : ''} aria-current={tab === active ? 'page' : undefined} onClick={() => change(tab)}>{t(tab)}</button>
  )}</nav>;
}

const tenantSections = [
  ['Balance', 'Rent', 'wallet'],
  ['History', 'History', 'receipt'],
  ['Statements', 'Statements', 'document'],
  ['Help', 'Help', 'help'],
];

function TenantTabs({ active, change, t, mobile }) {
  const buttons = withIcons => tenantSections.map(([id, label, icon]) =>
    <button type="button" key={id} className={id === active ? 'active' : undefined}
      aria-current={id === active ? 'page' : undefined} onClick={() => change(id)}>
      {withIcons && <Icon name={icon} />}
      <span>{t(label)}</span>
    </button>);
  return <>
    <nav className={'tabs ops-portal-tabs' + (mobile ? ' ops-tenant-tabs--with-bottom-nav' : '')} aria-label={t('Tenant portal')}>
      {buttons(false)}
    </nav>
    {mobile && <nav className="pilot-bottom-nav ops-tenant-bottom-nav" aria-label={t('Tenant portal')}>
      {buttons(true)}
    </nav>}
  </>;
}

function Tenant({ model, tab, send, busy, target, t, locale, print, change }) {
  const [copied, setCopied] = useState(false);
  const lease = model.tenancies[0];
  const term = lease?.terms.find(term => covers(term, todayInKenya())) ?? lease?.terms.at(-1);
  const { bills, receipts, position } = model.finance;
  const instructions = (locale === 'sw' ? model.settings.instructionsSw : model.settings.instructions) || model.settings.instructions;
  const destination = model.collection.destination;
  const structured = model.collection.configured;
  const copyInstructions = destination
    ? t('PayBill number') + ' ' + destination.paybill + '\n' + t('Account field') + ' ' + destination.fields
    : instructions && term && instructions + '\n' + t('Collection reference') + ' ' + term.reference;
  const billDoc = bill => print({
    id: bill.id, title: t('Bill'), date: dayLabel(bill.issued), property: model.property,
    rows: [[t('Tenant'), lease?.name ?? '—'], [t('Due date'), dayLabel(bill.due)], [t('Month'), periodLabel(bill.period)],
      [t('Rent'), bill.rent], [t('Utilities'), bill.water], ...(bill.billingDetail ? [[t('Calculation'), bill.billingDetail]] : []),
      [t('Amount'), bill.amount], [t('Balance'), bill.balance ?? t('Pending')]],
  });
  if (tab === 'Help') return <div className="stack">
    <Repairs model={model} target={target} send={send} busy={busy} t={t} />
    <Enquiries model={model} target={target} send={send} busy={busy} t={t} print={print} />
    <ArrearsDesk model={model} target={target} send={send} busy={busy} t={t} />
  </div>;
  if (tab === 'Statements') {
    const statement = tenantStatement(lease?.name, model.property, model.finance, t);
    return <Panel title={statement.title} subtitle={statement.status + (statement.date ? ' · ' + statement.date : '')}>
      <MoneyMetrics values={statement.rows.filter(([, value]) => typeof value === 'number' || value === null)} />
      <div className="inline">
        <Button icon="download" disabled={!statement.entries.length} onClick={() => downloadCSV('houzey-tenant-statement.csv',
          ['Date', 'Type', 'Reference', 'Charge or reversal (KES minor)', 'Payment (KES minor)'],
          statement.entries.map(row => [row.date, row.description, row.id, row.debit ?? '', row.credit ?? '']))}>{t('Download CSV')}</Button>
        <Button icon="print" onClick={() => print(statement)} disabled={!statement.entries.length}>{t('Print statement')}</Button>
      </div>
      <Table title={statement.title} labels={statement.table.labels} linkRows
        rows={statement.table.rows.map(([id, date, type, reference, debit, credit]) =>
          ['finance-' + id, date, type, reference, typeof debit === 'number' ? kes(debit) : debit, typeof credit === 'number' ? kes(credit) : credit])} />
    </Panel>;
  }
  if (tab === 'History') return <div className="stack">
    <Panel title={t('History')}>
      <Table title={t('History')} linkRows labels={[t('Receipt'), t('Date'), t('Channel'), t('Amount'), t('Activity')]} empty={t('No approved receipts yet.')}
        rows={receipts.map(row => ['finance-' + row.id, row.id + (row.reversed ? ' · ' + t('Reversed') : row.reversedAmount ? ' · ' + t('Partially reversed') : ''), dayLabel(row.date),
          row.destination?.label ?? (row.rail === 'bank' ? t('Bank') : 'M-PESA PayBill'), kes(row.amount),
          <ReceiptActions propertyId={model.id} bookId={row.bookId} receiptId={row.id} print={print} t={t} />])} />
    </Panel>
    <Panel title={t('Tenant notices')}>{model.deliveries.map(row => <Reveal key={row.id} label={row.title} id={row.id}>
      <p>{row.body}</p><small>{dayLabel(row.at)}</small></Reveal>)}
      {!model.deliveries.length && <p className="muted">{t('No notices yet.')}</p>}</Panel>
  </div>;
  return <div className="stack">
    <Panel title={t('Rent and payments')} subtitle={position ? periodLabel(position.period) + ' · ' + t(position.source === 'closed' ? 'Approved close' : 'Verified activity') : undefined}>
      <MoneyMetrics values={[[t('Verified amount due'), position?.due], [t('Deposit held'), position?.deposit], [t('Credit held'), position?.credit]]} />
      <div className="inline ops-tenant-actions">
        <Button icon="receipt" onClick={() => change('Help', 'new-payment')}>{t('Report a payment')}</Button>
        <Button icon="wrench" onClick={() => change('Help', 'new-repair')}>{t('Request a repair')}</Button>
      </div>
    </Panel>
    <Panel title={t('Payment instructions')}>
      {destination ? <div className="ops-destination">
        <div><small>{t('PayBill number')}</small><strong>{destination.paybill}</strong></div>
        <div><small>{t('Account field')}</small><strong>{destination.fields}</strong></div>
      </div> : structured ? <p className="muted">{t('Contact your property team to confirm where to pay.')}</p> :
        instructions ? <p className="ops-preline">{instructions}</p> : <p className="muted">{t('Your property team has not added payment instructions.')}</p>}
      {!structured && term && <p>{t('Collection reference')} <strong>{term.reference}</strong></p>}
      {copyInstructions && <Button icon="copy" className="pilot-copy" onClick={async () => {
        try { await navigator.clipboard.writeText(copyInstructions); setCopied(true); }
        catch { setCopied(false); }
      }}>{t('Copy instructions')}</Button>}
      {copied && <p role="status">{t('Instructions copied.')}</p>}
    </Panel>
    <Panel title={t('Issued bills')}>
      <Table title={t('Issued bills')} linkRows labels={[t('Bill'), t('Month'), t('Due date'), t('Amount'), t('Balance'), t('Activity')]} empty={t('No bills have been issued.')}
        rows={bills.map(row => ['finance-' + row.id, row.id, periodLabel(row.period), dayLabel(row.due), kes(row.amount),
          row.balance == null ? t('Pending') : kes(row.balance), <Button icon="print" onClick={() => billDoc(row)}>{t('Print bill')}</Button>])} />
    </Panel>
  </div>;
}

function Owner({ model, tab, t, print }) {
  const { statements } = model.finance;
  const selected = statements[0];
  const values = row => [[t('Issued rent and utilities'), row.billed], [t('Rent collected'), row.collected], [t('Outstanding bills'), row.due],
    [t('Protected funds'), row.protected], [t('Repairs paid'), row.repairs], [t('Management fee'), row.fee], [t('Owner payable'), row.payable]];
  if (!selected) return <Panel title={t('Statements')}><p className="muted">{t('No statements have been approved.')}</p></Panel>;
  if (tab === 'Activity') return <Panel title={t('Property activity')}>{statements.map(row => <div key={row.bookId} className="ops-note">
    <strong>{t('Approved statement')} · {row.statementId}</strong><p>{dayLabel(row.approvedAt)}</p>
    {row.payout && <p>{t('External remittance confirmed')} · {dayLabel(row.payout.date)} · {kes(row.payout.amount)}</p>}
  </div>)}</Panel>;
  if (tab === 'Statements') return <Panel title={t('Statements')}>
    {statements.map(row => <Reveal key={row.bookId} label={periodLabel(row.period) + ' · ' + row.statementId}>
      <MoneyMetrics values={values(row)} />
      <Button className="pilot-copy" icon="print" onClick={() => print({ title: t('Approved statement'), id: row.statementId,
        date: dayLabel(row.approvedAt), rows: values(row), digest: row.digest })}>{t('Print statement')}</Button>
    </Reveal>)}
  </Panel>;
  return <Panel title={t('Approved property position')} subtitle={periodLabel(selected.period)}>
    <MoneyMetrics values={values(selected)} />
  </Panel>;
}

export function Portal({ model, busy, send, target, tab: selected, go, print, tenantMobileNav = false }) {
  const { role } = model;
  const title = useRef(null);
  const [locale, setLocale] = useState(() => {
    try { return localStorage.getItem('houzey.locale.' + model.subject + '.' + model.id) ?? model.tenancies[0]?.locale ?? 'en'; }
    catch { return model.tenancies[0]?.locale ?? 'en'; }
  });
  const t = value => locale === 'sw' ? swahili[value] ?? value : value;
  const tabs = role === 'tenant' ? tenantSections.map(([id]) => id)
    : role === 'caretaker' ? ['Today', 'Units', 'Repairs', 'Expenses', 'Messages'] : ['Overview', 'Statements', 'Activity'];
  const targetTab = target && (role === 'tenant' ? model.deliveries.some(row => row.id === target) ? 'History' : 'Help'
    : role === 'caretaker' && (model.threads.some(row => row.id === target) ? 'Messages' : model.expenseRequests.some(row => row.id === target) ? 'Expenses' : 'Repairs'));
  const tab = tabs.includes(selected) ? selected : targetTab || tabs[0];
  const change = (tab, target) => go({ view: 'portal', scope: model.id, tab, target }, { keepStatus: true });
  const changeTenantTab = next => {
    change(next);
    title.current?.scrollIntoView({ block: 'start' });
    title.current?.focus({ preventScroll: true });
  };
  return <div className="stack" lang={locale}>
    <header className="pilot-book-head">
      <div><p className="pilot-kicker">{t(role === 'tenant' ? 'Tenant portal' : roles[role])}</p>
        <h1 ref={title} tabIndex={role === 'tenant' ? -1 : undefined}>{model.property}</h1></div>
      <label className="pilot-field"><span>Language / Lugha</span><select value={locale} onChange={event => {
        const next = event.target.value; setLocale(next);
        try { localStorage.setItem('houzey.locale.' + model.subject + '.' + model.id, next); } catch {}
      }}><option value="en">English</option><option value="sw">Kiswahili</option></select></label>
    </header>
    {role === 'tenant' ? <TenantTabs active={tab} change={changeTenantTab} t={t} mobile={tenantMobileNav} />
      : <Tabs tabs={tabs} active={tab} change={change} t={t} />}
    {role === 'tenant' ? <Tenant model={model} tab={tab} busy={busy} send={send} target={target} t={t} locale={locale} change={change}
      print={modelToPrint => print({ ...modelToPrint, property: model.property })} />
      : role === 'caretaker' ? <Caretaker model={model} tab={tab} busy={busy} send={send} target={target} t={t} change={change} go={go} />
        : <Owner model={model} tab={tab} t={t} print={modelToPrint => print({ ...modelToPrint, property: model.property })} />}
  </div>;
}

function Caretaker({ model, tab, busy, send, target, t, change, go }) {
  const drafts = useFieldDrafts(model);
  const tray = <DraftTray drafts={drafts} version={model.version} send={send} busy={busy} t={t} />;
  if (tab === 'Expenses') return <div className="stack"><SpendingRequests model={model} target={target} send={send} busy={busy} drafts={drafts} />{tray}</div>;
  if (tab === 'Messages') return <Inbox model={model} target={target} send={send} busy={busy} t={t}
    select={(id, unread) => { change('Messages', id); if (unread) void send('thread-read', { id }); }} />;
  if (tab === 'Units') return <Panel title={t('Units in your work list')}>
    <Table labels={[t('Unit'), t('Type')]} title={t('Units')} empty={t('No units assigned.')} rows={model.units.map(row => [row.id, unitName(row), row.type || '—'])} />
  </Panel>;
  return <div className="stack">
    {!drafts.online && <p className="pilot-info" role="status">{t('You’re offline. Save a draft on this device and submit it after reconnecting.')}</p>}
    {tab === 'Today' && <div className="inline"><Tag tone="blue">{t('Assigned jobs')} · {model.repairs.filter(row => row.status !== 'closed').length}</Tag>
      <Tag>{t('Units')} · {model.units.length}</Tag>
      <Button icon="checklist" onClick={() => go({ view: 'checklists', scope: model.id })}>{t('Checklists')}</Button>
      <Button icon="document" onClick={() => go({ view: 'readings', scope: model.id })}>{t('Meter readings')}</Button></div>}
    <Repairs model={model} send={send} busy={busy} target={target} t={t} drafts={drafts} />
    {tray}
  </div>;
}
