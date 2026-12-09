import { ContinuousFinanceGate } from './ContinuousFinancePanel.jsx';
import { useEffect, useRef, useState } from 'react';
import { ArrearsDesk, DisputeForm, FollowupVisits } from './arrears.jsx';
import { Button, Icon, Modal, Tag } from '../../components.jsx';
import { covers, roles, todayInKenya, unitName } from '../../../shared/operations.mjs';
import { dayLabel, kes, periodLabel } from '../../lib/format.mjs';
import { useFieldDrafts } from '../../lib/field-drafts.js';
import { BillStatusCard, FinancialStateLegend, OutstandingBillList } from '../../ui/DueIntelligence.jsx';
import { Enquiries, EnquiryForm, Inbox } from './communications.jsx';
import { SpendingRequests } from './expenses.jsx';
import { DraftTray } from './drafts.jsx';
import { MoneyMetrics, Panel, Reveal, Select, Table } from './forms.jsx';
import { RepairRequest, Repairs } from './maintenance.jsx';
import { ReceiptActions, tenantStatement } from '../documents.jsx';
import { downloadCSV } from '../../lib/download.mjs';
import { noticeDeliveryTime } from '../../../shared/notices.mjs';
import { NoticeInbox, noticeDateLabel } from './notices.jsx';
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
  'Account number': 'Nambari ya akaunti', 'Building': 'Jengo', 'House number': 'Nambari ya nyumba',
  'Verified balance': 'Salio lililothibitishwa', 'Copy PayBill number': 'Nakili nambari ya PayBill',
  'Copy account number': 'Nakili nambari ya akaunti', 'PayBill copied.': 'Nambari ya PayBill imenakiliwa.',
  'Account number copied.': 'Nambari ya akaunti imenakiliwa.', 'Copy failed. Select and copy the value manually.': 'Imeshindikana kunakili. Chagua na unakili nambari mwenyewe.',
  'Open M-PESA, choose Lipa na M-PESA, then Pay Bill. Enter the PayBill number and account number shown here. Check the payee name before confirming. Keep your M-PESA PIN private.':
    'Fungua M-PESA. Chagua Lipa na M-PESA, kisha Lipa na PayBill. Weka nambari ya PayBill na nambari ya akaunti iliyo hapa. Hakikisha jina la mpokeaji kabla ya kuthibitisha. Usishiriki PIN yako ya M-PESA.',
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
  'Notices': 'Matangazo', 'Your home': 'Nyumbani kwako', 'Payment history': 'Historia ya malipo',
  'Your statements': 'Taarifa zako', 'How can we help?': 'Tunawezaje kukusaidia?', 'Your notices': 'Taarifa zako',
  'Bill amount': 'Kiasi cha bili', 'Current balance': 'Salio la sasa',
  'Inbox': 'Kikasha', 'Property messages': 'Ujumbe wa jengo', 'Notice list': 'Orodha ya taarifa', 'Notice reader': 'Kisomaji cha taarifa',
  'Search notices': 'Tafuta taarifa',
  'Filter notices by read state': 'Chuja taarifa kwa hali ya kusoma', 'Filter notices by category': 'Chuja taarifa kwa aina',
  'All categories': 'Aina zote', 'General': 'Jumla', 'Payments': 'Malipo', 'Inspections': 'Ukaguzi',
  'Maintenance': 'Matengenezo', 'Operations': 'Shughuli', 'Tenancy': 'Upangaji', 'Read': 'Imesomwa', 'Unread': 'Haijasomwa',
  'Open notice': 'Fungua taarifa', 'Delivery time unavailable': 'Muda wa kutumwa haupatikani',
  'No unread notices.': 'Hakuna taarifa ambazo hazijasomwa.', 'You have no unread notices.': 'Huna taarifa ambazo hazijasomwa.',
  'No notices match your search.': 'Hakuna taarifa zinazolingana na utafutaji.',
  'No notices match these filters.': 'Hakuna taarifa zinazolingana na vichujio hivi.',
  'Choose a notice to read.': 'Chagua taarifa ya kusoma.', 'This notice is unavailable.': 'Taarifa hii haipatikani.',
  'Back to notices': 'Rudi kwenye taarifa', 'From': 'Kutoka', 'Delivered': 'Imetumwa', 'Read in inbox': 'Imesomwa kwenye kikasha',
  'Opening notice': 'Inafungua taarifa', 'Mark all notices as read': 'Weka taarifa zote kuwa zimesomwa',
  'Search property or access': 'Tafuta jengo au ruhusa', 'Search by property, unit, or role': 'Tafuta kwa jengo, nyumba au jukumu',
  'No other authorised property or access matches.': 'Hakuna jengo au ruhusa lingine lenye idhini linalolingana.',
  'Related actions': 'Vitendo vinavyohusiana', 'Property or access': 'Jengo au ruhusa', 'Choose property or access': 'Chagua jengo au ruhusa',
  'Choose a property or tenancy to continue.': 'Chagua jengo au upangaji ili kuendelea.', 'Property': 'Jengo',
  'Select a property or tenancy': 'Chagua jengo au upangaji',
  'Paid through verified allocation': 'Imelipwa kupitia mgao uliothibitishwa',
  'No amount currently due; an adjustment or credit may apply.': 'Hakuna kiasi kinachodaiwa kwa sasa; marekebisho au salio la ziada linaweza kutumika.',
  'Other outstanding bills': 'Bili nyingine ambazo hazijalipwa',
  'Due date or balance unavailable': 'Tarehe ya mwisho au salio halipatikani', 'Overdue': 'Muda umepita',
  'Due today': 'Inadaiwa leo', 'Due soon': 'Inakaribia kulipwa', 'Partially paid': 'Imelipwa kwa sehemu',
  'days': 'siku', 'days left': 'siku zimebaki', 'days until due': 'siku hadi mwisho',
  'Verified payment applied': 'Malipo yaliyothibitishwa na kutumika',
  'of this bill covered by verified receipts': 'ya bili hii imefunikwa na risiti zilizothibitishwa',
  'Verified payment progress is unavailable.': 'Maendeleo ya malipo yaliyothibitishwa hayapatikani.',
  'Time to due date is unavailable.': 'Muda hadi tarehe ya mwisho haupatikani.',
  'Time elapsed in billing period': 'Muda uliopita wa kipindi cha bili', 'Issued': 'Imetolewa', 'Due': 'Mwisho',
  'How to read these payment states': 'Jinsi ya kuelewa hali hizi za malipo',
  'Verified payment': 'Malipo yaliyothibitishwa', 'a receipt allocated to this bill after review.': 'risiti iliyotumika kwa bili hii baada ya ukaguzi.',
  'a reported payment claim awaiting review; it does not reduce your balance.': 'taarifa ya malipo inayosubiri ukaguzi; haipunguzi salio lako.',
  'Disputed': 'Inayopingwa', 'an amount under review; it remains separate from verified payments.': 'kiasi kinachokaguliwa; kimewekwa tofauti na malipo yaliyothibitishwa.',
  'Adjustment or credit': 'Marekebisho au salio la ziada', 'a reviewed balance change that is not a payment.': 'mabadiliko ya salio yaliyokaguliwa ambayo si malipo.',
  'All periods': 'Vipindi vyote', 'No entries in this period.': 'Hakuna miamala katika kipindi hiki.',
  'Approved monthly statement': 'Taarifa ya mwezi iliyoidhinishwa', 'Reporting month': 'Mwezi wa taarifa',
  'No approved monthly statement is available for this period.': 'Hakuna taarifa ya mwezi iliyoidhinishwa kwa kipindi hiki.',
  'Next bill to follow': 'Bili inayofuata kufuatiliwa',
  'Payment reports': 'Taarifa za malipo', 'Status': 'Hali', 'Reported payment': 'Malipo yaliyoripotiwa',
  'No payment reports.': 'Hakuna taarifa za malipo.', 'View notices': 'Tazama taarifa',
  'No outstanding issued bills.': 'Hakuna bili zilizotolewa ambazo hazijalipwa.',
  'Current verified position is unavailable.': 'Hali ya sasa iliyothibitishwa haipatikani.', 'As of': 'Hadi tarehe',
  'Payment enquiries awaiting review do not change your verified balance.': 'Maswali ya malipo yanayosubiri ukaguzi hayabadili salio lako lililothibitishwa.',
  'Recent notices': 'Taarifa za hivi karibuni', 'Verification status': 'Hali ya uthibitishaji',
  'Opening balance': 'Salio la mwanzo', 'Verified applied to period charges': 'Malipo yaliyothibitishwa kwa tozo za kipindi',
  'Statement entries': 'Miamala ya taarifa', 'No outstanding undisputed bills are available.': 'Hakuna bili zisizopingwa zinazopatikana.',
  'Most recent bill': 'Bili ya hivi karibuni', 'Disputed amount': 'Kiasi kinachopingwa',
  'Help and support': 'Msaada', 'Choose a request type. Your submitted requests and their current status appear below.': 'Chagua aina ya ombi. Maombi uliyotuma na hali yake ya sasa yanaonekana hapa chini.',
  'Report a property or unit issue.': 'Ripoti tatizo la jengo au chumba.',
  'Submit a transaction for finance review.': 'Wasilisha muamala ili ukaguliwe na fedha.',
  'Ask the team to review an eligible bill amount.': 'Omba timu ikague kiasi cha bili kinachostahili.',
  'Your repair requests': 'Maombi yako ya matengenezo', 'Assigned jobs': 'Kazi ulizopewa', 'Request a repair': 'Omba matengenezo',
  'Repair title': 'Kichwa cha ombi', 'Priority': 'Kipaumbele', 'Normal': 'Kawaida', 'Urgent': 'Dharura',
  'Describe the problem': 'Eleza tatizo', 'Submit repair request': 'Tuma ombi la matengenezo',
  'Open a job to see its work and handover history.': 'Fungua kazi uone hatua na historia yake.',
  'Show repairs': 'Onyesha matengenezo', 'Open': 'Wazi', 'Closed': 'Imefungwa', 'All': 'Zote', 'No repairs in this view.': 'Hakuna maombi ya matengenezo hapa.',
  'Reported': 'Imeripotiwa', 'Assigned': 'Imepangiwa mhusika', 'In progress': 'Inaendelea', 'Work done': 'Kazi imekamilika',
  'Start work': 'Anza kazi', 'Mark work done': 'Weka kuwa imekamilika', 'Next step': 'Hatua inayofuata', 'Work update': 'Maelezo ya kazi',
  'Update visible to the tenant': 'Ujumbe unaoonekana kwa mpangaji', 'Save repair update': 'Hifadhi taarifa ya kazi',
  'Field notes': 'Maelezo ya ukaguzi', 'Add a field note': 'Ongeza maelezo', 'Note type': 'Aina ya taarifa', 'Unit': 'Chumba',
  'Today on site': 'Kazi za leo', 'Field tasks and local draft status; no financial approvals are available here.': 'Kazi za eneo na hali ya rasimu; hakuna idhini za fedha hapa.',
  'Assigned repairs': 'Matengenezo uliyopangiwa', 'Open work': 'Kazi zilizo wazi', 'Checklists due': 'Orodha za ukaguzi zinazostahili',
  'Due or returned': 'Zinazostahili au zimerudishwa', 'Awaiting review or correction': 'Zinasubiri ukaguzi au marekebisho',
  'Spending requests': 'Maombi ya matumizi', 'Review or invoice follow-up': 'Ukaguzi au ufuatiliaji wa ankara',
  'Unread messages': 'Ujumbe ambao haujasomwa', 'Local drafts': 'Rasimu zilizohifadhiwa hapa',
  'Submit when ready': 'Wasilisha ukimaliza', 'Waiting for a connection': 'Inasubiri muunganisho',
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
  'Conversations': 'Mazungumzo', 'No conversations yet.': 'Bado hakuna mazungumzo.',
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
const tenantNoticeSection = ['Notices', 'Notices', 'bell'];
const tenantDesktopSections = [...tenantSections, tenantNoticeSection];
const tenantMobileSections = [...tenantSections, tenantNoticeSection];

