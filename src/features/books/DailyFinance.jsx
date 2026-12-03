import { useState } from 'react';
import { Button, Tag } from '../../components.jsx';
import { dayLabel, kes } from '../../lib/format.mjs';
import { downloadCSV } from '../../lib/download.mjs';
import { minorFromInput, todayInKenya } from '../../../shared/operations.mjs';
import { Amount, CommandForm, Field, Note, Panel, Reveal, Select, Table } from '../operations/forms.jsx';
import { EvidenceLink } from './BookForms.jsx';
import { readCSVFile } from './files.mjs';

const openingColumns = ['tenancy_id', 'bill_reference', 'issued_date', 'due_date', 'rent_arrears_minor', 'utility_arrears_minor',
  'deposit_held_minor', 'credit_held_minor', 'evidence_reference'];
const accountColumns = ['account_alias', 'value_date', 'transaction_key', 'reference', 'event_type', 'currency', 'amount_minor', 'transfer_id'];

export function ImportOpening({ book, busy, send }) {
  const draft = book.openingDraft;
  const returned = book.openingReview?.decision === 'return';
  const maker = book.role !== 'reviewer';
  return <Panel title="First-month opening balances" id="pilot-opening" subtitle="Bring in cash, arrears, deposits and credits as of the day before this month starts.">
    {returned && <p className="pilot-info">Returned for correction · {book.openingReview.reason}</p>}
    {maker && <Reveal label={draft ? 'Replace the draft' : 'Import opening balances'}>
      <div className="inline"><Button icon="download" onClick={() => downloadCSV('opening-balances.csv', openingColumns, [])}>CSV template</Button>
        {book.openingRegister.length > 0 && <Button tone="ghost" icon="download" onClick={() => downloadCSV('opening-tenancy-ids.csv',
          ['Tenancy ID', 'Unit', 'Tenant', 'Collection reference'], book.openingRegister.map(row => [row.tenancy, [row.block, row.code].filter(Boolean).join(' / '), row.name, row.reference]))}>Tenancy IDs</Button>}</div>
      <CommandForm label="Submit draft for review" busy={busy} amounts={['bank', 'paybill', 'waterHeld', 'feeOutstanding']}
        read={async (input, form) => ({ ...input, ...await readCSVFile(form.get('file')) })} run={input => send('stage-opening', input)}>
        <div className="pilot-form-grid">
          <Field type="file" name="file" label="Opening register CSV" accept=".csv,text/csv" />
          <Field name="source" label="Source statement or handover reference" maxLength={128} />
          <Amount name="bank" label="Opening bank cash (KSh)" value={0} />
          <Amount name="paybill" label="Opening PayBill cash (KSh)" value={0} />
          <Amount name="waterHeld" label="Utility cash held (KSh)" value={0} />
          {book.config.mode === 'agency_managed' ? <Amount name="feeOutstanding" label="Unpaid agency fees (KSh)" value={0} />
            : <input type="hidden" name="feeOutstanding" value="0" />}
        </div>
      </CommandForm>
    </Reveal>}
    {draft && <>
      <p><Tag tone="amber">Awaiting independent review</Tag></p>
      <EvidenceLink book={book} file={draft.file}>{draft.file.name}</EvidenceLink>
      <p>{draft.file.source}</p>
      <div className="pilot-info">Bank {kes(draft.balances.cash.bank)} · PayBill {kes(draft.balances.cash.paybill)} · Owner cash {kes(draft.balances.available)}</div>
      <Table title="Prior unpaid bills" labels={['Bill', 'Tenant', 'Due', 'Rent', 'Utilities', 'Evidence']} rows={draft.balances.arrears.map(row =>
        [row.id, row.id, row.name, dayLabel(row.due), kes(row.rent), kes(row.water), row.evidence])} />
      <Table title="Deposits and credit held" labels={['Tenant', 'Deposit', 'Credit', 'Evidence']} rows={draft.balances.holds.map(row =>
        [row.tenancy, row.name, kes(row.deposit), kes(row.credit), row.evidence])} />
      {book.canReviewOpening ? <CommandForm label="Save opening balance decision" busy={busy} run={input => send('review-opening', {
        ...input, confirm: input.confirm === 'yes', digest: draft.file.hash,
      })}>
        <Select name="decision" label="Opening balance decision" items={[[ 'approve', 'Approve starting balances'], ['return', 'Return for changes']]} />
        <Note name="reason" label="Review note" maxLength={350} />
        <label className="pilot-check"><input type="checkbox" name="confirm" value="yes" />I checked the source, protected balances and prior bills.</label>
      </CommandForm> : <p className="muted">A separate finance or operator account can review this draft.</p>}
    </>}
  </Panel>;
}

