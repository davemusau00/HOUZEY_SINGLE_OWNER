import { dueState, paymentProgress } from '../../shared/due-intelligence.mjs';
import { dayLabel, kes } from '../lib/format.mjs';
import './due-intelligence.css';

const defaultText = value => value;

export function DueDateLabel({ bill, asOf, t = defaultText }) {
  const state = dueState({ due: bill.due, issued: bill.issued, asOf, balance: bill.balance });
  const partial = bill.verifiedApplied > 0 && bill.verifiedApplied < bill.amount;
  const prefix = partial ? t('Partially paid') + ' · ' : '';
  if (bill.balance === 0 && (bill.verifiedApplied ?? 0) < bill.amount) {
    return <span className="due-state due-state--adjusted">{t('No amount currently due; an adjustment or credit may apply.')}</span>;
  }
  if (state.id === 'settled') return <span className="due-state due-state--settled">{t('Paid through verified allocation')}</span>;
  if (state.id === 'unknown') return <span className="due-state due-state--unknown">{prefix}{t('Due date or balance unavailable')}</span>;
  if (state.days < 0) return <span className="due-state due-state--overdue">{prefix}{t('Overdue')} · {Math.abs(state.days)} {t('days')}</span>;
  if (state.days === 0) return <span className="due-state due-state--today">{prefix}{t('Due today')}</span>;
  if (state.days <= 7) return <span className="due-state due-state--today">{prefix}{state.days} {t('days left')} · {t('Due soon')}</span>;
  return <span className="due-state due-state--upcoming">{prefix}{state.days} {t('days until due')}</span>;
}

export function CollectionProgress({ issuedAmount, verifiedApplied, t = defaultText }) {
  const progress = paymentProgress(issuedAmount, verifiedApplied);
  if (progress === null) return <p className="muted" role="status">{t('Verified payment progress is unavailable.')}</p>;
  const value = Math.round(progress * 100);
  return <div className="due-progress">
    <div className="due-progress-heading"><span>{t('Verified payment applied')}</span><strong>{kes(verifiedApplied)} / {kes(issuedAmount)}</strong></div>
    <progress max="100" value={value} aria-label={t('Verified payment applied') + ': ' + value + '%'} />
    <small>{value}% {t('of this bill covered by verified receipts')}</small>
  </div>;
}

export function DueCountdownBar({ bill, asOf, t = defaultText }) {
  const state = dueState({ due: bill.due, issued: bill.issued, asOf, balance: bill.balance });
  if (state.elapsed === null) return <p className="muted">{t('Time to due date is unavailable.')}</p>;
  return <div className="due-progress due-time">
    <div className="due-progress-heading"><span>{t('Time elapsed in billing period')}</span><strong>{Math.round(state.elapsed * 100)}%</strong></div>
    <progress max="100" value={Math.round(state.elapsed * 100)} aria-label={t('Time elapsed in billing period')} />
    <small>{t('Issued')} {dayLabel(bill.issued)} · {t('Due')} {dayLabel(bill.due)}</small>
  </div>;
}

export function BillStatusCard({ bill, asOf, t = defaultText }) {
  return <article className="due-bill-card">
    <header><div><strong>{bill.id}</strong><small>{t('Due date')}: {dayLabel(bill.due)}</small></div>
      <DueDateLabel bill={bill} asOf={asOf} t={t} />
    </header>
    <dl><div><dt>{t('Bill amount')}</dt><dd>{kes(bill.amount)}</dd></div>
      <div><dt>{t('Current balance')}</dt><dd>{kes(bill.balance)}</dd></div></dl>
    {bill.disputed > 0 && <p className="due-disputed"><strong>{t('Disputed amount')}</strong> · {kes(bill.disputed)}</p>}
    <CollectionProgress issuedAmount={bill.amount} verifiedApplied={bill.verifiedApplied} t={t} />
    <DueCountdownBar bill={bill} asOf={asOf} t={t} />
  </article>;
}

export function OutstandingBillList({ bills, asOf, t = defaultText }) {
  if (!bills?.length) return null;
  return <details className="due-outstanding-list">
    <summary>{t('Other outstanding bills')} · {bills.length}</summary>
    <div className="due-outstanding-list__items">
      {bills.map(bill => <BillStatusCard key={bill.id} bill={bill} asOf={asOf} t={t} />)}
    </div>
  </details>;
}

export function FinancialStateLegend({ t = defaultText }) {
  return <details className="financial-state-legend">
    <summary>{t('How to read these payment states')}</summary>
    <ul>
      <li><strong>{t('Verified payment')}</strong> — {t('a receipt allocated to this bill after review.')}</li>
      <li><strong>{t('Pending')}</strong> — {t('a reported payment claim awaiting review; it does not reduce your balance.')}</li>
      <li><strong>{t('Disputed')}</strong> — {t('an amount under review; it remains separate from verified payments.')}</li>
      <li><strong>{t('Adjustment or credit')}</strong> — {t('a reviewed balance change that is not a payment.')}</li>
    </ul>
  </details>;
}
