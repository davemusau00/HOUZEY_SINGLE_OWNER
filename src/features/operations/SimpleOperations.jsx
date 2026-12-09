import { Button } from '../../components.jsx';
import { periodLabel } from '../../lib/format.mjs';
import { expenseOverview, repairOverview, paymentStage } from '../../../shared/simple-operations.mjs';
import './simple-owner.css';

export function SimplePaymentSteps({model,openBook,go,scope,owner}) {
  return <section className="simple-section"><h2>Verify rent payments</h2>
    <p className="muted">A report or screenshot alone does not change rent. Use verified receiving account evidence, then allocate the money and issue a receipt.</p>
    {!model.books.length && <p className="pilot-info">No finance month is available for this selection. Set up or choose the appropriate reporting month before verifying a payment.</p>}
    {model.books.map(book=>{const step=paymentStage(book.stage);return <article key={book.id} className="simple-rent-row"><strong>{book.property} · {periodLabel(book.period)}</strong><small>{step.detail}</small><div className="inline"><Button icon="right" tone="primary" onClick={()=>openBook(book.id,step.section)}>{step.label}</Button>{book.stage==='issued'&&<Button icon="wallet" onClick={()=>openBook(book.id,'reconciliation')}>Add receiving evidence</Button>}</div></article>;})}
    <Button tone="ghost" onClick={()=>go({view:'rent',scope,period:model.period,owner})}>Back to rent list</Button>
  </section>;
}
function Counter({name,value,detail,onClick}){const body=<><span>{name}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</>;return onClick?<button type="button" className="simple-metric" onClick={onClick}>{body}</button>:<div className="simple-metric">{body}</div>;}
export function RepairOverview({rows,filter,setFilter,create}){const d=repairOverview(rows);return <section className="simple-section simple-owner"><div className="simple-hero-line"><h1>Repairs</h1>{create&&<Button tone="primary" icon="plus" onClick={create}>Report a repair</Button>}</div>
  <div className="simple-metrics"><Counter name="Open repairs" value={d.open} onClick={()=>setFilter('open')}/><Counter name="Urgent" value={d.urgent} detail="Open jobs"/><Counter name="In progress" value={d.inProgress}/><Counter name="Closed" value={d.closed} onClick={()=>setFilter('closed')}/></div>
  <div className="simple-progress" role="progressbar" aria-label="Recorded repairs closed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.total?Math.round(d.closed/d.total*100):0}><span style={{width:`${d.total?d.closed/d.total*100:0}%`}}/></div><small className="muted">{d.closed} of {d.total} recorded repairs closed · showing {filter==='all'?'all':filter} jobs</small></section>}
export function ExpenseOverview({model,create}){const d=expenseOverview(model);return <div className="simple-owner stack-tight"><div className="simple-hero-line"><h3>Spending at a glance</h3>{['operator','finance','manager'].includes(model.role)&&<Button tone="primary" icon="plus" onClick={create}>Add expense</Button>}</div>
  <div className="simple-metrics"><Counter name="Awaiting review" value={d.review}/><Counter name="Approved" value={d.approved} detail="Not proof of payment"/><Counter name="Returned" value={d.returned}/><Counter name="Caretaker requests" value={d.requests}/></div><p className="muted">Counts are from the current property records, not a monthly cash total. Record invoices and review evidence before treating spending as paid.</p></div>}
