// Pure planning contract. The caller must supply authoritative scoped records and approved policy.
// This module never writes, issues a receipt, reconciles a bank, or approves a destination.
const date = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const amount = v => Number.isSafeInteger(v) && v >= 0;
const required = (ok, msg) => { if (!ok) throw Object.assign(new Error(msg),{status:422}); };
export const occurrenceKey = (property, tenancy, period, kind) => JSON.stringify([property, tenancy, period, kind]);
export function kenyaDate(instant) {
  const d = new Date(instant); required(Number.isFinite(d.valueOf()), 'Invalid clock');
  return new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
export function periodBounds(period) {
  required(typeof period === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(period),'Invalid period');
  const [y,m] = period.split('-').map(Number);
  return {start:period+'-01',next:new Date(Date.UTC(y,m,1)).toISOString().slice(0,10)};
}
export async function planRentOccurrences(ctx, period, asOf, {applicableTerms, calculate, readingsFor, destinationFor}) {
  const {start,next}=periodBounds(period);
  required(date(asOf) && asOf>=start,'Future period or invalid as-of date');
  required(ctx?.id && ctx.data && Array.isArray(ctx.data.units),'Scoped property required');
  const policy=ctx.data.billing?.active??{};
  const readings=await readingsFor(ctx,policy,start);
  const charges=[],blocked=[],seen=new Set();
  for(const unit of ctx.data.units){
    for(const group of applicableTerms(ctx.data,unit,start,next)){
      try {
        // The existing calculator sorts its argument. Never mutate the loaded register.
        const r=calculate({unit,terms:[...group],start,next,policy,readings});
        required(r.lease?.id && amount(r.rent) && amount(r.water),'Invalid calculated charge');
        required(date(r.from)&&date(r.until)&&r.from>=start&&r.until<=next&&r.from<r.until,'Invalid effective interval');
        required(Number.isInteger(r.first.dueDay)&&r.first.dueDay>=1&&r.first.dueDay<=28,'Invalid due day');
        const base=period+'-'+String(r.first.dueDay).padStart(2,'0');
        const due=r.partial&&base<r.from?r.from:base;
        const effectiveIssue=r.from>start?r.from:start;
        // No charge before the effective start. Catch-up issues on the actual date, retaining the original due date.
        if(effectiveIssue>asOf)continue;
        const destination=destinationFor(ctx,r.lease,unit,due);
        required(destination?.id && destination.accountId && destination.fields && destination.paybill,'No approved payment destination');
        const pending=[];
        for(const [kind,value] of [['rent',r.rent],['utility',r.water]]){
          if(!value)continue;
          const id=occurrenceKey(ctx.id,r.lease.id,period,kind);
          required(!seen.has(id),'Conflicting recurring occurrence');
          pending.push({id,property:ctx.id,tenancy:r.lease.id,unit:unit.id,period,kind,amount:value,due,issued:asOf,from:r.from,until:r.until,reference:destination.fields,account:destination.accountId,channel:destination.id,paybill:destination.paybill,policy:policy.id??null,registerRevision:ctx.version});
        }
        for(const c of pending){seen.add(c.id);charges.push(c);}
      } catch(e) {
        // Unknown programming failures should abort rather than appear as normal missing data.
        if(![400,409,422].includes(e?.status))throw e;
        blocked.push({unit:unit.id,tenancy:group[0]?.lease?.id??null,reason:e.message});
      }
    }
  }
  // A conflicting or incomplete plan must not be silently applied as a complete month.
  return {property:ctx.id,period,asOf,registerRevision:ctx.version,complete:blocked.length===0,charges,blocked};
}
