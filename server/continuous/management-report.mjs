// Charge cohorts as currently known, not historical as-of financial statements.
import { periodBounds } from '../../shared/continuous-rent-plan.mjs';
import { rentInsight } from '../../shared/simple-insights.mjs';
import { householdRows } from '../../shared/simple-households.mjs';
const ensure=(v,m,status=409)=>{if(!v)throw Object.assign(Error(m),{status});};
const sum=xs=>{const n=xs.reduce((a,b)=>a+b,0);ensure(Number.isSafeInteger(n)&&n>=0,'Invalid total');return n;};

export function managementReport(repo,scope,position){
 const {property,period,asOf}=position;ensure(scope?.id===property&&['operator','finance'].includes(scope.member?.role),'Financial access denied',403);
 return repo.tx(()=>{
  const a=repo.authority(property),rows=repo.all("SELECT period,amount,outstanding,issued FROM continuous_charge WHERE property=? AND kind='rent' AND json_extract(payload,'$.opening') IS NULL",property);
  ensure(rows.every(r=>r.issued<=asOf&&Number.isSafeInteger(r.amount)&&Number.isSafeInteger(r.outstanding)&&r.outstanding>=0&&r.outstanding<=r.amount),'Invalid current rent cohort');
  const months=[];let p=a.start_period;for(let i=0;i<1200&&p<=asOf.slice(0,7);i++,p=periodBounds(p).next.slice(0,7)){
   const r=rows.filter(x=>x.period===p),job=repo.job(property,p);const complete=job?.status==='complete';
   months.push({period:p,coverage:complete?'issued-plan-complete':job?.status==='blocked'?'needs-review':'not-yet-issued',charged:complete?sum(r.map(x=>x.amount)):null,applied:complete?sum(r.map(x=>x.amount-x.outstanding)):null,outstanding:complete?sum(r.map(x=>x.outstanding)):null});
  }
  const current=householdRows({units:scope.data.units??[],tenancies:scope.data.tenancies??[],repairs:scope.data.repairs??[],rows:position.rent.rows,period,asOf,coverage:position.coverage});
  const expenses=(scope.data.expenses??[]).map(x=>({id:x.id,title:x.title,amount:x.amount,status:x.status,repair:x.repair??null}));
  const settlements=repo.all('SELECT payload FROM continuous_paid_expense WHERE property=?',property).map(r=>JSON.parse(r.payload)).filter(r=>r.date.slice(0,7)===period&&r.at<=asOf);
  return {property,period,asOf,basis:'current-position-by-charge-period',...current,deadlines:position.coverage==='issued-plan-complete'?rentInsight(position.rent.rows,asOf).deadline:null,months:months.slice(-24),operations:{openRepairs:(scope.data.repairs??[]).filter(r=>r.status!=='closed').length,expenseRequests:expenses.filter(x=>x.status==='review').length,approvedExpenses:expenses.filter(x=>x.status==='approved').length,verifiedRepairExpenses:sum(settlements.map(x=>x.amount)),settledRepairs:settlements.map(({id,expenseId,title,amount,date})=>({id,expenseId,title,amount,date})),paidExpenses:null,paidExpensesReason:'Complete expense settlement and receiving evidence coverage is not enabled.',rentLessExpenses:null}};
 });
}
