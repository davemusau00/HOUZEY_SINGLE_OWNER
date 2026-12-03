import { useState } from 'react';
import { remittable } from '../../../shared/finance.mjs';
import { Button, Icon, SectionHeading, Tag } from '../../components.jsx';
import { dayLabel, kes, operatorName, periodLabel } from '../../lib/format.mjs';
import { AssignmentForm, ConfirmAction, EvidenceLink, Field, RemittanceForm, UploadForm } from './BookForms.jsx';
import { HeldFunds, StatementTranscription } from './Transactions.jsx';
import { exportJournal } from './files.mjs';
import { ReceiptActions } from '../documents.jsx';
import { BillAdjustments, DailyPayments, ImportOpening, ReceivingSetup, ReceivingStatements, ReversalReview } from './DailyFinance.jsx';

const stages = ['Setup', 'Issue bills', 'Reconcile', 'Approve close'];
const phase = { setup: 0, rent_review: 1, issued: 2, review: 3, closed: 4 };
const unitName = record => [record.block, record.code ?? record.unit].filter(Boolean).join(' / ');

function Progress({ stage }) {
  return <ol className="pilot-steps" aria-label="Month-end progress">
    {stages.map((label, index) => <li key={label} className={index === phase[stage] ? 'pilot-step-current' : ''} aria-current={index === phase[stage] ? 'step' : undefined}>
      <span aria-label={index < phase[stage] ? 'Completed' : undefined}>{index < phase[stage] ? <Icon name="check" size={15} /> : index + 1}</span>{label}
    </li>)}
  </ol>;
}

function Amounts({ rows }) {
  return <dl className="pilot-amounts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="money">{typeof value === 'number' ? kes(value) : value}</dd></div>)}</dl>;
}

function FlowTable({ headers, children, title }) {
  return <div className="pilot-table-wrap" role="region" aria-label={title} tabIndex={0}>
    <table className="pilot-table"><thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{children}</tbody></table>
  </div>;
}

function RentRoll({ book }) {
  const file = book.rentFile;
  return <>
    <EvidenceLink book={book} file={file}>Original rent-roll CSV</EvidenceLink>
    {file.source && <p className="muted">{file.source}</p>}
    <FlowTable headers={['Unit', 'Tenant', 'Reference', 'Rent', 'Utilities', 'Status and calculation']} title="Staged rent roll">
      {file.rows.map(row => <tr key={row.line}><th scope="row">{unitName(row)}</th><td>{row.name ?? '—'}</td><td>{row.reference ?? '—'}</td>
        <td>{kes(row.rent)}</td><td>{row.water == null ? '—' : kes(row.water)}</td><td>{row.billingDetail ?? (row.status === 'occupied' ? 'Occupied' : 'Vacant')}</td></tr>)}
    </FlowTable>
  </>;
}

function AccountSummary({ book }) {
  const { cash } = book.proof;
  const { totals } = book.verified;
  return <>
    <div className="pilot-metrics">
      {[
        ['Rent and utilities billed', totals.billed], ['Balance due (verified)', totals.due],
        ['Protected cash', totals.protected], [book.config.mode === 'agency_managed' ? 'Verified owner payable' : 'Verified rental cash', totals.available],
      ].map(([label, value]) => <div className="pilot-metric" key={label}><span>{label}</span><strong>{kes(value)}</strong></div>)}
    </div>
    {!book.accountPlan && <FlowTable title="Account reconciliation" headers={['Account', ...(book.opening ? ['Approved opening'] : []), 'Ledger at cutoff', 'Statement at cutoff', 'Difference', 'Source']}>
      {cash.map(row => <tr key={row.rail}><th scope="row">{row.rail === 'bank' ? 'Bank' : 'PayBill'}</th>
        {book.opening && <td>{kes(book.opening.cash[row.rail])}</td>}
        <td>{kes(row.ledger)}</td><td>{kes(row.external)}</td><td><Tag tone={row.difference === 0 ? 'green' : row.difference == null ? 'neutral' : 'amber'}>{kes(row.difference)}</Tag></td>
        <td>{row.evidence ? <EvidenceLink book={book} file={{ id: row.evidence }}>CSV</EvidenceLink> : 'Pending'}</td></tr>)}
    </FlowTable>}
    {book.proof.remittances?.length > 0 && <FlowTable title="Owner remittances in this month" headers={['Bank transaction', 'Value date', 'Amount', 'Source']}>
      {book.proof.remittances.map(row => <tr key={row.key}><th scope="row">{row.key}</th><td>{dayLabel(row.date)}</td><td>{kes(row.amount)}</td>
        <td><EvidenceLink book={book} file={row.evidence}>Bank row {row.evidence.line}</EvidenceLink></td></tr>)}
    </FlowTable>}
  </>;
}

