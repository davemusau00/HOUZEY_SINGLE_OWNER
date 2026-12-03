import { useRef, useState } from 'react';
import { Button } from '../components.jsx';
import { dayLabel, kes, periodLabel } from '../lib/format.mjs';
import { sendJSON } from '../lib/api.mjs';

export function ReceiptActions({ propertyId, bookId, receiptId, print, t = value => value }) {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const attempt = useRef(null);
  async function request(format) {
    if (pending) return;
    setPending(true);
    setProblem('');
    if (attempt.current?.format !== format) attempt.current = { format, key: crypto.randomUUID() };
    try {
      const receipt = await sendJSON('/properties/' + propertyId + '/receipt-prints', { bookId, receipt: receiptId, format }, { key: attempt.current.key });
      attempt.current = null;
      print({ kind: 'receipt', ...receipt });
    } catch (error) {
      setProblem(error.message);
      if (error.status && error.status < 500) attempt.current = null;
    } finally {
      setPending(false);
    }
  }
  return <div className="stack-tight">
    <div className="inline"><Button icon="print" disabled={pending} onClick={() => request('a4')}>{t('Print receipt')}</Button>
      <Button disabled={pending} onClick={() => request('thermal')}>{t('Print 80 mm')}</Button></div>
    {problem && <small className="pilot-error" role="alert">{problem}</small>}
  </div>;
}

const valueLabel = value => typeof value === 'number' || value == null ? kes(value) : value;

function KeyValues({ rows }) {
  return <dl className="document-key-values">{rows.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{valueLabel(value)}</dd>
  </div>)}</dl>;
}

function PrintHeader({ title, id, property, issuer, status }) {
  return <header className="document-header">
    <div><span className="document-label">HOUZEY</span><h1>{title}</h1><p>{issuer ?? property}{issuer && property && ' · ' + property}</p></div>
    <div className="document-reference">{status && <strong>{status}</strong>}<p>{id}</p></div>
  </header>;
}

function PrintTable({ labels, rows }) {
  if (!rows.length) return null;
  return <table className="document-table"><thead><tr>{labels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
    {rows.map(([key, ...cells]) => <tr key={key}>{cells.map((value, i) => i === 0
      ? <th scope="row" key={i}>{valueLabel(value)}</th> : <td key={i}>{valueLabel(value)}</td>)}</tr>)}
  </tbody></table>;
}

function ReceiptSheet({ receipt }) {
  const thermal = receipt.format === 'thermal';
  const method = receipt.destination ? receipt.destination.label + ' · ' + receipt.destination.paybill
    : receipt.rail === 'bank' ? 'Bank transfer' : 'M-PESA PayBill';
  const allocation = [['Rent applied', receipt.rent], ['Utilities applied', receipt.water], ['Deposit held', receipt.deposit],
    ['Credit held', receipt.credit]].filter(([, amount]) => amount > 0);
  const status = receipt.reversed ? 'Reversed' : receipt.reversedAmount ? 'Partially reversed' : receipt.copy ? 'Copy' : 'Verified payment';
  return <article className={'pilot-print-sheet payment-document' + (thermal ? ' thermal-receipt' : '')}>
    <PrintHeader title="Payment receipt" id={receipt.id} property={receipt.property} issuer={receipt.issuer} status={status} />
    {receipt.copy && (receipt.reversed || receipt.reversedAmount > 0) && <p className="document-label">Copy</p>}
    <div className="document-payment-total"><span>Amount received</span><strong>{kes(receipt.amount)}</strong></div>
    <div className="document-body-grid">
      <section><h2>Payment details</h2><KeyValues rows={[
        ['Tenant', receipt.tenant || '—'], ['Unit', receipt.unit || '—'], ['Received on', dayLabel(receipt.date)],
        ['Issued on', dayLabel(receipt.issuedAt)], ['Payment method', method], ['Transaction reference', receipt.key],
      ]} /></section>
      <section><h2>How the payment was applied</h2><KeyValues rows={allocation} />
        {receipt.balanceAfter !== null && <KeyValues rows={[[ 'Balance after posting', receipt.balanceAfter ]]} />}
      </section>
    </div>
    {receipt.allocations.length > 0 && <section className="document-allocation"><h2>Bills covered</h2>
      <PrintTable labels={['Bill reference', 'Rent', 'Utility']} rows={receipt.allocations.map(row => [row.bill, row.bill, row.rent, row.water])} />
    </section>}
    {receipt.reversedAmount > 0 && <KeyValues rows={[[ 'Amount reversed', receipt.reversedAmount ], ['Net receipt', receipt.amount - receipt.reversedAmount ]]} />}
    {receipt.corrections?.length > 0 && <section><h2>Payment corrections</h2>
      <PrintTable labels={['Correction', 'Value date', 'Amount']} rows={receipt.corrections.map(row => [row.id, row.id, dayLabel(row.date), row.amount])} />
    </section>}
    <footer>Retain this receipt with your rental records. It records a verified payment allocation.</footer>
  </article>;
}

export function DocumentSheet({ model }) {
  if (!model) return null;
  if (model.kind === 'receipt') return <ReceiptSheet receipt={model} />;
  return <article className="pilot-print-sheet payment-document">
    <PrintHeader title={model.title} id={model.id} property={model.property} issuer={model.issuer} status={model.status} />
    {model.date && <p>{model.date}{model.unit && ' · ' + model.unit}</p>}
    {model.rows && <KeyValues rows={model.rows} />}
    {model.table && <PrintTable labels={model.table.labels} rows={model.table.rows} />}
    {model.sources && <section><h2>Source records</h2><KeyValues rows={model.sources} /></section>}
    {model.digest && <footer className="wrap-anywhere">Approved record SHA-256 {model.digest}</footer>}
  </article>;
}

export function tenantStatement(tenant, property, finance, t) {
  const entries = [
    ...finance.bills.map(row => ({ id: row.id, date: row.issued, description: t('Bill'), debit: row.amount })),
    ...finance.receipts.map(row => ({ id: row.id, date: row.date, description: t('Receipt'), credit: row.amount })),
    ...(finance.opening ?? []).map(row => ({ id: row.id, date: row.date, description: row.kind, debit: row.amount })),
    ...(finance.adjustments ?? []).map(row => ({ id: row.id, date: row.date, description: row.kind,
      ...(row.amount > 0 ? { debit: row.amount } : { credit: -row.amount }) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const rows = entries.map(row => [row.id, dayLabel(row.date), row.description, row.id, row.debit ?? '—', row.credit ?? '—']);
  const position = finance.position;
  return { title: t('Tenant statement'), id: position ? periodLabel(position.period) : '', property,
    date: position ? dayLabel(position.asOf) : '', status: position?.source === 'closed' ? t('Approved close') : t('Verified activity'),
    rows: [[t('Tenant'), tenant || '—'], [t('Verified amount due'), position?.due ?? null],
      [t('Deposit held'), position?.deposit ?? null], [t('Credit held'), position?.credit ?? null]],
    table: { labels: [t('Date'), t('Activity'), t('Reference'), t('Charge or reversal'), t('Payment')], rows }, entries };
}