export function ReceivingSetup({ book, busy, send }) {
  if (book.role !== 'owner' || book.config.mode !== 'owner_managed' || book.accountPlan || book.openingDraft ||
      Object.keys(book.statements).length > 0 || ['review', 'closed'].includes(book.stage)) return null;
  return <Reveal label="Use separate receiving accounts" id="pilot-receiving-setup">
    <p className="muted">Select each account that produces its own statement. Two PayBills that settle into the same bank account use one receiving account.</p>
    <CommandForm label="Fix receiving plan for this month" busy={busy}
      read={(_input, form) => ({ confirm: form.has('confirm'), accounts: form.getAll('selected').map(id => {
        const opening = minorFromInput(form.get('opening-' + id));
        if (opening == null) throw new Error('Enter the approved opening balance for every selected account.');
        return { id, rail: form.get('rail-' + id), opening };
      }) })} run={input => send('configure-receiving-accounts', input)}>
      <p>Approved totals · Bank {kes(book.opening?.cash.bank ?? 0)} · PayBill clearing {kes(book.opening?.cash.paybill ?? 0)}</p>
      {book.receivingChoices.map(row => <fieldset className="ops-check-items" key={row.id}>
        <legend>{row.label} · {row.holder}</legend>
        <div className="pilot-form-grid">
          <label className="pilot-check"><input type="checkbox" name="selected" value={row.id} />Include account</label>
          <Select name={'rail-' + row.id} label="Account type" items={[[ 'bank', 'Bank'], ['paybill', 'PayBill clearing']]}
            defaultValue={row.defaultRail} placeholder={null} disabled={['bank', 'paybill'].includes(row.id)} />
          <Amount label="Approved opening (KSh)" name={'opening-' + row.id} value={0} />
        </div>
      </fieldset>)}
      <label className="pilot-check"><input type="checkbox" name="confirm" required />I selected one entry per real statement account.</label>
    </CommandForm>
  </Reveal>;
}

function AccountEvidence({ book, account, busy, send }) {
  const [type, setType] = useState('credit');
  const file = book.accountStatements[account.id];
  const types = [
    ['credit', 'Rent credit'], ...(account.rail === 'bank' ? [['deposit_credit', 'Deposit credit'], ['deposit_refund_debit', 'Deposit refund'], ['repair_debit', 'Repair payment'],
      ['settlement_credit', 'PayBill settlement into bank']] : [['settlement_debit', 'PayBill settlement out']]),
    ['reversal_debit', 'Payment reversal'], ['transfer_credit', 'Internal transfer in'], ['transfer_debit', 'Internal transfer out'],
    ['external_credit', 'Non-rental funds in'], ['external_debit', 'Non-rental funds returned'], ['bank_fee_debit', 'Bank fee'],
  ];
  return <Reveal label={account.label + ' · ' + (file ? 'Statement staged' : 'Awaiting statement')}>
    <p>CSV account alias <strong>{account.alias}</strong> · Approved opening {kes(account.opening)}</p>
    {file && <EvidenceLink book={book} file={file}>{file.name}</EvidenceLink>}
    <Button className="pilot-copy" icon="download" onClick={() => downloadCSV(account.alias + '-statement.csv', accountColumns, [])}>
      Statement CSV template
    </Button>
    <Reveal label="Upload an account statement"><CommandForm label="Stage account statement" busy={busy} amounts={['closing']}
      run={input => send('account-statement', { ...input, account: account.id })}
      read={async (input, form) => ({ ...input, ...await readCSVFile(form.get('file')) })}>
      <div className="pilot-form-grid">
        <Field name="file" label="Account statement CSV" type="file" accept=".csv,text/csv" />
        <Field name="source" label="External statement reference" maxLength={128} />
        <Amount name="closing" label="Closing balance (KSh)" value={file?.closing} />
      </div>
    </CommandForm></Reveal>
    <Reveal label="Transcribe one movement"><CommandForm label="Stage movement" busy={busy} amounts={['amount', 'closing']}
      run={input => send('account-entry', { ...input, account: account.id, confirm: input.confirm === 'yes',
        amount: input.type.endsWith('_debit') ? -input.amount : input.amount })}>
      <div className="pilot-form-grid">
        <Select name="type" label="Movement" items={types} value={type} placeholder={null} onChange={event => setType(event.target.value)} />
        <Field name="key" label="Transaction key" maxLength={80} />
        <Field name="reference" label="External account reference" maxLength={128} required={type !== 'credit'} />
        <Field name="date" type="date" label="Value date" min={book.config.start} max={book.config.cutoff} />
        {(/^(settlement_|transfer_)/.test(type) || type === 'reversal_debit') && <Field name="original" label={type === 'reversal_debit' ? 'Original transaction key' : 'Paired transfer ID'} maxLength={80} />}
        <Amount label="Amount (KSh)" />
        <Field name="source" label="Official statement or evidence reference" maxLength={128} />
        <Amount name="closing" label="Closing balance (KSh)" value={file?.closing} />
      </div>
      <label className="pilot-check"><input type="checkbox" name="confirm" value="yes" required />I checked the actual movement and closing balance.</label>
    </CommandForm></Reveal>
  </Reveal>;
}