function TenantTabs({ active, change, t, mobile, unreadCount }) {
  const buttons = (sections, withIcons) => sections.map(([id, label, icon]) =>
    <button type="button" key={id} className={id === active ? 'active' : undefined}
      aria-current={id === active ? 'page' : undefined} onClick={() => change(id)}>
      {withIcons && <Icon name={icon} />}
      <span>{t(label)}{id === 'Notices' && unreadCount > 0 && <span className="ops-tenant-notice-count" aria-label={unreadCount + ' ' + t('Unread')}>{unreadCount > 99 ? '99+' : unreadCount}</span>}</span>
    </button>);
  return <>
    <nav className={'tabs ops-portal-tabs' + (mobile ? ' ops-tenant-tabs--with-bottom-nav' : '')} aria-label={t('Tenant portal')}>
      {buttons(tenantDesktopSections, false)}
    </nav>
    {mobile && <nav className="pilot-bottom-nav ops-tenant-bottom-nav" aria-label={t('Tenant portal')}>
      {buttons(tenantMobileSections, true)}
    </nav>}
  </>;
}

function Tenant({ model, tab, send, busy, target, t, locale, print, change, help }) {
  const [copied, setCopied] = useState('');
  const [statementPeriod, setStatementPeriod] = useState(model.finance.statements?.[0]?.period ?? 'all');
  const [historyPeriod, setHistoryPeriod] = useState('all');
  const [helpAction, setHelpAction] = useState(null);
  const lease = model.tenancies[0];
  const term = lease?.terms.find(term => covers(term, todayInKenya())) ?? lease?.terms.at(-1);
  const { bills, receipts, position } = model.finance;
  const asOf = position?.asOf;
  const outstandingBills = bills.filter(row => Number.isSafeInteger(row.balance) && row.balance > 0);
  const overdueBills = outstandingBills.filter(row => row.due && asOf && row.due < asOf)
    .sort((a, b) => a.due.localeCompare(b.due));
  const nextBill = overdueBills[0] ?? [...outstandingBills].sort((a, b) => (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31'))[0];
  const adjustedBill = bills.find(row => row.balance === 0 && row.verifiedApplied < row.amount);
  const featuredBill = nextBill ?? adjustedBill;
  const statementPeriods = [...new Set([
    ...(model.finance.statements ?? []).map(row => row.period), ...bills.map(row => row.period),
    ...receipts.map(row => row.date?.slice(0, 7)).filter(Boolean), ...(model.finance.opening ?? []).map(row => row.date?.slice(0, 7)).filter(Boolean),
  ])].sort((a, b) => b.localeCompare(a));
  const historyReceipts = receipts.filter(row => historyPeriod === 'all' || row.date?.slice(0, 7) === historyPeriod);
  useEffect(() => {
    if (target === 'new-repair') setHelpAction('repair');
    else if (target === 'new-payment') setHelpAction('payment');
    else if (target === 'new-dispute') setHelpAction('dispute');
  }, [target]);
  const instructions = (locale === 'sw' ? model.settings.instructionsSw : model.settings.instructions) || model.settings.instructions;
  const destination = model.collection.destination;
  const structured = model.collection.configured;
  const copyInstructions = !destination && !structured && instructions && term
    ? instructions + '\n' + t('Collection reference') + ' ' + term.reference : null;
  const copyExact = async (value, type) => {
    try { await navigator.clipboard.writeText(String(value)); setCopied(type); }
    catch { setCopied('failed'); }
  };
  const billDoc = bill => print({
    id: bill.id, title: t('Bill'), date: dayLabel(bill.issued), property: model.property,
    rows: [[t('Tenant'), lease?.name ?? '—'], [t('Due date'), dayLabel(bill.due)], [t('Month'), periodLabel(bill.period)],
      [t('Rent'), bill.rent], [t('Utilities'), bill.water], ...(bill.billingDetail ? [[t('Calculation'), bill.billingDetail]] : []),
      [t('Amount'), bill.amount], [t('Balance'), bill.balance ?? t('Pending')],
      ...(bill.paybill && bill.reference ? [[t('PayBill number'), bill.paybill], [t('Account number'), bill.reference],
        ...(bill.buildingCode ? [[t('Building'), bill.block || bill.buildingCode]] : []),
        ...(bill.houseNumber ? [[t('House number'), bill.houseNumber]] : [])] : [])],
  });
  if (tab === 'Notices') return <NoticeInbox notices={model.deliveries} selectedId={target} locale={locale} t={t} busy={busy}
    onSelect={id => change('Notices', id)} onRead={id => { void send('notice-read', { id }); }}
    onMarkAllRead={() => { void send('notices-read-all', {}); }} />;
  if (tab === 'Help') return <div className="stack">
    <Panel title={t('Help and support')} subtitle={t('Choose a request type. Your submitted requests and their current status appear below.')}>
      {help && <Button tone="ghost" icon="help" onClick={() => help('tenant-portal', 'ops-portal')}>Read the tenant portal guide</Button>}
      <div className="ops-help-actions">
        <button type="button" onClick={() => setHelpAction('repair')}><strong>{t('Request a repair')}</strong><span>{t('Report a property or unit issue.')}</span></button>
        <button type="button" onClick={() => setHelpAction('payment')}><strong>{t('Report a missing payment')}</strong><span>{t('Submit a transaction for finance review.')}</span></button>
        <button type="button" onClick={() => setHelpAction('dispute')}><strong>{t('Dispute a bill')}</strong><span>{t('Ask the team to review an eligible bill amount.')}</span></button>
      </div>
    </Panel>
    <Repairs model={model} target={target} send={send} busy={busy} t={t} hideCreate />
    <Enquiries model={model} target={target} send={send} busy={busy} t={t} print={print} hideCreate />
    <ArrearsDesk model={model} target={target} send={send} busy={busy} t={t} hideCreate />
    {helpAction && <Modal title={t(helpAction === 'repair' ? 'Request a repair' : helpAction === 'payment' ? 'Report a missing payment' : 'Dispute a bill')}
      icon={helpAction === 'repair' ? 'wrench' : helpAction === 'payment' ? 'receipt' : 'alert'} drawer
      onClose={() => { setHelpAction(null); change('Help'); }}>
      {helpAction === 'repair' && <RepairRequest model={model} send={send} busy={busy} tenant t={t}
        onSuccess={result => { setHelpAction(null); change('Help', result.target); }} />}
      {helpAction === 'payment' && <EnquiryForm model={model} send={send} busy={busy} tenant t={t}
        onSuccess={result => { setHelpAction(null); change('Help', result.target); }} />}
      {helpAction === 'dispute' && <DisputeForm model={model} send={send} busy={busy} t={t}
        onSuccess={result => { setHelpAction(null); change('Help', result.target); }} />}
    </Modal>}
  </div>;
  if (tab === 'Statements') {
    const statement = tenantStatement(lease?.name, model.property, model.finance, t);
    const snapshot = model.finance.statements?.find(row => row.period === statementPeriod);
    const entries = statement.entries.filter(row => statementPeriod === 'all' || row.date?.slice(0, 7) === statementPeriod);
    const summaryValues = snapshot ? [[t('Opening balance'), snapshot.openingBalance], [t('Issued bills'), snapshot.billed],
      [t('Verified applied to period charges'), snapshot.verifiedApplied], [t('Verified receipts'), snapshot.received],
      [t('Verified amount due'), snapshot.due], [t('Deposit held'), snapshot.deposit], [t('Credit held'), snapshot.credit]]
      : statementPeriod === 'all' ? statement.rows.filter(([, value]) => typeof value === 'number' || value === null) : [];
    const tableRows = entries.map(row => [row.id, dayLabel(row.date), row.description, row.id,
      row.debit ?? '—', row.credit ?? '—']);
    const paymentRows = destination ? [[t('PayBill number'), destination.paybill], [t('Account number'), destination.fields],
      ...(destination.buildingName ? [[t('Building'), destination.buildingName]] : []),
      ...(destination.houseNumber ? [[t('House number'), destination.houseNumber]] : [])] : [];
    const printable = { ...statement, id: snapshot?.statementId ?? (statementPeriod === 'all' ? statement.id : periodLabel(statementPeriod)),
      date: dayLabel(snapshot?.approvedAt ?? position?.asOf), status: snapshot ? t('Approved monthly statement') : statement.status,
      rows: [...summaryValues, ...paymentRows], table: { labels: statement.table.labels, rows: tableRows } };
    return <ContinuousFinanceGate property={model.id} membership={model.membership} view="statement" locale={locale}><div className="stack">
      <Select label={t('Reporting month')} items={[[ 'all', t('All periods') ], ...statementPeriods.map(period => [period, periodLabel(period)])]}
        placeholder={null} value={statementPeriod} onChange={event => setStatementPeriod(event.target.value)} />
      <Panel title={statement.title} subtitle={(snapshot ? t('Approved monthly statement') + ' · ' + dayLabel(snapshot.approvedAt) : statement.status)} className="ops-tenant-statement">
      {summaryValues.length > 0 ? <MoneyMetrics values={summaryValues} /> : <p className="muted">{t('No approved monthly statement is available for this period.')}</p>}
      <div className="inline">
        <Button icon="download" disabled={!entries.length} onClick={() => downloadCSV('houzey-tenant-statement.csv',
          ['Date', 'Type', 'Reference', 'Charge or reversal (KES minor)', 'Payment (KES minor)'],
          entries.map(row => [row.date, row.description, row.id, row.debit ?? '', row.credit ?? '']))}>{t('Download CSV')}</Button>
        <Button icon="print" onClick={() => print(printable)} disabled={!entries.length}>{t('Print statement')}</Button>
      </div>
      <Table title={statement.title} labels={statement.table.labels} linkRows
        empty={t('No entries in this period.')}
        rows={tableRows.map(([id, date, type, reference, debit, credit]) =>
          ['finance-' + id, date, type, reference, typeof debit === 'number' ? kes(debit) : debit, typeof credit === 'number' ? kes(credit) : credit])} />
      <ol className="ops-statement-entries" aria-label={t('Statement entries')}>
        {entries.map(row => <li key={row.id} id={'statement-' + row.id}>
          <div className="ops-statement-entry-heading"><strong>{row.description}</strong><span>{dayLabel(row.date)}</span></div>
          <span className="wrap-anywhere">{t('Reference')}: {row.id}</span>
          <div className="ops-statement-entry-values"><span>{t('Charge or reversal')} <strong>{row.debit == null ? '—' : kes(row.debit)}</strong></span>
            <span>{t('Payment')} <strong>{row.credit == null ? '—' : kes(row.credit)}</strong></span></div>
        </li>)}
      </ol>
      </Panel>
    </div></ContinuousFinanceGate>;
  }
  if (tab === 'History') return <ContinuousFinanceGate property={model.id} membership={model.membership} view="history" locale={locale}
    renderArchive={row=><ReceiptActions propertyId={model.id} bookId={row.book} receiptId={row.id} print={print} t={t} />}><div className="stack">
    <Select label={t('Reporting month')} items={[[ 'all', t('All periods') ], ...statementPeriods.map(period => [period, periodLabel(period)])]}
      placeholder={null} value={historyPeriod} onChange={event => setHistoryPeriod(event.target.value)} />
    <Panel title={t('History')} className="ops-tenant-history">
      <div className="ops-receipt-list">
        {historyReceipts.map(row => <article key={row.id} className="ops-receipt-card">
          <header><div><strong>{row.id}</strong><small>{dayLabel(row.date)} · {t('Verified')}{row.reversed ? ' · ' + t('Reversed') : row.reversedAmount ? ' · ' + t('Partially reversed') : ''}</small></div>
            <strong>{kes(row.amount)}</strong></header>
          <p className="wrap-anywhere"><span>{t('Reference')}</span> {row.key ?? '—'}</p>
          <p><span>{t('Channel')}</span> {row.destination?.label ?? (row.rail === 'bank' ? t('Bank') : 'M-PESA PayBill')}</p>
          {row.reversedAmount > 0 && <p className="muted">{t('Amount reversed')}: {kes(row.reversedAmount)}</p>}
          <ReceiptActions propertyId={model.id} bookId={row.bookId} receiptId={row.id} print={print} t={t} />
        </article>)}
        {!historyReceipts.length && <p className="muted">{t('No approved receipts yet.')}</p>}
      </div>
      <div className="ops-receipt-table"><Table title={t('History')} linkRows labels={[t('Receipt'), t('Date'), t('Reference'), t('Channel'), t('Amount'), t('Verification status'), t('Activity')]}
        empty={t('No approved receipts yet.')}
        rows={historyReceipts.map(row => ['finance-' + row.id, row.id + (row.reversed ? ' · ' + t('Reversed') : row.reversedAmount ? ' · ' + t('Partially reversed') : ''), dayLabel(row.date),
          row.key ?? '—', row.destination?.label ?? (row.rail === 'bank' ? t('Bank') : 'M-PESA PayBill'), kes(row.amount),
          t('Verified'),
          <ReceiptActions propertyId={model.id} bookId={row.bookId} receiptId={row.id} print={print} t={t} />])} />
      </div>
    </Panel>
    <Panel title={t('Payment reports')}>
      <Table title={t('Payment reports')} labels={[t('Reported payment'), t('Date'), t('Amount'), t('Status')]}
        empty={t('No payment reports.')}
        rows={model.enquiries.map(row => ['finance-' + row.id, row.reference, dayLabel(row.date), kes(row.amount), t(row.status === 'new' ? 'Awaiting review' : row.status === 'verified' ? 'Verified' : 'Unconfirmed')])} />
    </Panel>
  </div></ContinuousFinanceGate>;
  const unit = model.units.find(row => row.id === lease?.unit);
  const newestNotices = [...model.deliveries].sort((a, b) => {
    const aTime = noticeDeliveryTime(a), bTime = noticeDeliveryTime(b);
    if (aTime && bTime) return bTime.localeCompare(aTime) || b.id.localeCompare(a.id);
    return aTime ? -1 : bTime ? 1 : b.id.localeCompare(a.id);
  }).slice(0, 2);
  return <div className="stack">
    <ContinuousFinanceGate property={model.id} membership={model.membership} locale={locale} actions={<div className="inline"><Button icon="receipt" onClick={()=>change('Help','new-payment')}>{t('Report a payment')}</Button><Button icon="wrench" onClick={()=>change('Help','new-repair')}>{t('Request a repair')}</Button><Button icon="message" onClick={()=>change('Notices')}>{t('Recent notices')}</Button></div>}><Panel title={t('Rent and payments')} className="ops-tenant-finance" subtitle={position ? periodLabel(position.period) + ' · ' + t(position.source === 'closed' ? 'Approved close' : 'Verified activity') : undefined}>
      <p className="ops-tenant-context">{unit ? unitName(unit) : ''}{term?.reference ? ' · ' + t('Collection reference') + ' ' + term.reference : ''}</p>
      {position ? <>
        <div className="ops-rent-balance"><span>{t('Verified amount due')}</span><strong>{kes(position.due)}</strong><small>{t('As of')} {dayLabel(position.asOf)}</small></div>
        <div className="ops-rent-supporting">
          <div><span>{t('Deposit held')}</span><strong>{kes(position.deposit)}</strong></div>
          <div><span>{t('Credit held')}</span><strong>{kes(position.credit)}</strong></div>
        </div>
      </> : <p className="ops-rent-unavailable">{bills.length ? t('Current verified position is unavailable.') : t('No bills have been issued.')}</p>}
      {featuredBill ? <div className="stack-tight"><h3>{t(nextBill ? 'Next bill to follow' : 'Most recent bill')}</h3>
        <BillStatusCard bill={{ ...featuredBill, disputed: model.arrears?.bills.find(row => row.id === featuredBill.id)?.disputed ?? 0 }} asOf={asOf} t={t} /></div>
        : bills.length > 0 && <p className="ops-rent-settled">{t('No outstanding issued bills.')}</p>}
      <OutstandingBillList bills={outstandingBills.filter(row => row.id !== featuredBill?.id).map(row => ({
        ...row, disputed: model.arrears?.bills.find(item => item.id === row.id)?.disputed ?? 0,
      }))} asOf={asOf} t={t} />
      <FinancialStateLegend t={t} />
      {model.enquiries?.some(row => row.status === 'new') &&
        <p className="muted" role="status">{t('Payment enquiries awaiting review do not change your verified balance.')}</p>}
      <div className="inline">
        {model.enquiries?.some(row => row.status === 'new') && <Tag tone="amber">{t('Pending')} · {model.enquiries.filter(row => row.status === 'new').length}</Tag>}
        {model.arrears?.disputedTotal > 0 && <Tag tone="amber">{t('Disputed amount')} · {kes(model.arrears.disputedTotal)}</Tag>}
      </div>
      <div className="inline ops-tenant-actions">
        <Button icon="receipt" onClick={() => change('Help', 'new-payment')}>{t('Report a payment')}</Button>
        <Button icon="wrench" onClick={() => change('Help', 'new-repair')}>{t('Request a repair')}</Button>
      </div>
      {!!newestNotices.length && <div className="ops-rent-notices"><h3>{t('Recent notices')}</h3>
        {newestNotices.map(row => <button type="button" key={row.id} onClick={() => change('Notices', row.id)}>
          <span><strong>{row.title}</strong><small>{noticeDateLabel(noticeDeliveryTime(row), locale, t('Delivery time unavailable'))}</small></span><Icon name="chevronRight" />
        </button>)}
      </div>}
    </Panel></ContinuousFinanceGate>
    <Panel title={t('Payment instructions')}>
      {destination ? <div className="ops-destination">
        {destination.buildingName && <div><small>{t('Building')}</small><strong>{destination.buildingName}</strong></div>}
        {destination.houseNumber && <div><small>{t('House number')}</small><strong>{destination.houseNumber}</strong></div>}
        <div><small>{t('PayBill number')}</small><strong>{destination.paybill}</strong>
          <Button icon="copy" className="pilot-copy" onClick={() => copyExact(destination.paybill, 'paybill')}>{t('Copy PayBill number')}</Button>
          {copied === 'paybill' && <small role="status">{t('PayBill copied.')}</small>}</div>
        <div><small>{t('Account number')}</small><strong>{destination.fields}</strong>
          <Button icon="copy" className="pilot-copy" onClick={() => copyExact(destination.fields, 'account')}>{t('Copy account number')}</Button>
          {copied === 'account' && <small role="status">{t('Account number copied.')}</small>}</div>
      </div> : structured ? <p className="muted">{t('Contact your property team to confirm where to pay.')}</p> :
        instructions ? <p className="ops-preline">{instructions}</p> : <p className="muted">{t('Your property team has not added payment instructions.')}</p>}
      {!structured && term && <p>{t('Collection reference')} <strong>{term.reference}</strong></p>}
      {destination && <>
        <p>{t('Open M-PESA, choose Lipa na M-PESA, then Pay Bill. Enter the PayBill number and account number shown here. Check the payee name before confirming. Keep your M-PESA PIN private.')}</p>
      </>}
      {copyInstructions && <Button icon="copy" className="pilot-copy" onClick={async () => {
        try { await navigator.clipboard.writeText(copyInstructions); setCopied('instructions'); }
        catch { setCopied('failed'); }
      }}>{t('Copy instructions')}</Button>}
      {copied === 'instructions' && <p role="status">{t('Instructions copied.')}</p>}
      {copied === 'failed' && <p role="status">{t('Copy failed. Select and copy the value manually.')}</p>}
    </Panel>
    <ContinuousFinanceGate property={model.id} membership={model.membership} legacyOnly><Panel title={t('Issued bills')}>
      <Table title={t('Issued bills')} linkRows labels={[t('Bill'), t('Month'), t('Due date'), t('Amount'), t('Balance'), t('Activity')]} empty={t('No bills have been issued.')}
        rows={bills.map(row => ['finance-' + row.id, row.id, periodLabel(row.period), dayLabel(row.due), kes(row.amount),
          row.balance == null ? t('Pending') : kes(row.balance), <Button icon="print" onClick={() => billDoc(row)}>{t('Print bill')}</Button>])} />
    </Panel></ContinuousFinanceGate>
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

const tenantPageTitles = {
  Balance: 'Your home', History: 'Payment history', Statements: 'Your statements', Help: 'How can we help?', Notices: 'Your notices',
};

export function PortalContextHeader({ title, property, unit, contexts = [], contextValue, onContextChange, headingRef, t }) {
  const [contextSearch, setContextSearch] = useState('');
  const hasSwitcher = contexts.length > 1;
  const contextLabel = context => [context.property, context.label, t(roles[context.role] ?? context.role)]
    .filter(Boolean).join(' · ');
  const search = contextSearch.trim().toLocaleLowerCase();
  const matchingContexts = contexts.filter(context => !search || contextLabel(context).toLocaleLowerCase().includes(search));
  const currentContext = contexts.find(context => context.value === contextValue);
  const visibleContexts = !search ? contexts : matchingContexts.some(context => context.value === contextValue) ? matchingContexts :
    [currentContext, ...matchingContexts].filter(Boolean);
  return <header className="pilot-book-head portal-context-header">
    <div className="portal-context-heading">
      {hasSwitcher ? <div className="portal-context-switcher">
        <label className="pilot-field"><span>{t('Search property or access')}</span>
          <input type="search" value={contextSearch} onChange={event => setContextSearch(event.target.value)}
            aria-label={t('Search property or access')} placeholder={t('Search by property, unit, or role')} />
        </label>
        {visibleContexts.length > 0 && <label className="pilot-field"><span>{t('Property or access')}</span>
          <select aria-label={t('Choose property or access')} value={contextValue} onChange={event => {
            setContextSearch('');
            onContextChange(event.target.value);
          }}>
            {visibleContexts.map(context => <option key={context.value} value={context.value}>{contextLabel(context)}</option>)}
          </select>
        </label>}
        {search && matchingContexts.length === 0 && <p className="muted" role="status">{t('No other authorised property or access matches.')}</p>}
      </div> : <p className="pilot-kicker">{[property, unit].filter(Boolean).join(' · ')}</p>}
      <h1 ref={headingRef} tabIndex={-1}>{t(title)}</h1>
    </div>
  </header>;
}

export function Portal({ model, busy, send, target, tab: selected, go, print, help, tenantMobileNav = false,
  locale = 'en', contexts = [], selectContext }) {
  const { role } = model;
  const title = useRef(null);
  const t = value => locale === 'sw' ? swahili[value] ?? value : value;
  const tabs = role === 'tenant' ? [...tenantSections.map(([id]) => id), 'Notices']
    : role === 'caretaker' ? ['Today', 'Units', 'Repairs', 'Follow-ups', 'Expenses', 'Messages'] : ['Overview', 'Statements', 'Activity'];
  const targetTab = target && (role === 'tenant' ? ['new-payment','new-repair','new-dispute'].includes(target) ? 'Help' : model.finance?.receipts.some(row => row.id === target) ? 'History'
    : model.repairs.some(row => row.id === target) || model.enquiries?.some(row => row.id === target) ||
      model.arrears?.disputes?.some(row => row.id === target) ? 'Help' : 'Notices'
    : role === 'caretaker' && (target === 'new-repair' ? 'Repairs' : target === 'new-spending' ? 'Expenses' : model.threads.some(row => row.id === target) ? 'Messages' : model.expenseRequests.some(row => row.id === target) ? 'Expenses'
      : (model.followUps ?? []).some(row => row.id === target) ? 'Follow-ups' : model.repairs.some(row => row.id === target) ? 'Repairs' : 'Today'));
  const tab = targetTab || (tabs.includes(selected) ? selected : tabs[0]);
  const change = (tab, target) => go({ view: 'portal', scope: model.id, membership: model.membership, tab, target }, { keepStatus: true });
  const changeTenantTab = next => {
    change(next);
    title.current?.scrollIntoView({ block: 'start' });
    title.current?.focus({ preventScroll: true });
  };
  const lease = model.tenancies?.[0];
  const unit = model.units.find(row => row.id === lease?.unit);
  const unreadNotices = role === 'tenant' ? model.deliveries.filter(row => !row.read).length : 0;
  const contextValue = model.id + '::' + (model.membership ?? '');
  return <div className="stack" lang={locale}>
    {role === 'tenant' ? <PortalContextHeader title={tenantPageTitles[tab] ?? 'Your home'} property={model.property} unit={unit ? unitName(unit) : ''}
      contexts={contexts} contextValue={contextValue} onContextChange={selectContext} headingRef={title} t={t} /> :
      <header className="pilot-book-head"><div><p className="pilot-kicker">{t(roles[role])}</p>
        <h1 ref={title}>{model.property}</h1></div></header>}
    {role === 'tenant' ? <TenantTabs active={tab} change={changeTenantTab} t={t} mobile={tenantMobileNav} unreadCount={unreadNotices} />
      : <Tabs tabs={tabs} active={tab} change={change} t={t} />}
    {role === 'tenant' ? <Tenant model={model} tab={tab} busy={busy} send={send} target={target} t={t} locale={locale} change={change} help={help}
      print={modelToPrint => print({ ...modelToPrint, property: model.property })} />
      : role === 'caretaker' ? <Caretaker model={model} tab={tab} busy={busy} send={send} target={target} t={t} change={change} go={go} />
        : <Owner model={model} tab={tab} t={t} print={modelToPrint => print({ ...modelToPrint, property: model.property })} />}
  </div>;
}

function Caretaker({ model, tab, busy, send, target, t, change, go }) {
  const drafts = useFieldDrafts(model);
  const tray = <DraftTray drafts={drafts} version={model.version} send={send} busy={busy} t={t} />;
  const openRepairs = model.repairs.filter(row => row.status !== 'closed');
  const dueChecks = (model.checklists?.runs ?? []).filter(row => row.due <= todayInKenya() &&
    ['scheduled', 'overdue', 'in_progress', 'returned'].includes(row.status));
  const readingFollowups = (model.readings ?? []).filter(row => ['review', 'returned'].includes(row.status));
  const collectionFollowups = model.followUps ?? [];
  const pendingExpenses = (model.expenseRequests ?? []).filter(row => ['review', 'incurred', 'returned'].includes(row.status));
  const unreadThreads = model.threads.filter(row => row.unread);
  if (tab === 'Expenses') return <div className="stack"><SpendingRequests model={model} target={target} send={send} busy={busy} drafts={drafts} />{tray}</div>;
  if (tab === 'Follow-ups') return <FollowupVisits items={collectionFollowups} send={send} busy={busy} />;
  if (tab === 'Messages') return <Inbox model={model} target={target} send={send} busy={busy} t={t}
    select={(id, unread) => { change('Messages', id); if (unread) void send('thread-read', { id }); }} />;
  if (tab === 'Units') return <Panel title={t('Units in your work list')}>
    <Table labels={[t('Unit'), t('Type')]} title={t('Units')} empty={t('No units assigned.')} rows={model.units.map(row => [row.id, unitName(row), row.type || '—'])} />
  </Panel>;
  return <div className="stack">
    {!drafts.online && <p className="pilot-info" role="status">{t('You’re offline. Save a draft on this device and submit it after reconnecting.')}</p>}
    {tab === 'Today' && <Panel title={t('Today on site')} subtitle={t('Field tasks and local draft status; no financial approvals are available here.')}>
      <div className="analytics-work-summary ops-caretaker-summary">
        <button type="button" onClick={() => change('Repairs')}><strong>{openRepairs.length}</strong><span>{t('Assigned repairs')}</span><small>{t('Open work')}</small></button>
        <button type="button" onClick={() => go({ view: 'checklists', scope: model.id })}><strong>{dueChecks.length}</strong><span>{t('Checklists due')}</span><small>{t('Due or returned')}</small></button>
        <button type="button" onClick={() => go({ view: 'readings', scope: model.id })}><strong>{readingFollowups.length}</strong><span>{t('Meter readings')}</span><small>{t('Awaiting review or correction')}</small></button>
        <button type="button" onClick={() => change('Follow-ups')}><strong>{collectionFollowups.length}</strong><span>{t('Collection follow-ups')}</span><small>{t('Assigned promises')}</small></button>
        <button type="button" onClick={() => change('Expenses')}><strong>{pendingExpenses.length}</strong><span>{t('Spending requests')}</span><small>{t('Review or invoice follow-up')}</small></button>
        <button type="button" onClick={() => change('Messages')}><strong>{unreadThreads.length}</strong><span>{t('Unread messages')}</span><small>{t('Team inbox')}</small></button>
        <div><strong>{drafts.rows.length}</strong><span>{t('Local drafts')}</span><small>{drafts.online ? t('Submit when ready') : t('Waiting for a connection')}</small></div>
      </div>
      <div className="inline"><Tag>{t('Units')} · {model.units.length}</Tag></div>
      <div className="inline ops-tenant-actions">
        <Button tone="primary" icon="wrench" onClick={()=>change('Repairs','new-repair')}>{t('Request a repair')}</Button>
        <Button icon="receipt" onClick={()=>change('Expenses','new-spending')}>{t('Request spending approval')}</Button>
        <Button icon="buildings" onClick={()=>change('Units')}>{t('Units')}</Button>
      </div>
    </Panel>}
    <Repairs model={model} send={send} busy={busy} target={target} t={t} drafts={drafts} />
    {tray}
  </div>;
}
