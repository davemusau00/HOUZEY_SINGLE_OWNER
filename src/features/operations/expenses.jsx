import { useState } from 'react';
import { Button } from '../../components.jsx';
import { todayInKenya, unitName } from '../../../shared/operations.mjs';
import { kes, dayLabel } from '../../lib/format.mjs';
import { Amount, CommandForm, Field, Note, Panel, Reveal, Select, Status, Timeline, unitOptions } from './forms.jsx';
import { EvidenceFiles } from './evidence.jsx';
import { ExpenseOverview } from './SimpleOperations.jsx';
import { QuickForm } from './QuickForm.jsx';
import { mayApproveOwnExpense } from '../../../shared/expense-intent.mjs';

export function Expenses({ model, send, busy, target, simpleOwner, go }) {
  const decide = ['operator', 'finance'].includes(model.role);
  const direct = simpleOwner && mayApproveOwnExpense(model.mode, model.role);
  const [approveNow, setApproveNow] = useState(false);
  return <Panel title="Property expenses" subtitle="Review the expense before recording externally completed payment in the bank statement.">
    {simpleOwner && <ExpenseOverview model={model} create={() => go({view:'owner-finance',scope:model.id,membership:model.membership,target:'new-expense'})}/>}
    <QuickForm simpleOwner={simpleOwner} target={target} busy={busy} label="Add an expense" id="new-expense"><CommandForm label={approveNow && direct ? 'Record approved expense' : 'Submit for approval'} busy={busy} amounts={['amount']} run={async input => { const result = await send('expense-create', { ...input, approveNow: Boolean(direct && approveNow) }); if (result) setApproveNow(false); return result; }}>
      {direct && <label className="simple-expense-option"><input type="checkbox" checked={approveNow} onChange={event => setApproveNow(event.target.checked)} /> <span>Approve this expense now<small>Only for an expense you have reviewed. This does not mark it as paid.</small></span></label>}
      {direct && approveNow && <Note name="approvalNote" label="Approval and evidence note" /> }
      <Field name="title" label="Expense description" maxLength={120} />
      <div className="pilot-form-grid">
        <Amount label="Amount (KSh)" /><Field name="reference" label="Supplier invoice or evidence reference" maxLength={80} />
        <Select name="repair" label="Link a repair" required={false} placeholder="No repair" items={model.repairs.map(repair => [repair.id, repair.title])} />
      </div>
    </CommandForm></QuickForm>
    {[...model.expenses].reverse().map(row => {
      const posted = model.postedExpenses?.find(item => item.reference.toUpperCase() === row.reference && item.amount === row.amount && item.date >= (row.invoiceDate ?? row.at.slice(0, 10)));
      return <details className="pilot-disclosure ops-record" id={row.id} key={row.id} open={target === row.id || undefined}>
        <summary><span><strong>{row.title}</strong> · {kes(row.amount)}</span><Status state={row.status} label={posted ? 'Matched in approved bank evidence' : undefined} /></summary>
        <div className="stack-tight"><p>{row.reference} · {dayLabel(row.at)}</p>{row.review && <p>{row.review.by} · {row.review.note}</p>}
          {row.status === 'approved' && !posted && <p className="muted">Match the supplier reference and amount in the bank evidence.</p>}
          {posted && <p className="muted">Bank debit dated {dayLabel(posted.date)}</p>}
          <EvidenceFiles model={model} kind={row.requestId ? 'spending' : 'expense'} recordId={row.requestId ?? row.id} send={send} busy={busy} />
          {row.status === 'review' && decide && (model.mode !== 'agency_managed' || !row.mine) && <CommandForm label="Save expense review" busy={busy}
            run={input => send('expense-decision', { ...input, id: row.id })}>
            <Select name="decision" label="Decision" items={[[ 'approved', 'Approve expense'], ['returned', 'Return for correction']]} />
            <Note label="Review note" />
          </CommandForm>}
          {row.status === 'returned' && row.mine && <CommandForm label="Resubmit expense" busy={busy} amounts={['amount']}
            run={input => send('expense-resubmit', { ...input, id: row.id })} reset={false}>
            <Field name="title" label="Expense description" maxLength={120} defaultValue={row.title} /><Amount value={row.amount} label="Correct amount (KSh)" />
          </CommandForm>}
        </div>
      </details>;
    })}
    {!model.expenses.length && <p className="muted">No expenses recorded for this property.</p>}
  </Panel>;
}

const spendingStatus = {
  review: 'Awaiting approval', returned: 'Changes requested', approved: 'Spending approved',
  rejected: 'Declined', incurred: 'Invoice awaiting verification', recorded: 'Invoice verified',
};

