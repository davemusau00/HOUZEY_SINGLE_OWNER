import { useState } from 'react';
import { Button } from '../../components.jsx';
import { dayLabel, kes } from '../../lib/format.mjs';
import { Amount, CommandForm, Field, Reveal, Select, Table } from '../operations/forms.jsx';
import { EvidenceLink } from './BookForms.jsx';

export function StatementTranscription({ book, busy, send }) {
  const [rail, setRail] = useState('bank');
  const [type, setType] = useState('credit');
  const bankTypes = [['deposit_credit', 'Deposit received'], ['deposit_refund_debit', 'Deposit refund']];
  const options = [['credit', 'Rent payment'], ...(rail === "bank" ? bankTypes : []), ['reversal_debit', 'Payment reversal']];
  const current = book.statements[rail];
  return <Reveal label="Record one statement transaction">
    <p className="muted">Transcribe a movement from the bank or PayBill record and enter the external closing balance. The close still requires both accounts to tie.</p>
    <CommandForm label="Stage transaction evidence" busy={busy} amounts={['amount', 'opening', 'closing']}
      run={input => send('record-statement-row', input)} read={input => ({
        ...input, confirm: input.confirm === 'yes', amount: ['deposit_refund_debit', 'reversal_debit'].includes(input.type) ? -input.amount : input.amount,
      })}>
      <div className="pilot-form-grid">
        <Select name="rail" label="Statement account" items={[[ 'bank', 'Bank'], ['paybill', 'M-PESA PayBill']]} value={rail} placeholder={null}
          onChange={event => { setRail(event.target.value); setType('credit'); }} />
        <Select name="type" label="Movement type" items={options} value={type} placeholder={null} onChange={event => setType(event.target.value)} />
        <Field name="key" label="External transaction key" maxLength={80} />
        <Field name="reference" label={type === 'reversal_debit' ? 'Reversal reference' : 'Collection reference'} maxLength={128} />
        {type === 'reversal_debit' && <Field name="original" label="Original transaction key on this rail" maxLength={80} />}
        <Field type="date" label="Value date" name="date" min={book.config.start} max={book.config.cutoff} />
        <Amount label="Movement amount (KSh)" />
        <Field name="source" label="Statement page or external evidence reference" maxLength={128} />
        <Amount name="opening" label="External opening balance (KSh)" key={'opening-' + rail} value={book.opening?.cash[rail] ?? 0} readOnly />
        <Amount name="closing" label="External closing balance (KSh)" key={'closing-' + rail} value={current?.closing} />
      </div>
      <label className="pilot-check"><input type="checkbox" name="confirm" value="yes" required />I checked this transaction and the balances against the source statement.</label>
    </CommandForm>
  </Reveal>;
}

export function HeldFunds({ book, busy, send }) {
  const { proof } = book;
  const holds = proof.tenantHolds ?? proof.bills.filter(row => row.depositHeld || row.creditHeld).map(row => ({
    ...row, deposit: row.depositHeld, credit: row.creditHeld,
  }));
  const credits = book.creditApplications ?? proof.appliedCredit ?? [];
  const maker = ['owner', 'maker'].includes(book.role);
  return <section id="pilot-held-funds" className="card card-pad stack" tabIndex={-1}>
    <header><h2>Deposits, credits and corrections</h2><p className="muted">Review protected balances separately from available rental funds.</p></header>
    <Table title="Held funds by tenancy" labels={['Tenancy', 'Unit', 'Deposit held', 'Credit held']}
      rows={holds.map(row => [row.tenancy, row.name + ' · ' + row.reference, [row.block, row.code].filter(Boolean).join(' / '), kes(row.deposit), kes(row.credit)])}
      empty="No verified balances are held for tenants in this book." />
    {maker && book.stage === 'issued' && holds.some(row => row.credit > 0) && <Reveal label="Apply held credit">
      <CommandForm label="Apply credit to open bills" busy={busy} amounts={['amount']} run={input => send('apply-held-credit', input)}>
        <Select name="tenancy" label="Tenancy with credit" items={holds.filter(row => row.credit > 0)
          .map(row => [row.tenancy, row.name + ' · ' + row.reference + ' · ' + kes(row.credit)])} />
        <Amount label="Amount to apply (KSh)" />
        <Field name="reason" label="Reason and authorisation reference" maxLength={220} />
      </CommandForm>
    </Reveal>}
    {credits.map(row => <div className="pilot-between ops-note" key={row.id}><span>{kes(row.amount)} {proof.appliedCredit?.some(applied => applied.id === row.id) ? 'applied' : 'requires review'} · {row.reason}</span>
      {maker && book.stage === 'issued' && <Button tone="ghost" disabled={busy} onClick={() => send('remove-credit-application', { id: row.id })}>Remove application</Button>}</div>)}
    {(proof.refunds?.length || proof.reversals?.length) > 0 && <Table labels={['Transaction', 'Type', 'Value date', 'Amount', 'Evidence']} title="Verified corrections"
      rows={[
        ...(proof.refunds ?? []).map(row => [row.key, row.key, 'Deposit refund', dayLabel(row.date), kes(row.amount), <EvidenceLink book={book} file={row.evidence} />]),
        ...(proof.reversals ?? []).map(row => [row.rail + row.key, row.key, 'Reversal of ' + row.original, dayLabel(row.date), kes(row.amount),
          <EvidenceLink book={book} file={row.evidence} />]),
      ]} />}
    {book.stage === 'issued' && maker && <p className="muted">Stage an externally completed deposit refund or reversal through the statement upload or single transaction form above.</p>}
  </section>;
}