export function ReceivingStatements({ book, busy, send }) {
  return <div className="stack">
    <Table title="Receiving accounts at cutoff" labels={['Account', 'Holder', 'Opening', 'Ledger', 'Statement', 'Difference']}
      rows={(book.proof.receivingAccounts ?? []).map(row => [row.id, row.label, row.holder, kes(row.opening), kes(row.ledger), kes(row.closing), kes(row.difference)])} />
    {book.stage === 'issued' && book.role !== 'reviewer' && book.accountPlan.map(account =>
      <AccountEvidence key={account.id + ':' + (book.accountStatements[account.id]?.id ?? 'empty')} book={book} account={account} busy={busy} send={send} />)}
  </div>;
}

function Allocate({ movement, entry, remaining, book, busy, send }) {
  const [parts, setParts] = useState(1);
  const chosen = book.paymentTargets.find(row => row.references.includes(movement.reference.toUpperCase()));
  const destinations = book.destinations.filter(row => row.active && (!movement.sourceAccount || movement.sourceAccount === row.accountId));
  return <CommandForm label={entry ? 'Allocate verified funds' : 'Verify receipt of funds'} busy={busy}
    read={(input, form) => ({
      rail: movement.rail, key: movement.key, note: input.note, confirm: form.has('confirm'), channel: entry?.destination?.channelId ?? input.channel,
      parts: Array.from({ length: parts }, (_, index) => {
        const tenancy = form.get('tenancy-' + index);
        if (!tenancy) return null;
        const amount = minorFromInput(form.get('amount-' + index));
        if (amount == null) throw new Error('Enter an allocation amount in KSh.');
        return { tenancy, amount };
      }).filter(Boolean),
    })} run={input => send('verify-payment', input)}>
    {!entry && destinations.length > 0 && <Select name="channel" label="Confirmed PayBill used" required={false}
      placeholder="Leave unspecified or direct bank" items={destinations.map(row => [row.id, row.label + ' · ' + row.paybill])} />}
    {Array.from({ length: parts }, (_, i) => <div className="pilot-form-grid" key={i}>
      <Select label={parts === 1 ? 'Tenancy' : 'Tenancy ' + (i + 1)} name={'tenancy-' + i} items={book.paymentTargets.map(row =>
        [row.tenancy, row.name + ' · ' + [row.block, row.code].filter(Boolean).join(' / ')])}
        required={false} placeholder="Hold until the tenancy is verified" defaultValue={i === 0 ? chosen?.tenancy : undefined} />
      <Amount name={'amount-' + i} label={parts === 1 ? 'Amount to allocate (KSh)' : 'Allocation ' + (i + 1) + ' (KSh)'}
        value={i === 0 ? remaining : undefined} required={false} />
    </div>)}
    <div className="inline">{parts < 12 && <Button icon="plus" tone="ghost" onClick={() => setParts(n => n + 1)}>Split across tenancies</Button>}
      {parts > 1 && <Button tone="ghost" onClick={() => setParts(n => n - 1)}>Remove last allocation</Button>}</div>
    <Note label="Verification source and allocation reason" maxLength={300} />
    <label className="pilot-check"><input name="confirm" type="checkbox" required />I confirmed this credit against the receiving account’s own records.</label>
  </CommandForm>;
}