function ArrearsTable({ rows, title, link = false }) {
  if (!rows.length) return null;
  return <div className="stack-tight"><h3>{title}</h3>
    <FlowTable title={title} headers={['Bill', 'Unit', 'Original due date', 'Rent due', 'Utility due']}>
      {rows.map(row => <tr key={row.id} id={link ? 'pilot-bill-' + row.id : undefined} tabIndex={link ? -1 : undefined}><th scope="row">{row.id}{row.reversed && <Tag tone="amber">Reversed</Tag>}</th><td>{unitName(row)}</td><td>{dayLabel(row.due)}</td>
        <td>{kes(row.rent)}</td><td>{kes(row.water)}</td></tr>)}
    </FlowTable>
  </div>;
}

function OpeningBalances({ book, open, help, busy }) {
  const { opening } = book;
  const { source, cash, holds, arrears, payouts } = opening;
  const deposits = holds.reduce((total, row) => total + row.deposit, 0);
  const credits = holds.reduce((total, row) => total + row.credit, 0);
  const due = arrears.reduce((total, row) => total + row.rent + row.water, 0);
  return <section className="card card-pad stack" id="pilot-opening" tabIndex={-1}>
    <div className="pilot-section-heading">
      <SectionHeading title="Opening balances" subtitle={periodLabel(source.period) + ' · ' + source.statementId} />
      {source.kind === 'migration' ? <EvidenceLink book={book} file={{ id: source.evidenceId }}>Opening register CSV</EvidenceLink> :
        <Button tone="ghost" icon="left" disabled={busy} onClick={() => open(source.bookId)}>Open prior book</Button>}
      <Button tone="ghost" icon="help" onClick={() => help(source.kind === 'migration' ? 'import-opening' : 'start-next-month', 'opening')}>Opening balance guide</Button>
    </div>
    <div className="pilot-two">
      <Amounts rows={[[ 'Bank cash', cash.bank], ['PayBill cash', cash.paybill], ['Prior bills due', due],
        [book.config.mode === 'agency_managed' ? 'Owner payable' : 'Cleared rental cash', opening.available]]} />
      <Amounts rows={[[ 'Refundable deposits', deposits], ['Tenant credits', credits], ['Earmarked utility cash', opening.waterHeld],
        ['Unpaid agency fees', opening.feeOutstanding]]} />
    </div>
    <ArrearsTable rows={arrears} title="Prior bills carried forward" />
    {holds.length > 0 && <FlowTable title="Protected balances by tenancy" headers={['Tenancy', 'Unit', 'Deposit held', 'Credit held']}>
      {holds.map(row => <tr key={row.tenancy}><th scope="row">{row.reference} · {row.name}</th><td>{unitName(row)}</td>
        <td>{kes(row.deposit)}</td><td>{kes(row.credit)}</td></tr>)}
    </FlowTable>}
    {payouts.length > 0 && <div className="stack-tight">
      <h3>Confirmed debits to match by value date</h3>
      {payouts.map(row => <div className="pilot-between" key={row.key}><span>{dayLabel(row.date)} · {row.key} · {kes(row.amount)}</span>
        <EvidenceLink book={{ id: row.bookId }} file={row.evidence}>Original bank evidence</EvidenceLink></div>)}
    </div>}
    <details className="pilot-disclosure"><summary>Approval digest</summary><code className="wrap-anywhere">{source.digest}</code></details>
  </section>;
}

