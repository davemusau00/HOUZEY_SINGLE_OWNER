// Transform the read-only legacy inventory into a reviewed rehearsal candidate.
// This does not approve cutover. Unsupported legacy liabilities stop the candidate.
import { fingerprint } from './repository.mjs';
import { periodBounds } from '../../shared/continuous-rent-plan.mjs';
import { validateLegacyHistory, legacyReversalRights } from './legacy-history.mjs';
import { mapLegacySuspense } from './legacy-suspense.mjs';
import { auditCutover } from '../../shared/cutover-audit.mjs';
export function prepareOpeningManifest(inventory,property){
 const issues=[];const fail=m=>issues.push(m);
 if(!['properties','bills','holds','archive','issues'].every(k=>Array.isArray(inventory?.[k])))return {ready:false,issues:['Incomplete legacy inventory']};
 const rows=inventory.properties.filter(x=>x.property===property);
 if(rows.length!==1)return {ready:false,issues:['Exactly one published source is required']};
 const r=rows[0];let startPeriod;try{startPeriod=periodBounds(r.period).next.slice(0,7);periodBounds(startPeriod);}catch{fail('Invalid cutover period');}
 if(!r.closed)fail('Unreconciled source cannot certify legacy opening balances');
 if(inventory.issues.some(x=>!x.property||x.property===property))fail('Legacy inventory has unresolved issues');
 if(!Array.isArray(r.receivingAccounts)||!r.receivingAccounts.length||r.receivingAccounts.some(a=>typeof a.id!=='string'||!a.id||!Number.isSafeInteger(a.closing)||a.difference!==0))fail('Reviewed receiving account identities and tied closing evidence required');
 const accounts=(r.receivingAccounts??[]).map(a=>a.id);if(new Set(accounts).size!==accounts.length)fail('Duplicate receiving account identity');
 const suspense=mapLegacySuspense(r.unallocated,r.history,{property,total:r.totals?.unallocated??0,accounts});
 for(const issue of suspense.issues)fail(issue);
 if(!Array.isArray(r.reversalRemainders))fail('Historical reversible payments require migration mapping');
 else if(r.reversalRemainders.some(x=>x.amount!==0&&!legacyReversalRights(r.history??{},{property,start:startPeriod+'-01'}).rights.some(right=>right.rail+':'+right.legacyKey===x.identity&&right.amount===x.amount)))fail('Historical reversible payments require migration mapping');
 // Historical receipt and active reversal identities must have complete archived coverage.
 if(!Array.isArray(r.receipts)||r.receipts.length&&!r.history)fail('Historical receipt identities require separate replay protection and reversal migration');
 if(!Array.isArray(r.blockers)||r.blockers.length)fail('Legacy reconciliation blockers require review');
 for(const k of ['feeOutstanding','waterHeld','nonRental'])if(r.totals?.[k])fail('Unsupported carried balance: '+k);
 const bills=(inventory.bills??[]).filter(x=>x.property===property),holds=(inventory.holds??[]).filter(x=>x.property===property);
 const archive=(inventory.archive??[]).filter(x=>x.property===property).map(x=>({id:x.book,sourceHash:x.sourceHash,period:x.period,closeDigest:x.closeDigest??null}));
 if(!archive.length||!archive.some(x=>x.id===r.book&&x.closeDigest)||archive.some(x=>!x.id||!/^([a-f0-9]{64})$/.test(x.sourceHash)))fail('Missing source archive or approval digest');
 const due=bills.reduce((n,b)=>n+b.rent+b.water,0);
 if(!Number.isSafeInteger(due)||due!==r.totals?.due)fail('Opening obligations do not tie to published total');
 if(r.history){
   for(const issue of validateLegacyHistory(r.history,{property,start:startPeriod+'-01',archive}))fail(issue);
   if(Array.isArray(r.receipts)&&r.receipts.some(receipt=>!Array.isArray(r.history.receipts)||!r.history.receipts.some(item=>item.book===r.book&&item.id===receipt.id)))fail('Latest receipts missing from historical archive');
 }
 const source={property,bills,holds,accounts,archive,unresolved:[],receivingSnapshot:r.receivingAccounts??[],...(suspense.items.length?{legacySuspense:suspense.items}:{}),...(r.history?{history:r.history}:{})};
 if(!auditCutover(source,source).passed)fail('Invalid opening identities');
 if(issues.length)return {ready:false,issues};
 return {ready:true,startPeriod,source,sourceHash:fingerprint(source),issues:[],requiresIndependentReview:true};
}