export function DailyPayments({ book, busy, send, help }) {
  const [query, setQuery] = useState('');
  const entries = new Map((book.daily ?? []).map(row => [row.movement.rail + ':' + row.movement.key, row]));
  const movements = new Map(Object.values(book.statements).flatMap(file => file.rows).filter(row => ['credit', 'deposit_credit'].includes(row.type))
    .map(row => [row.rail + ':' + row.key, row]));
  for (const [key, entry] of entries) movements.set(key, entry.movement);
  const shown = [...movements].filter(([, row]) => [row.externalKey ?? row.key, row.reference, row.date].some(value =>
    value?.toLowerCase().includes(query.toLowerCase().trim()))).sort((a, b) => b[1].date.localeCompare(a[1].date));
  const editable = book.stage === 'issued' && book.role !== 'reviewer';
  return <Panel title="Verify and allocate payments" id="pilot-daily-payments"
    action={<Button tone="ghost" icon="help" onClick={() => help('verify-daily-payment', 'daily-payments')}>Verification guide</Button>}
    subtitle="Only verified credits affect the tenant’s current balance. Any amount without a verified allocation stays in suspense.">
    {shown.length > 0 || query ? <Field label="Find a payment" type="search" value={query} onChange={event => setQuery(event.target.value)} required={false} /> : null}
    {shown.map(([key, movement]) => {
      const entry = entries.get(key);
      const remaining = entry ? entry.parts.find(row => !row.tenancy)?.amount ?? 0 : movement.amount;
      const label = entry ? remaining > 0 ? 'Held for allocation' : 'Receipt issued' : 'Evidence staged';
      return <details className="pilot-disclosure ops-record" key={key}>
        <summary><span><strong>{movement.externalKey ?? movement.key}</strong> · {dayLabel(movement.date)} · {kes(movement.amount)}</span>
          <Tag tone={entry && remaining === 0 ? 'green' : 'amber'}>{label}</Tag></summary>
        <div className="stack-tight">
          <p>{book.accountPlan?.find(account => account.id === movement.sourceAccount)?.label ?? (movement.rail === 'bank' ? 'Bank' : 'PayBill')}
            {movement.reference && ' · ' + movement.reference} · <EvidenceLink book={book} file={movement.evidence ?? movement.sourceEvidence ??
              book.statements[movement.rail]}>Source</EvidenceLink></p>
          {entry && <ul>{entry.parts.map(part => <li key={part.id}>{part.snapshot?.tenant ?? 'Unallocated'} · {kes(part.amount)}
            {part.documentNumber && ' · ' + part.documentNumber}</li>)}</ul>}
          {editable && remaining > 0 && <Allocate key={entry?.parts.at(-1)?.id ?? key} movement={movement} entry={entry}
            remaining={remaining} book={book} busy={busy} send={send} />}
        </div>
      </details>;
    })}
    {!shown.length && <p className="muted">{query ? 'No movements match the search.' : 'Stage evidence from the account statement to start verifying payments.'}</p>}
  </Panel>;
}

