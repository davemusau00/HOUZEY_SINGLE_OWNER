// Current position only. Period selects which issued obligations are grouped, NOT an historical as-of snapshot.
// Rehearsal repository is intentionally not registered in the live application router.
import { periodBounds,kenyaDate } from '../../shared/continuous-rent-plan.mjs';
const ensure=(v,m,status=422)=>{if(!v)throw Object.assign(new Error(m),{status});};
const minor=v=>Number.isSafeInteger(v)&&v>=0;
const total=values=>{const n=values.reduce((a,b)=>a+b,0);ensure(minor(n),'Invalid financial total');return n;};
const payload=row=>JSON.parse(row.payload);
export function currentRentProjection(repo,property,period,asOf,tenancy=null){
  periodBounds(period);ensure(typeof asOf==='string'&&/^20\d\d-\d\d-\d\d$/.test(asOf)&&Number.isFinite(Date.parse(asOf))&&new Date(asOf).toISOString().slice(0,10)===asOf,'Invalid position date');ensure(period<=asOf.slice(0,7),'Future period unavailable');
  const authority=repo.authority(property);
  ensure(period>=authority.start_period,'Archived period: use original financial records',409);
  const args=tenancy==null?[property]:[property,tenancy];
  const where='property=?'+(tenancy==null?'':' AND tenancy=?');
  // One synchronous snapshot; callers do not await within this read transaction.
  return repo.tx(()=>{
    const charges=repo.all('SELECT * FROM continuous_charge WHERE '+where+' ORDER BY due,id',...args).map(r=>({...payload(r),outstanding:r.outstanding}));
    ensure(charges.every(c=>minor(c.amount)&&minor(c.outstanding)&&c.outstanding<=c.amount&&c.issued<=asOf),'Invalid charge position',409);
    const current=charges.filter(c=>!c.opening&&c.period===period&&c.kind==='rent');
    const rows=current.map(c=>({id:c.id,tenancyId:c.tenancy,unitId:c.unit,propertyId:property,period:c.period,due:c.due,charged:c.amount,applied:c.amount-c.outstanding,outstanding:c.outstanding,state:c.outstanding===0?'paid':c.outstanding===c.amount?'unpaid':'partial',overdue:c.outstanding>0&&c.due<asOf}));
    const holds=repo.all('SELECT deposit,credit FROM continuous_hold WHERE '+where,...args);
    const receipts=repo.all('SELECT payload FROM continuous_receipt WHERE '+where,...args).map(payload);
    ensure(receipts.every(r=>r.at<=asOf),'Historical as-of reads are unavailable',409);
    const reversalRows=repo.all('SELECT rv.payload FROM continuous_reversal rv JOIN continuous_receipt rc ON rc.id=rv.receipt WHERE rc.property=?'+(tenancy==null?'':' AND rc.tenancy=?'),...args).map(payload);
    ensure(reversalRows.every(r=>r.at<=asOf),'Historical as-of reads are unavailable',409);
    const legacyReversals=repo.all('SELECT payload FROM continuous_legacy_reversal WHERE property=?',property).map(payload).filter(r=>tenancy==null||r.tenancy===tenancy);
    ensure(legacyReversals.every(r=>r.at<=asOf),'Historical as-of reads are unavailable',409);
    const refunds=repo.all('SELECT payload FROM continuous_refund WHERE '+where,...args).map(payload);
    ensure(refunds.every(r=>r.at<=asOf),'Historical as-of reads are unavailable',409);
    const historicalAllocations=repo.all('SELECT payload FROM continuous_legacy_allocation WHERE '+where,...args).map(payload);
    ensure(historicalAllocations.every(r=>r.at<=asOf),'Historical as-of reads are unavailable',409);
    const job=repo.job(property,period);
    const older=charges.filter(c=>c.period<period);
    const currentCharges=charges.filter(c=>c.period===period&&!c.opening);
    const future=charges.filter(c=>c.period>period);
    const due=total(charges.map(c=>c.outstanding));
    return {source:'continuous-rehearsal',property,period,asOf,positionBasis:'current-not-historical',
      coverage:job?.status==='complete'?'issued-plan-complete':job?.status==='blocked'?'needs-review':'not-yet-issued',
      rent:{charged:total(rows.map(r=>r.charged)),applied:total(rows.map(r=>r.applied)),outstanding:total(rows.map(r=>r.outstanding)),rows},
      obligations:{due,older:total(older.map(c=>c.outstanding)),selected:total(currentCharges.map(c=>c.outstanding)),later:total(future.map(c=>c.outstanding))},
      protected:{deposit:total(holds.map(h=>h.deposit)),credit:total(holds.map(h=>h.credit))},
      charges:charges.map(c=>({id:c.id,tenancyId:c.tenancy,unitId:c.unit??null,period:c.period,kind:c.kind,due:c.due,issued:c.issued,amount:c.amount,outstanding:c.outstanding,opening:!!c.opening})),
      historicalAllocations:historicalAllocations.map(({id,tenancy,date,at,amount,reference,allocations,credit})=>({id,tenancyId:tenancy,date,allocatedAt:at,amount,reference,allocations,credit,historicalCash:true})),
      refunds:refunds.map(({id,tenancy,date,amount,kind})=>({id,tenancyId:tenancy,date,amount,kind})),
      // Receipt face values are not cash income. Reversal and allocation amounts remain visible separately.
      receipts:receipts.map(r=>({id:r.id,tenancyId:r.tenancy,date:r.date,amount:r.amount,reference:r.reference,deposit:r.deposit,credit:r.credit,allocations:r.allocations,
        reversed:total(reversalRows.filter(x=>x.receipt===r.id).map(x=>total([...x.allocations.map(a=>a.amount),x.credit,x.deposit])))}))};
  });
}
export class ContinuousReadService {
  constructor(repository,{loadScope,now=()=>new Date()}){ensure(typeof loadScope==='function'&&typeof now==='function','Trusted access adapter required');Object.assign(this,{repository,loadScope,now});}
  async authorisedScope(actor,property){
    const scope=await this.loadScope(actor,property);
    ensure(scope?.id===property&&scope.member?.subject===actor,'Financial access denied',403);
    const role=scope.member.role;
    ensure(['operator','finance','tenant'].includes(role),'Financial access denied',403);
    let tenancy=null;
    if(role==='tenant'){
      tenancy=scope.member.scope;
      ensure(typeof tenancy==='string'&&tenancy&&scope.data?.tenancies?.some(t=>t.id===tenancy),'Tenancy access denied',403);
    }
    const current=await this.loadScope(actor,property);
    ensure(current?.id===property&&current.version===scope.version&&current.member?.subject===actor&&current.member?.role===role&&current.member?.scope===scope.member.scope&&current.member?.id===scope.member.id,'Access changed; retry',409);
    return tenancy;
  }
  async read(actor,property,period){
    const tenancy=await this.authorisedScope(actor,property);
    const asOf=kenyaDate(this.now());
    return currentRentProjection(this.repository,property,period??asOf.slice(0,7),asOf,tenancy);
  }
  async history(actor,property){
    const tenancy=await this.authorisedScope(actor,property);
    const archived=this.repository.archivedHistory(property,tenancy);
    const corrections=this.repository.all('SELECT payload FROM continuous_legacy_reversal WHERE property=?',property).map(payload).filter(r=>tenancy==null||r.tenancy===tenancy);
    // Tenant view uses a deliberately small document summary, not raw bank evidence or staff notes.
    return {source:'legacy-archive',receipts:archived.receipts.map(r=>({book:r.book,id:r.id,tenancyId:r.tenancy,date:r.snapshot.date,amount:r.snapshot.amount,period:r.snapshot.period??null,reversedAmount:r.snapshot.reversedAmount??null,postCutoverReversed:total(corrections.filter(c=>c.book===r.book&&c.receiptId===r.id).map(c=>c.amount))}))};
  }
}
