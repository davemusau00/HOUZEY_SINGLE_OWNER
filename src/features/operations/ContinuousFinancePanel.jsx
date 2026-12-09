// Only visible when the explicitly injected rehearsal API is available. No default production switch.
import { useEffect,useRef,useState } from 'react';
import { ManagementOverview,TenantFinanceHistory,TenantCurrentStatement } from './ContinuousReports.jsx';
import { request,sendJSON } from '../../lib/api.mjs';
import { kes,dayLabel } from '../../lib/format.mjs';
import { Button } from '../../components.jsx';
const text=(v)=>Number.isSafeInteger(v)?kes(v):'Not available';
const route=(property,membership,action,period)=>'/properties/'+encodeURIComponent(property)+'/continuous/'+action+'?'+new URLSearchParams({...membership&&{membership},...period&&{period}});
export function ContinuousFinanceGate({property,membership,period,staff=false,compact=false,children,onOpen,actions,view="rent",locale="en",renderArchive,onHouse,initialHouse=null,legacyOnly=false}){
 const [state,setState]=useState({key:null,mode:'loading'}),[revision,setRevision]=useState(0);
 const key=JSON.stringify([property,membership,period,staff,view,legacyOnly,initialHouse]);
 useEffect(()=>{const ctrl=new AbortController();setState({key,mode:'loading'});const path=property?route(property,membership,'rent',period):'/continuous/status';request(path,{signal:ctrl.signal}).then(data=>{if(!ctrl.signal.aborted)setState({key,mode:property?'continuous':data.enabled?'choose-property':'legacy',data});}).catch(e=>{if(!ctrl.signal.aborted)setState({key,mode:e.status===404&&e.message==='Continuous finance is not enabled.'?'legacy':'error',error:e.message});});return()=>ctrl.abort();},[key,revision]);
 if(state.key===key&&state.mode==='legacy')return children;
 if(legacyOnly)return null;
 if(state.key===key&&state.mode==='choose-property')return <section className="simple-section"><p>Choose a property to see its current rental position. Combined legacy and continuous totals are unavailable.</p></section>;
 if(state.key!==key||state.mode==='loading')return <section className="simple-section" role="status">Checking rental position…</section>;
 if(state.mode==='error')return <section className="simple-section"><p role="alert">Rental position unavailable: {state.error}</p><Button onClick={()=>setRevision(v=>v+1)}>Retry</Button></section>;
 if(view==='history')return <TenantFinanceHistory key={key} data={state.data} historyPath={route(property,membership,'history')} locale={locale} renderArchive={renderArchive}/>;
 if(view==='statement')return <TenantCurrentStatement key={key} data={state.data} locale={locale}/>;
 if(view==='report')return <ManagementOverview key={key} path={route(property,membership,'report',period)} locale={locale} onHouse={onHouse}/>;
 return <ContinuousFinancePanel key={key} property={property} membership={membership} period={period} data={state.data} staff={staff} compact={compact} onOpen={onOpen} actions={actions} onHouse={onHouse} initialHouse={initialHouse} locale={locale} refresh={()=>setRevision(v=>v+1)}/>;
}
function ContinuousFinancePanel({property,membership,period,data:initialData,staff,compact,refresh,onOpen,actions,onHouse,locale,initialHouse}){
 const [data,setData]=useState(initialData),[stale,setStale]=useState(false);
 const [review,setReview]=useState(null),[source,setSource]=useState(''),[preview,setPreview]=useState(null),[expensePreview,setExpensePreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[receipt,setReceipt]=useState(null),[filter,setFilter]=useState('all');
 const [history,setHistory]=useState(null);
 const pending=useRef(false);
 const get=action=>request(route(property,membership,action));
 const send=(action,input)=>sendJSON(route(property,membership,action),input);
 const work=async fn=>{if(pending.current)return;pending.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{pending.current=false;setBusy(false);}};
 const total=data.rent?.charged,applied=data.rent?.applied,rows=data.rent?.rows??[];
 const loadReview=()=>work(async()=>{setReview(await get('review'));setPreview(null);setExpensePreview(null);});
 const reload=async()=>{setReview(await get('review'));setPreview(null);setExpensePreview(null);};
 const refreshPosition=async()=>{setStale(true);setData(await request(route(property,membership,'rent',period)));setStale(false);};
 const visible=rows.filter(r=>filter==='all'||filter==='outstanding'&&r.outstanding>0||filter==='paid'&&r.state==='paid');
 return <div className="simple-owner stack">
   <section className="simple-section" id={staff?'simple-owner-home':'simple-tenant-account'} aria-label="Continuous rental position">{stale&&<p role="alert">Balances need refreshing before another payment review.</p>}<p className="simple-note">Isolated continuous-finance rehearsal · not live banking data · current position, not a historical statement.</p>
    <div className="simple-hero"><p>Rent applied · {data.period}</p><h2>{data.coverage==='issued-plan-complete'?text(applied):'Not available yet'}</h2><p>Rent charged: {data.coverage==='issued-plan-complete'?text(total):'Incomplete'}</p>
      {data.coverage==='issued-plan-complete'&&total>0&&<progress aria-label="Rent applied" value={applied} max={total}/>}<p>{data.coverage==='issued-plan-complete'?text(data.rent?.outstanding):'Unknown'} unpaid for this period</p></div>
    <div className="simple-metrics"><div className="simple-section"><small>All outstanding obligations</small><strong>{text(data.obligations?.due)}</strong></div><div className="simple-section"><small>Older arrears</small><strong>{text(data.obligations?.older)}</strong></div><div className="simple-section"><small>Deposit held</small><strong>{text(data.protected?.deposit)}</strong></div><div className="simple-section"><small>Credit held</small><strong>{text(data.protected?.credit)}</strong></div></div>
    {data.coverage!=='issued-plan-complete'&&<p role="status">{data.coverage==='needs-review'?'Billing needs review.':'Rent for this period has not been generated.'} Do not interpret missing rent as fully paid.</p>}
    {actions}
    {compact&&onOpen&&<Button tone="primary" onClick={onOpen}>Open rent and payment review</Button>}
   </section>
   {staff&&<ManagementOverview key={JSON.stringify([data.asOf,data.rent,data.obligations,receipt?.id])} path={route(property,membership,'report',period)} compact={compact} onHouse={onHouse} locale={locale} initialHouse={initialHouse}/>}
   {!compact&&<>{!staff&&<section className="simple-section"><h2>My rent</h2><div className="simple-filters" role="group" aria-label="Rent filter">{[['all','All'],['outstanding','Unpaid'],['paid','Paid']].map(([v,l])=><button type="button" aria-pressed={filter===v} key={v} onClick={()=>setFilter(v)}>{l}</button>)}</div>
    {visible.map(r=><article className="simple-rent-row" key={r.id}><strong>{staff?(r.unitLabel??r.unitId??r.tenancyId):'Rent'} · {r.state==='partial'?'Part paid':r.state==='paid'?'Paid':'Unpaid'}</strong><p>{text(r.applied)} applied · {text(r.outstanding)} unpaid</p><small>Due {dayLabel(r.due)}</small></article>)}{!visible.length&&<p>No issued rent charges match this view.</p>}</section>}
    {staff&&<section className="simple-section" id="simple-review-payment"><h2>Review incoming payments</h2><p>Use the original reviewed receiving evidence, not a tenant screenshot. A separate authorised reviewer confirms the actual credit.</p>
      <form className="stack-tight" onSubmit={e=>{e.preventDefault();void work(async()=>{await send('import',{sourceId:source.trim()});setSource('');await reload();});}}><label className="pilot-field"><span>Reviewed statement source ID</span><input value={source} onChange={e=>setSource(e.target.value)} required maxLength={180}/></label><Button type="submit" disabled={busy||!source.trim()}>Import evidence</Button></form>
      <Button disabled={busy} onClick={loadReview}>Load payments needing review</Button>
      {review&&<div className="stack-tight">{review.truncated&&<p>More than 200 records. Review these before loading more.</p>}{review.evidence.map(r=><article className="simple-rent-row" key={r.id}><strong>{text(r.amount)} · {r.direction==='credit'?'Incoming':'Outgoing'}</strong><p>{r.reference} · {r.externalId} · {dayLabel(r.date)}</p><p>{r.status==='posted'?'Verified but unmatched':r.match?'Suggested match: '+r.match.name:'No approved match'}</p>
      {r.canReview&&r.match&&r.direction==='credit'&&<Button disabled={busy||stale} onClick={()=>work(async()=>{setPreview(await send('preview',{evidenceId:r.id,tenancy:r.match.tenancy,purpose:r.classification==='deposit_credit'?'deposit':'rent'}));setReceipt(null);})}>Review allocation</Button>}
      {r.canReview&&!r.match&&r.direction==='credit'&&r.status==='pending'&&<Button disabled={busy} onClick={()=>work(async()=>{if(window.confirm('Confirm this actual incoming bank credit without assigning it to a tenant?')){await send('hold',{evidenceId:r.id,reason:'Reviewed incoming credit; no unique approved reference'});await reload();}})}>Hold for matching</Button>}
      {r.canReview&&r.expenseMatch?.length===1&&<Button disabled={busy||stale} onClick={()=>work(async()=>{setExpensePreview(await send('expense-preview',{evidenceId:r.id,expenseId:r.expenseMatch[0].id}));setPreview(null);})}>Review repair expense: {r.expenseMatch[0].title}</Button>}
      {!r.canReview&&<p>A separate reviewer must confirm.</p>}</article>)}
      {review.legacySuspense.map(r=><article className="simple-rent-row" key={r.id}><strong>Historical held payment · {text(r.amount)}</strong><p>{r.reference} · {dayLabel(r.date)}</p>{r.match?<Button disabled={busy} onClick={()=>work(async()=>{if(window.confirm('Allocate this historical held credit to '+r.match.name+'? This will not count as new cash.')){setReceipt(await send('legacy-match',{suspenseId:r.id,tenancy:r.match.tenancy,confirm:true}));await refreshPosition();await reload();}})}>Match to {r.match.name}</Button>:<p>No exact historical match; needs review.</p>}</article>)}{!review.evidence.length&&!review.legacySuspense.length&&<p>No payments awaiting review.</p>}</div>}
      {preview&&<div className="simple-section" aria-live="polite"><h3>Confirm payment allocation</h3><p>{text(preview.amount)} · {preview.reference}</p>{preview.allocations.map(a=><p key={a.charge}>{a.kind} due {dayLabel(a.due)}: {text(a.amount)}</p>)}<p>Protected credit: {text(preview.credit)} · Deposit: {text(preview.deposit)}</p><div className="inline"><Button tone="primary" disabled={busy||stale} onClick={()=>work(async()=>{setReceipt(await send('confirm',{evidenceId:preview.evidenceId,tenancy:preview.tenancy,purpose:preview.purpose,hash:preview.hash,confirm:true}));await refreshPosition();await reload();})}>Confirm verified payment</Button><Button disabled={busy} onClick={()=>setPreview(null)}>Cancel</Button></div></div>}
      {expensePreview&&<div className="simple-section" aria-live="polite"><h3>Confirm verified repair expense</h3><p>{expensePreview.title} · {text(expensePreview.amount)} · {dayLabel(expensePreview.date)}</p><p>{expensePreview.reference}</p><small>Confirm only against the actual outgoing bank evidence. This does not initiate a bank payment.</small><div className="inline"><Button tone="primary" disabled={busy||stale} onClick={()=>work(async()=>{setReceipt(await send('expense-confirm',{evidenceId:expensePreview.evidenceId,expenseId:expensePreview.expenseId,hash:expensePreview.hash,confirm:true}));await refreshPosition();await reload();})}>Confirm expense paid</Button><Button disabled={busy} onClick={()=>setExpensePreview(null)}>Cancel</Button></div></div>}
      {receipt&&<div role="status"><strong>Recorded: {receipt.id}</strong><p>{text(receipt.amount)} · rehearsal document</p><Button onClick={refresh}>Refresh balances</Button></div>}
    </section>}
    <section className="simple-section"><h2>Receipts and historical allocations</h2>{(data.receipts??[]).map(r=><article key={r.id}><strong>{r.id}</strong><p>{text(r.amount)} · {dayLabel(r.date)}{r.reversed?' · Reversed '+text(r.reversed):''}</p></article>)}{(data.historicalAllocations??[]).map(r=><article key={r.id}><strong>{r.id}</strong><p>{text(r.amount)} · Historical credit matched {dayLabel(r.allocatedAt)} (not new cash)</p></article>)}<Button disabled={busy} onClick={()=>work(async()=>setHistory(await get('history')))}>View archived receipt summary</Button>{history?.receipts.map(r=><article key={r.book+':'+r.id}><strong>{r.id}</strong><p>{text(r.amount)} · {dayLabel(r.date)}</p></article>)}</section></>}
   {error&&<p role="alert" className="pilot-error">{error}</p>}
 </div>;
}