export function ReversalReview({ book, busy, send }) {
  const requests = book.reversalReviews;
  const debits = Object.values(book.statements).flatMap(file => file.rows).filter(row => row.type === 'reversal_debit');
  const maker = ['owner', 'maker'].includes(book.role);
  if (!requests.length && !debits.length) return null;
  return <Panel title="Payment corrections" id="pilot-reversals" subtitle="An external debit can reverse all or part of a receipt after a separate review.">
    {book.stage === 'issued' && maker && debits.filter(row => !requests.some(item => item.movement.key === row.key &&
      item.movement.rail === row.rail && ['review', 'approved'].includes(item.status))).map(row => {
      const eligible = [...book.verified.receipts, ...(book.opening?.reversible ?? [])].filter(receipt => receipt.rail === row.rail &&
        (receipt.key === row.transfer || receipt.groupKey === row.transfer) && !receipt.reversed && (receipt.receiptNumber || receipt.id));
      return <Reveal key={row.rail + ':' + row.key} label={(row.externalKey ?? row.key) + ' · ' + kes(-row.amount)}>
        <p>{dayLabel(row.date)} · {row.reference}</p>
        <CommandForm label="Request reversal review" busy={busy} run={input => send('request-reversal', { ...input, key: row.key, rail: row.rail })}>
          {eligible.length > 0 && <Select name="receipt" label="Receipt to reverse" required={false} placeholder="Use the original transaction"
            items={eligible.map(item => [item.receiptNumber ?? item.id, (item.receiptNumber ?? item.id) + ' · ' + kes(item.amount)])} />}
          <Note label="External evidence and reason" maxLength={320} />
        </CommandForm>
      </Reveal>;
    })}
    {requests.map(row => <Reveal key={row.id} label={(row.movement.externalKey ?? row.movement.key) + ' · ' + { review: 'Awaiting review', returned: 'Returned', approved: 'Posted' }[row.status]}>
      <p>{kes(-row.movement.amount)} · {row.note}</p>
      {row.review && <p>{row.review}</p>}
      {book.stage === 'issued' && row.canReview && <CommandForm label="Save correction decision" busy={busy}
        run={input => send('review-reversal', { ...input, id: row.id, confirm: input.confirm === 'yes' })}>
        <Select name="decision" label="Decision" items={[[ 'approve', 'Approve correction'], ['return', 'Return for changes']]} />
        <Note label="Review note" maxLength={320} />
        <label className="pilot-check"><input name="confirm" type="checkbox" value="yes" />I verified the external debit and the receipt it reverses.</label>
      </CommandForm>}
    </Reveal>)}
  </Panel>;
}

export function BillAdjustments({ book, busy, send, help }) {
  const requests = book.adjustmentReviews;
  const editable = book.stage === 'issued';
  if (!requests.length && !editable) return null;
  const bills = new Map([...(book.verified.outstandingBills ?? []), ...book.verified.bills].map(row => [row.id, row]));
  const today = todayInKenya();
  const date = today < book.config.cutoff ? today : book.config.cutoff;
  return <Panel title="Bill adjustments" id="pilot-bill-adjustments" subtitle="Approve a charge correction with a separate reviewer."
    action={<Button tone="ghost" icon="help" onClick={() => help('adjust-bill', 'bill-adjustments')}>Adjustment guide</Button>}>
    {editable && book.role !== 'reviewer' && bills.size > 0 && <Reveal label="Propose a bill adjustment">
      <CommandForm label="Send adjustment for review" busy={busy} amounts={['amount']} run={input => send('request-adjustment', input)}>
        <Select name="bill" label="Issued bill" items={[...bills.values()].map(row => [row.id, row.id + ' · ' + row.name])} />
        <div className="pilot-form-grid">
          <Select name="component" label="Charge" items={[[ 'rent', 'Rent' ], [ 'water', 'Utilities' ]]} />
          <Select name="direction" label="Adjustment" items={[[ 'credit', 'Reduce the charge' ], [ 'debit', 'Increase the charge' ]]} />
          <Amount label="Adjustment (KSh)" />
          <Field type="date" name="date" label="Accounting date" min={book.config.start} max={date} defaultValue={date >= book.config.start ? date : ''} />
        </div>
        <Note label="Accounting reason and evidence" maxLength={320} />
      </CommandForm>
    </Reveal>}
    {requests.map(row => <Reveal key={row.id} label={row.bill + ' · ' + kes(row.amount) + ' · ' + { review: 'Awaiting review', returned: 'Returned', approved: 'Posted' }[row.status]}>
      <p className="wrap-anywhere">{row.note}</p>
      {row.review && <p>{row.number ? row.number + ' · ' : ''}{row.review.note}</p>}
      {editable && row.canReview && <CommandForm label="Save adjustment decision" busy={busy}
        run={input => send('review-adjustment', { ...input, id: row.id, confirm: input.confirm === 'yes' })}>
        <Select name="decision" label="Decision" items={[[ 'approve', 'Approve adjustment' ], [ 'return', 'Return for changes' ]]} />
        <Note label="Review note" maxLength={320} />
        <label className="pilot-check"><input name="confirm" type="checkbox" value="yes" />I checked the basis and remaining balance for this charge.</label>
      </CommandForm>}
    </Reveal>)}
  </Panel>;
}