function RequestFields({ model, row }) {
  const [unit, setUnit] = useState(row?.unit ?? '');
  return <>
    <Field name="title" label="What needs to be paid for?" defaultValue={row?.title} maxLength={120} />
    <div className="pilot-form-grid">
      {!row && <Select name="unit" label="Unit or common area" items={unitOptions(model.units)} value={unit} onChange={event => setUnit(event.target.value)} />}
      <Select key={unit} name="repair" label="Linked repair (optional)" items={model.repairs.filter(repair => repair.unit === unit)
        .map(repair => [repair.id, repair.title])} required={false} placeholder="No linked repair" defaultValue={row?.repair ?? ''} />
      <Amount label="Estimated amount (KSh)" value={row?.amount} />
      <Field name="supplier" label="Supplier name" defaultValue={row?.supplier} maxLength={90} />
      <Field name="quote" label="Quotation or evidence reference" defaultValue={row?.quote} maxLength={100} />
    </div>
    <Note name="detail" label="Reason for the request" defaultValue={row?.detail} />
  </>;
}

export function SpendingRequests({ model, send, busy, target, go, drafts }) {
  const field = model.role === 'caretaker';
  const finance = ['operator', 'finance'].includes(model.role);
  const [filter, setFilter] = useState('all');
  const rows = model.expenseRequests.filter(row => row.id === target || filter === 'all' || row.status === filter);
  return <Panel title={field ? 'My expense requests' : 'Caretaker expense requests'}
    subtitle={field ? 'Request spending approval, then submit the supplier invoice for verification.' : 'Approve requests and verify invoices before matching them to a bank debit.'}>
    {field && model.units.length > 0 && <Reveal label="Request spending approval" id="new-spending">
      <CommandForm label="Send for approval" busy={busy} amounts={['amount']} run={input => send('spend-request', input)}
        submitDisabled={drafts?.online === false} saveDraft={drafts ? input => drafts.save('spend-request', input) : undefined}>
        <RequestFields model={model} />
      </CommandForm>
    </Reveal>}
    {model.expenseRequests.length > 0 && <Select label="Request status" value={filter} onChange={event => setFilter(event.target.value)}
      placeholder={null} items={[[ 'all', 'All requests'], ...Object.entries(spendingStatus)]} />}
    {rows.toReversed().map(row => <details id={row.id} key={row.id} className="pilot-disclosure ops-record" open={target === row.id || undefined}>
      <summary><span><strong>{row.title}</strong> · {kes(row.amount)}</span><Status state={row.status} label={spendingStatus[row.status]} /></summary>
      <div className="stack-tight">
        <p>{row.detail}</p>
        <p className="muted">{row.requestedBy} · {unitName(model.units.find(unit => unit.id === row.unit) ?? {})} · {dayLabel(row.at)}</p>
        <p><strong>{row.supplier}</strong> · {row.quote}</p>
        {row.actual && <div className="pilot-info"><strong>Invoice {row.actual.reference} · {kes(row.actual.amount)}</strong>
          <p>{dayLabel(row.actual.date)} · {row.actual.evidence}</p></div>}
        <EvidenceFiles model={model} kind="spending" recordId={row.id} send={send} busy={busy} offline={drafts?.online === false} />
        <Timeline rows={row.history} translate={spendingStatus} />
        {finance && row.status === 'review' && <CommandForm label="Save spending decision" busy={busy}
          run={input => send('spend-review', { ...input, id: row.id })}>
          <Select name="decision" label="Decision" items={[[ 'approved', 'Approve spending'], ['returned', 'Return for changes'], ['rejected', 'Decline request']]} />
          <Note label="Reason for decision" />
        </CommandForm>}
        {field && row.status === 'approved' && <Reveal label="Submit a supplier invoice">
          <CommandForm label="Send invoice for verification" busy={busy} amounts={['amount']} run={input => send('spend-incur', { ...input, id: row.id })}>
            <p className="muted">Approved limit {kes(row.approved)}</p>
            <div className="pilot-form-grid">
              <Amount label="Actual invoice amount (KSh)" />
              <Field name="reference" label="Supplier invoice reference" maxLength={80} />
              <Field name="date" label="Invoice date" type="date" max={todayInKenya()} />
              <Field name="evidence" label="Where to verify the invoice" maxLength={160} />
            </div>
          </CommandForm>
        </Reveal>}
        {field && ['returned', 'approved'].includes(row.status) && <Reveal label={row.status === 'approved' ? 'Request a revised approval' : 'Edit and resubmit'}>
          <CommandForm label="Send revised request" busy={busy} amounts={['amount']} run={input => send('spend-resubmit', { ...input, id: row.id })}>
            <RequestFields model={model} row={row} />
          </CommandForm>
        </Reveal>}
        {finance && row.status === 'incurred' && <CommandForm label="Save invoice decision" busy={busy}
          run={input => send('spend-verify', { ...input, id: row.id })}>
          <Select name="decision" label="Invoice decision" items={[[ 'verified', 'Verify invoice'], ['returned', 'Return for correction']]} />
          <Note label="Verification note" />
        </CommandForm>}
        {!field && row.expenseId && <Button className="pilot-copy" tone="ghost" onClick={() => go({ view: 'owner-finance', scope: model.id, target: row.expenseId })}>
          Open property expense
        </Button>}
      </div>
    </details>)}
    {!rows.length && <p className="muted">{filter === 'all' ? 'No expense requests yet.' : 'No expense requests with this status.'}</p>}
  </Panel>;
}