function NextMonth({ book, open, busy, send, help }) {
  const period = book.config.next.slice(0, 7);
  if (!book.successor && !period.startsWith('20')) return null;
  return <section className="card card-pad stack" id="pilot-next-month" tabIndex={-1}>
    <div className="pilot-section-heading">
      <SectionHeading title="Next reporting month" subtitle={periodLabel(period) + ' · Opening balances come from ' + book.close.statementId} />
      <Button tone="ghost" icon="help" onClick={() => help('start-next-month', 'next-month')}>Rollover guide</Button>
    </div>
    {book.successor ? <Button className="pilot-copy" icon="right" disabled={busy} onClick={() => open(book.successor.id)}>Open {periodLabel(period)}</Button>
      : book.role === 'owner' ? <ConfirmAction label="Start next month" detail={book.config.mode === 'agency_managed'
        ? 'I reviewed the posted close and the finance reviewers whose book access will carry forward.'
        : 'I reviewed the closing balances that will open the next book.'} icon="calendar" busy={busy}
        run={() => send('start-next-month', { confirm: true })} />
        : <p className="muted">The book operator opens this property’s next month.</p>}
  </section>;
}

function AuditTrail({ book }) {
  return <section className="card card-pad stack" id="pilot-evidence" tabIndex={-1}>
    <SectionHeading title="Evidence and activity" subtitle="Original uploads and the sequence of reviews and postings." />
    <ol className="pilot-audit">{book.audit.map(entry => <li key={entry.id} id={'pilot-evidence-' + entry.id} tabIndex={-1}>
      <div><strong>{entry.summary}</strong><small>{dayLabel(entry.at)} · Revision {entry.revision}{entry.byYou ? ' · You' : ''}</small></div>
      {entry.file && <EvidenceLink book={book} file={{ id: entry.id, name: entry.file }} />}
    </li>)}</ol>
  </section>;
}

function Reviewers({ book, send, account, busy }) {
  const [notice, setNotice] = useState('');
  if (book.config.mode !== 'agency_managed' || book.role !== 'owner') return null;
  return <details className="card card-pad pilot-disclosure" id="pilot-reviewers"><summary>Finance reviewer access</summary>
    <div className="stack-tight">
      <p className="muted">Use the account ID shown when your finance reviewer signs in. The reviewer also needs access to the Site.</p>
      {book.reviewers.map(id => <div className="pilot-between" key={id}><code>{id}</code>
        <Button onClick={() => send('remove-reviewer', { subject: id })} disabled={busy}>Remove reviewer</Button>
      </div>)}
      <form className="pilot-inline-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (await send('add-reviewer', { subject: new FormData(form).get('subject') })) form.reset();
      }}>
        <Field name="subject" label="Reviewer’s signed-in account ID" maxLength={180} />
        <Button type="submit" icon="users" disabled={busy}>Grant review access</Button>
      </form>
      <Button className="pilot-copy" icon="copy" onClick={async () => {
        try { await navigator.clipboard.writeText(account.id); setNotice('Your account ID was copied.'); }
        catch { setNotice(account.id); }
      }}>Copy my account ID</Button>
      {notice && <p role="status" className="wrap-anywhere">{notice}</p>}
    </div>
  </details>;
}

