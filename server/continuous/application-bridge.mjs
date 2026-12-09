import { managementReport } from './management-report.mjs';
import { currentRentProjection } from './read-model.mjs';
// Explicitly injected into HOUZEY's authenticated Node rehearsal runtime. Never enabled by default.
// No raw monetary evidence is accepted through browser commands. All evidence is resolved by server ports.
import { createRehearsalGateway } from './rehearsal-gateway.mjs';
import { assertFrozenAuthority } from './legacy-freeze.mjs';
import { kenyaDate } from '../../shared/continuous-rent-plan.mjs';
import { fingerprint } from './repository.mjs';
const err=(status,message)=>Object.assign(Error(message),{status});
const need=(condition,status,message)=>{if(!condition)throw err(status,message);};
const routePattern=/^\/properties\/([A-Za-z0-9_-]{1,80})\/continuous(?:\/(rent|history|receiving|report|review|import|preview|confirm|hold|legacy-match|expense-preview|expense-confirm))?$/;
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\x00-\x1f\x7f]/.test(x);
export function continuousRoute(route){return routePattern.exec(route??'');}
export function paymentPreview(repo,property,evidenceId,tenancy,asOf,purpose='rent'){
 const row=repo.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);
 need(row,404,'Receiving evidence unavailable');const e=JSON.parse(row.payload);
 need(e.direction==='credit'&&e.date<=asOf,409,'Not an eligible incoming payment');
 const old=repo.one('SELECT payload FROM continuous_receipt WHERE evidence_id=?',evidenceId);
 need(!old,409,'Payment already recorded');
 need(row.status==='pending'||repo.one('SELECT evidence_id FROM continuous_suspense WHERE evidence_id=?',evidenceId),409,'Evidence already used');
 need(['rent','deposit'].includes(purpose),422,'Choose rent or deposit');
 need(!e.classification||purpose===(e.classification==='deposit_credit'?'deposit':'rent'),422,'Payment classification does not match reviewed statement');
 const debts=repo.all('SELECT id,kind,due,issued,outstanding FROM continuous_charge WHERE property=? AND tenancy=? AND issued<=? AND outstanding>0 ORDER BY due,issued,id',property,tenancy,e.date);
 let remaining=e.amount;const allocations=[];
 if(purpose==='rent')for(const d of debts){const amount=Math.min(d.outstanding,remaining);if(amount){allocations.push({charge:d.id,kind:d.kind,due:d.due,amount});remaining-=amount;}}
 const held=repo.hold(property,tenancy);
 const snapshot={property,evidenceId,tenancy,purpose,asOf,evidence:e,status:row.status,debts,held};
 return {property,evidenceId,tenancy,purpose,amount:e.amount,date:e.date,reference:e.reference,externalId:e.externalId,allocations,credit:purpose==='rent'?remaining:0,deposit:purpose==='deposit'?e.amount:0,hash:fingerprint(snapshot)};
}
// The request identity comes only from phoneFetch/applicationFetch. Multiple memberships are explicit.
export function createContinuousApplication({legacy,repository,operationsDb,propertyContext,ports,readJSON,now=()=>new Date()}){
 need(legacy&&repository&&operationsDb&&typeof propertyContext==='function'&&typeof readJSON==='function',500,'Rehearsal dependencies required');
 const gateway=createRehearsalGateway({legacy,repository,operationsDb,propertyContext,now});
 async function staff(actor,property,membership){
  const s=await propertyContext(operationsDb,property,actor,false,membership);
  need(s?.id===property&&s.member?.subject===actor&&['operator','finance'].includes(s.member.role),403,'Financial access denied');
  need(Array.isArray(s.memberships)&&s.memberships.length>0&&(s.memberships.length===1||membership),409,'Select an authorised membership');
  need(!membership||s.member.id===membership,403,'Membership unavailable');
  assertFrozenAuthority(legacy,repository,property);return s;
 }
 const same=(a,b)=>a.id===b.id&&a.version===b.version&&a.member.id===b.member.id&&a.member.role===b.member.role&&a.member.subject===b.member.subject&&a.member.scope===b.member.scope;
 return {async handle(request,identity,route){
  try{
   const match=continuousRoute(route);need(match,404,'Continuous route unavailable');const [,property,view='rent']=match;
   const actor=identity?.id;need(validId(actor),401,'Sign in to HOUZEY');
   const u=new URL(request.url),membership=u.searchParams.get('membership');
   if(['rent','history','receiving'].includes(view)){
    need(request.method==='GET',405,'Read only');
    const internal=new URL('/api/rehearsal/properties/'+property+'/'+view,u);internal.search=u.search;
    return gateway.handle(new Request(internal,{method:'GET'}),identity);
   }
   const ctx=await staff(actor,property,membership);
   if(view==='report'){
    need(request.method==='GET',405,'Read only');
    const current=await staff(actor,property,membership);need(same(ctx,current),409,'Access or register changed');
    const today=kenyaDate(now()),selected=u.searchParams.get('period')??today.slice(0,7);
    const position=currentRentProjection(repository,property,selected,today);
    return response(managementReport(repository,current,position));
   }
   const svc=gateway.service(ports,membership);
   if(view==='review'){
    need(request.method==='GET',405,'Read only');
    // Unallocated verified credits appear separately from pending evidence; posted receipts are not offered again.
    const rows=repository.all(`SELECT e.* FROM continuous_evidence e WHERE e.property=? AND (e.status='pending' OR EXISTS(SELECT 1 FROM continuous_suspense s WHERE s.evidence_id=e.id AND NOT EXISTS(SELECT 1 FROM continuous_receipt r WHERE r.evidence_id=e.id))) ORDER BY e.id LIMIT 201`,property);
    const label=match=>match?.unique===true?{tenancy:match.tenancy,name:ctx.data.tenancies?.find(t=>t.id===match.tenancy)?.name??match.tenancy}:null;
    const data=await Promise.all(rows.slice(0,200).map(async r=>{const e=JSON.parse(r.payload);return {id:r.id,status:r.status,amount:e.amount,date:e.date,reference:e.reference,externalId:e.externalId,direction:e.direction,classification:e.classification??null,canReview:r.imported_by!==actor,match:e.direction==='credit'?label(await ports.resolveReference(ctx,e)):null,expenseMatch:e.classification==='repair_debit'&&ctx.config.mode==='owner_managed'?((ctx.data.expenses??[]).filter(x=>x.status==='approved'&&typeof x.at==='string'&&x.at.slice(0,10)>=repository.authority(property).start_period+'-01'&&x.repair&&ctx.data.repairs?.some(r=>r.id===x.repair)&&x.reference===e.reference&&x.amount===e.amount&&!repository.one('SELECT id FROM continuous_paid_expense WHERE property=? AND expense_id=?',property,x.id)).map(x=>({id:x.id,title:x.title}))):[]};}));
    const historical=await Promise.all(repository.legacyUnallocated(property).map(async r=>({id:r.id,date:r.date,amount:r.amount,reference:r.reference,match:label(await ports.resolveReference(ctx,r))})));
    need(same(ctx,await staff(actor,property,membership)),409,'Access or register changed');
    return response({evidence:data,truncated:rows.length>200,legacySuspense:historical,mode:'isolated-rehearsal'});
   }
   need(request.method==='POST',405,'Use POST');
   const body=await readJSON(request,u.origin,12000);need(body&&typeof body==='object'&&!Array.isArray(body),400,'Invalid command');
   const assertKeys=keys=>need(Object.keys(body).every(k=>keys.includes(k)),422,'Unexpected command field');
   if(view==='import'){
    assertKeys(['sourceId']);need(validId(body.sourceId),422,'Choose trusted evidence');
    return response({evidenceId:await svc.importEvidence(actor,property,body.sourceId)},201);
   }
   if(view==='hold'){
    assertKeys(['evidenceId','reason']);need(validId(body.evidenceId)&&validId(body.reason),422,'Choose evidence and review reason');
    return response(await svc.holdUnmatched(actor,property,body.evidenceId,body.reason));
   }
   if(view==='expense-preview'||view==='expense-confirm'){
    assertKeys(['evidenceId','expenseId','hash','confirm']);need(validId(body.evidenceId)&&validId(body.expenseId),422,'Choose approved repair expense and evidence');
    const row=repository.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,body.evidenceId);need(row,404,'Evidence unavailable');
    const e=JSON.parse(row.payload),expense=ctx.data.expenses?.find(x=>x.id===body.expenseId);
    const start=repository.authority(property).start_period+'-01';
    need(ctx.config.mode==='owner_managed'&&expense?.status==='approved'&&typeof expense.at==='string'&&expense.at.slice(0,10)>=start&&expense.repair&&ctx.data.repairs?.some(x=>x.id===expense.repair)&&e.direction==='debit'&&e.classification==='repair_debit'&&e.reference===expense.reference&&e.amount===expense.amount,409,'Exact approved repair invoice match required');
    need((ctx.data.expenses??[]).filter(x=>x.reference===e.reference&&x.amount===e.amount).length===1,409,'Ambiguous expense reference');
    need(row.imported_by!==actor,403,'A separate evidence reviewer is required');
    need(row.status==='pending'&&!repository.one('SELECT id FROM continuous_paid_expense WHERE property=? AND expense_id=?',property,expense.id),409,'Expense or evidence already settled');
    const current=await staff(actor,property,membership);need(same(ctx,current),409,'Access or register changed');
    const at=kenyaDate(now());need(e.date<=at,409,'Future expense evidence');
    const hash=fingerprint({property,evidenceId:row.id,e,expense,at});
    if(view==='expense-preview')return response({evidenceId:row.id,expenseId:expense.id,title:expense.title,amount:e.amount,date:e.date,reference:e.reference,hash});
    need(body.confirm===true&&body.hash===hash,409,'Expense or evidence changed; review again');
    return response(repository.settleRepairExpense({property,evidenceId:row.id,expense,reviewer:actor,at,expectedPreview:hash}),201);
   }
   if(view==='legacy-match'){
    assertKeys(['suspenseId','tenancy','confirm']);need(body.confirm===true&&validId(body.suspenseId)&&validId(body.tenancy),422,'Confirm reviewed historical allocation');
    const row=repository.legacyUnallocated(property).find(x=>x.id===body.suspenseId);need(row,404,'Historical funds unavailable');
    const matched=await ports.resolveReference(ctx,row);need(matched?.unique===true&&matched.tenancy===body.tenancy&&matched.account===row.account&&matched.reference===row.reference,409,'Historical reference is unmatched or ambiguous');
    const current=await staff(actor,property,membership);need(same(ctx,current),409,'Access or register changed');
    return response(repository.allocateLegacySuspense({property,id:row.id,tenancy:body.tenancy,reviewer:actor,at:kenyaDate(now()),approvedReference:row.reference}));
   }
   assertKeys(['evidenceId','tenancy','purpose','hash','confirm']);
   need(validId(body.evidenceId)&&validId(body.tenancy),422,'Choose a payment and tenancy');
   const purpose=body.purpose??'rent';
   const row=repository.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,body.evidenceId);need(row,404,'Receiving evidence unavailable');
   need(row.imported_by!==actor,403,'A separate evidence reviewer is required');
   const e=JSON.parse(row.payload),matched=await ports.resolveReference(ctx,e);
   need(matched?.unique===true&&matched.tenancy===body.tenancy&&matched.account===e.account&&matched.reference===e.reference,409,'Reference is unmatched or ambiguous');
   const current=await staff(actor,property,membership);need(same(ctx,current),409,'Access or register changed; review again');
   // No await between recomputing the allocation and synchronous posting. Posting checks preview again inside its SQLite transaction.
   const today=kenyaDate(now()),preview=paymentPreview(repository,property,body.evidenceId,body.tenancy,today,purpose);
   if(view==='preview')return response(preview);
   need(view==='confirm'&&body.confirm===true&&body.hash===preview.hash,409,'Payment or balance changed; review again');
   const receipt=repository.postReceipt({property,evidenceId:body.evidenceId,tenancy:body.tenancy,reviewer:actor,at:today,purpose,approvedReference:e.reference,expectedPreview:body.hash});
   return response(receipt,201);
  }catch(e){const status=[400,401,403,404,405,409,413,415,422].includes(e.status)?e.status:409;return response({error:e.status?e.message:'Financial operation could not be completed; refresh and review the records.'},status);}
 }};
}