function FinancialDocuments({ book, print }) {
  if (!book.issued) return null;
  const closed = book.stage === 'closed';
  const { bills, receipts, outstandingBills } = book.verified;
  return <details className="card card-pad pilot-disclosure" id="pilot-documents" open={closed}>
    <summary>Bills and receipts</summary>
    <div className="stack">
      <FlowTable headers={['Bill', 'Unit', 'Due', 'Issued total', 'Balance due', 'Document']} title="Issued monthly bills">
        {bills.map(bill => <tr key={bill.id} id={'pilot-bill-' + bill.id} tabIndex={-1}><th scope="row">{bill.id}</th><td>{unitName(bill)}</td><td>{dayLabel(bill.due)}</td><td>{kes((bill.issuedRent ?? bill.rent) + (bill.issuedWater ?? bill.water))}</td>
          <td>{kes(bill.balance)}</td><td><Button icon="print" onClick={() => print({
            title: 'Rent bill', id: bill.id, date: bill.issueDate, unit: unitName(bill),
            property: book.config.property, issuer: book.config.operator,
            rows: [['Tenant', bill.name], ['Collection reference', bill.reference], ['Due date', bill.due], ['Residential rent', bill.issuedRent ?? bill.rent],
              ['Utilities', bill.issuedWater ?? bill.water], ...(bill.billingDetail ? [['Calculation', bill.billingDetail]] : []),
              ['Amount due when issued', (bill.issuedRent ?? bill.rent) + (bill.issuedWater ?? bill.water)]],
          })}>Print</Button></td></tr>)}
      </FlowTable>
      <ArrearsTable rows={(outstandingBills ?? []).filter(row => row.issueDate < book.config.start)} title="Earlier bills still due" link />
      {receipts.length > 0 && <FlowTable headers={['Receipt', 'Unit', 'Value date', 'Amount', 'Source', 'Document']} title="Verified receipts">
        {receipts.map(row => <tr key={row.id} id={'pilot-receipt-' + row.id} tabIndex={-1}><th scope="row">{row.id}{row.reversed ? <Tag tone="amber">Reversed</Tag> : row.reversedAmount > 0 && <Tag tone="amber">Partially reversed</Tag>}</th><td>{unitName(row)}</td><td>{dayLabel(row.date)}</td><td>{kes(row.amount)}</td>
          <td><EvidenceLink book={book} file={row.evidence}>Row {row.evidence.line}</EvidenceLink></td>
          <td><ReceiptActions propertyId={book.propertyId} bookId={book.id} receiptId={row.id} print={print} /></td></tr>)}
      </FlowTable>}
    </div>
  </details>;
}

function CloseSheet({ book, busy, send, print, canApprove, help }) {
  const { totals } = book.proof;
  const agency = book.config.mode === 'agency_managed';
  const approved = book.close;
  const heading = agency ? 'Owner statement' : 'Property close statement';
  const rows = [
    ['Verified receipts', totals.received], ['Rent collected', totals.rent], ['Approved paid repairs', totals.repairs],
    ...(agency ? [['Management fee accrued this month', totals.fee], ['Fee still payable', totals.feeOutstanding]] : []),
    ...(book.opening ? [['Rent and utility balance due', totals.due]] : []),
    ...(book.proof.remittances?.length ? [['Owner payouts recorded this month', book.proof.remittances.reduce((sum, row) => sum + row.amount, 0)]] : []),
    ['Refundable deposits held', totals.deposit], ['Tenant credit held', totals.credit], ['Earmarked utility cash', totals.waterHeld ?? totals.water],
    ['Cleared bank cash at cutoff', totals.bank], [agency ? 'Owner payable at cutoff' : 'Cleared rental cash after holds and repairs', totals.available],
  ];
  return <section className="card card-pad stack" id="pilot-close" tabIndex={-1}>
    <div className="pilot-section-heading">
      <SectionHeading title={approved ? heading : 'Close awaiting approval'}
        subtitle={approved ? approved.statementId + ' · Approved ' + dayLabel(approved.approvedAt) : 'The approval binds the reconciliation, source files and statement figures.'} />
      <Button tone="ghost" icon="help" onClick={() => help('approve-close', 'close')}>Close guide</Button>
    </div>
    <Amounts rows={rows} />
    {approved ? <div className="inline"><Button icon="print" tone="primary" onClick={() => print({
      title: heading, id: approved.statementId, date: book.config.cutoff,
      rows: [['Owner or beneficiary', book.config.owner], ['Mandate', book.config.mandate], ['Cutoff', book.config.cutoff], ['Approved on', dayLabel(approved.approvedAt)],
        ...(book.opening ? [['Prior approval', book.opening.source.statementId], ['Prior approval SHA-256', book.opening.source.digest]] : []), ...rows],
      sources: approved.snapshot.sources.map(file => [file.name, file.source]), digest: approved.digest,
    })}>Print statement</Button><Button icon="download" onClick={() => exportJournal(book)}>Download journal CSV</Button></div>
    : <div className="stack">
      {canApprove ? <ConfirmAction label="Approve and publish close" detail="I reviewed the external sources, cash balances, fees and costs." icon="approved"
        busy={busy} run={() => send('approve-close', { confirm: true, digest: book.candidate.digest })} />
        : <p role="status" className="pilot-info">An independent finance reviewer approves this agency close.</p>}
      <Button className="pilot-copy" icon="left" onClick={() => send('return-close')} disabled={busy}>Return to reconciliation</Button>
    </div>}
  </section>;
}

const blockerGuides = new Map([
  ['settlement-mismatch', { id: 'reconcile-paybill', label: 'Fix settlement mismatch' }],
  ['paybill-not-cleared', { id: 'reconcile-paybill', label: 'Check PayBill settlement' }],
  ['missing-statement', { id: 'import-statements', label: 'Statement import guide' }],
  ['payout-evidence', { id: 'start-next-month', label: 'Match the prior payout' }],
  ['payout-approval', { id: 'start-next-month', label: 'Check the opening payable' }],
]);

export default function BookView({ book, send, open, account, busy, help, procedures, stageRegister, openUnits, printDocument }) {
  const { config, stage, role, proof } = book;
  const maker = ['owner', 'maker'].includes(role);
  const canApprove = config.mode === 'owner_managed' ? role === 'owner' : role === 'reviewer';
  const isAgency = config.mode === 'agency_managed';
  const print = model => printDocument({ issuer: config.operator, property: config.property, ...model });
  return <>
    <div className="pilot-book-ui stack">
      <header className="pilot-book-head" id="pilot-book-header" tabIndex={-1}>
        <div><p className="pilot-kicker">{operatorName(config.mode)} · {periodLabel(config.period)}</p><h1>{config.property}</h1>
          <p>{config.operator} · Cutoff {dayLabel(config.cutoff)}</p></div>
        <div className="inline">
          <Tag tone={stage === 'closed' ? 'green' : 'blue'}>{role === 'reviewer' ? 'Finance reviewer' : role === 'maker' ? 'Finance preparer' : 'Book operator'}</Tag>
          {isAgency && role !== 'maker' && <Button tone="ghost" icon="document" onClick={procedures}>Procedures</Button>}
        </div>
      </header>
      <Progress stage={stage} />
      {book.opening && <OpeningBalances book={book} open={open} help={help} busy={busy} />}
      {!book.opening && !book.accountPlan && !book.issued && <ImportOpening book={book} busy={busy} send={send} />}
      <ReceivingSetup book={book} busy={busy} send={send} />
      {(stage === 'setup' || stage === 'rent_review') && <section className="card card-pad stack" id="pilot-rent-roll" tabIndex={-1}>
        <div className="pilot-section-heading"><SectionHeading title="Set up and issue rent" subtitle="Verify the leases cover the reporting month and review both accounts’ opening balances." />
          <Button tone="ghost" icon="help" onClick={() => help('issue-rent', 'rent-roll')}>Rent issue guide</Button></div>
        {maker && <UploadForm key={book.rentFile?.id ?? 'initial'} book={book} rail="rent-roll" file={book.rentFile} busy={busy} send={send} />}
        {maker && <div className="inline">
          {stageRegister && <Button icon="upload" disabled={busy} onClick={stageRegister}>{book.rentFile ? 'Refresh draft from register' : 'Stage from property register'}</Button>}
          {openUnits && <Button icon="buildings" tone="ghost" onClick={openUnits}>Open property register</Button>}
        </div>}
        {book.rentFile && <RentRoll book={book} />}
        {maker && stage === 'rent_review' && <details className="pilot-disclosure"><summary>Archive draft</summary>
          <ConfirmAction label="Archive unissued draft" detail="I understand the original file remains in evidence history." icon="document" busy={busy}
            run={() => send('archive-rent-roll', { confirm: true })} /></details>}
        {stage === 'rent_review' && (book.openingDraft || book.openingReview?.decision === 'return'
          ? <p className="pilot-info">Finish the opening balance review before issuing bills.</p> : canApprove
          ? <ConfirmAction label="Approve and issue bills" detail="I checked the rent roll, operator mandate and opening balances." icon="receipt" busy={busy} run={() => send('issue-bills', { confirm: true })} />
          : <p role="status" className="pilot-info">The draft is ready for the {isAgency ? 'independent finance reviewer' : 'property operator'} to issue bills.</p>)}
      </section>}
      {book.issued && <details className="card card-pad pilot-disclosure" id="pilot-rent-roll" tabIndex={-1}>
        <summary>Issued rent roll</summary><div className="stack-tight"><RentRoll book={book} /></div></details>}
      {proof && <section className="card card-pad stack" id="pilot-reconciliation" tabIndex={-1}>
        <div className="pilot-section-heading"><SectionHeading title="Reconciliation" subtitle={stage === 'closed' ? 'Approved position at the reporting cutoff.' : 'Working figures from the staged statements. The close records the verified position.'} />
          <Button tone="ghost" icon="help" onClick={() => help('import-statements', 'reconciliation')}>Statement guide</Button></div>
        {book.accountPlan && <ReceivingStatements book={book} busy={busy} send={send} />}
        {!book.accountPlan && stage === 'issued' && maker && <div className="pilot-two">
          {['paybill', 'bank'].map(rail => <UploadForm key={book.statements[rail]?.id ?? rail} rail={rail} book={book} file={book.statements[rail]} busy={busy} send={send} />)}
        </div>}
        {!book.accountPlan && stage === 'issued' && maker && <StatementTranscription book={book} busy={busy} send={send} />}
        <AccountSummary book={book} />
        {proof.blockers.length > 0 && <ul className="pilot-blockers">{proof.blockers.map((message, index) => {
          const guide = blockerGuides.get(book.blockerCodes?.[index]);
          return <li key={message}>{message} <button type="button" className="text-link pilot-blocker-help"
            onClick={() => help(guide?.id ?? 'resolve-reconciliation', 'reconciliation')}>{guide?.label ?? 'How to resolve this'}</button></li>;
        })}</ul>}
        {stage === 'issued' && maker && proof.issues.filter(issue => ['credit', 'deposit_credit', 'deposit_refund_debit'].includes(issue.type)).map(issue =>
          <AssignmentForm book={book} issue={issue} key={issue.rail + issue.key} busy={busy} send={send} />)}
        {stage === 'issued' && maker && !proof.blockers.length && <ConfirmAction label="Prepare reconciled close" icon="checklist" busy={busy}
          detail="I verified the statement balances, settlement evidence and the authority for the recorded expenses." run={() => send('prepare-close', { confirm: true })} />}
      </section>}
      {book.issued && stage !== 'closed' && <DailyPayments book={book} busy={busy} send={send} help={help} />}
      {book.issued && <ReversalReview book={book} busy={busy} send={send} />}
      {book.issued && <BillAdjustments book={book} busy={busy} send={send} help={help} />}
      {proof && <HeldFunds book={book} busy={busy} send={send} />}
      {(stage === 'review' || stage === 'closed') && <CloseSheet book={book} busy={busy} send={send} print={print} canApprove={canApprove} help={help} />}
      {stage === 'closed' && isAgency && <section className="card card-pad stack" id="pilot-remittance" tabIndex={-1}>
        <div className="pilot-section-heading"><SectionHeading title="Owner remittance" subtitle="Record the bank evidence after the payment is executed externally." />
          <Button tone="ghost" icon="help" onClick={() => help('confirm-payout', 'remittance')}>Remittance guide</Button></div>
        {book.payout ? <>
          <Amounts rows={[[dayLabel(book.payout.date) + ' · Confirmed externally', book.payout.amount], ['Bank balance at cutoff less this debit', book.payout.cashAfter]]} />
          <EvidenceLink book={book} file={book.payout.evidence}>Bank row {book.payout.evidence.line} · {book.payout.key}</EvidenceLink>
        </> : book.successor ? <p className="pilot-info">Stage the owner debit in its value-date month using the linked books.</p>
          : remittable(proof) > 0
            ? canApprove ? <RemittanceForm book={book} busy={busy} send={send} /> : <p className="pilot-info">Awaiting external confirmation by the finance reviewer.</p>
            : <p className="muted">{proof.pendingPayouts?.length ? 'The remaining owner payable is reserved for confirmed future debits.' : 'There is no amount due for remittance.'}</p>}
      </section>}
      {stage === 'closed' && <NextMonth book={book} open={open} busy={busy} send={send} help={help} />}
      <FinancialDocuments book={book} print={print} />
      <Reviewers book={book} send={send} busy={busy} account={account} />
      <AuditTrail book={book} />
    </div>
  </>;
}
