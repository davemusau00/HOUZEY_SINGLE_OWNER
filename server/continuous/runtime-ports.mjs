// Node-only trusted local rehearsal ports. Evidence is read from a reviewed server-side CSV catalogue,
// never from request-supplied amounts, account numbers, source paths or identity.
import { readFileSync,lstatSync,realpathSync } from 'node:fs';
import { resolve,dirname,relative,isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { periodBounds } from '../../shared/continuous-rent-plan.mjs';
import { externalKeyValid } from './legacy-history.mjs';
const check=(v,m)=>{if(!v)throw Error(m);};
const hash=x=>createHash('sha256').update(x).digest('hex');
// The catalogue is deliberately offline and reviewed; a CSV hash proves integrity, not bank authenticity.
// The second reviewer must inspect actual receiving evidence before confirming any entry.
export function createRuntimePorts({db,repository,cataloguePath,previewRecurringRent,destinationForDate,statement,systemActor}){
 check(typeof systemActor==='string'&&systemActor&&[previewRecurringRent,destinationForDate,statement].every(f=>typeof f==='function'),'Trusted source adapters required');
 const base=dirname(realpathSync(cataloguePath));
 const catalogue=JSON.parse(readFileSync(cataloguePath,'utf8'));
 check(catalogue?.purpose==='isolated-reviewed-bank-evidence'&&Array.isArray(catalogue.sources)&&catalogue.sources.length<=10000,'Invalid reviewed evidence catalogue');
 const entries=new Map();for(const r of catalogue.sources){check(typeof r.id==='string'&&r.id.length<=180&&!entries.has(r.id)&&typeof r.property==='string'&&typeof r.account==='string'&&externalKeyValid(r.externalId)&&['bank','paybill'].includes(r.rail)&&typeof r.file==='string'&&/^[a-f0-9]{64}$/.test(r.sha256),'Invalid evidence catalogue entry');periodBounds(r.period);entries.set(r.id,Object.freeze({...r}));}
 return {systemActor,
  planFor:(ctx,period,asOf)=>previewRecurringRent(db,ctx,period,asOf),
  async loadEvidence(ctx,id){
   const item=entries.get(id);check(item?.property===ctx.id,'Source unavailable for this property');
   const source=JSON.parse(repository.authority(ctx.id).payload).source;check(source.accounts.includes(item.account),'Unapproved account');
   const account=ctx.data.collection?.accounts?.find(a=>a.id===item.account);check(account,'Explicit approved receiving account required');
   const filename=resolve(base,item.file),rel=relative(base,filename);check(rel&&!rel.startsWith('..')&&!isAbsolute(rel)&&lstatSync(filename).isFile()&&realpathSync(filename)===filename,'Invalid evidence source path');
   const stat=lstatSync(filename);check(stat.size<=2_000_000&&stat.nlink===1,'Evidence source too large or linked');
   const bytes=readFileSync(filename);check(hash(bytes)===item.sha256,'Evidence source changed');
   const bounds=periodBounds(item.period);const alias='RA-'+account.id;
   const config={...ctx.config,period:item.period,...bounds,cutoff:new Date(Date.parse(bounds.next)-86400000).toISOString().slice(0,10),[item.rail==='bank'?'bankAlias':'paybillAlias']:alias};
   const parsed=statement(bytes.toString('utf8'),config,item.rail,{accountLevel:true});
   check(!parsed.duplicates?.length,'Duplicate statement rows need review');
   const rows=parsed.rows.filter(r=>r.key===item.externalId);
   check(rows.length===1,'Unique original statement row required');const row=rows[0];
   check(['credit','deposit_credit','reversal_debit','deposit_refund_debit','repair_debit'].includes(row.type),'Unsupported movement classification');
   check(Number.isSafeInteger(row.amount)&&row.amount!==0&&typeof row.reference==='string'&&row.reference,'Invalid original statement row');
   return {property:ctx.id,sourceId:id,sourceHash:item.sha256,account:item.account,externalId:row.key,reference:row.reference,date:row.date,amount:Math.abs(row.amount),direction:row.amount>0?'credit':'debit',classification:row.type,sourceLine:row.line??null,originalTransfer:row.transfer??null};
  },
  async resolveReference(ctx,evidence){
   // Never infer from a house label. Use approved date-effective HOUZEY destination resolver.
   // For this initial integration, refuse a locally shared account rather than guessing across properties.
   const accountOwners=repository.all('SELECT property,payload FROM continuous_authority').filter(r=>JSON.parse(r.payload).source.accounts.includes(evidence.account));
   if(accountOwners.length!==1||accountOwners[0].property!==ctx.id)return {unique:false,reason:'Shared receiving account requires review'};
   const matches=[];
   for(const lease of ctx.data.tenancies??[]){const unit=ctx.data.units.find(u=>u.id===lease.unit);if(!unit)continue;
    const d=destinationForDate(ctx.data.collection,lease,unit,ctx.config.property,evidence.date);
    if(d?.accountId===evidence.account&&d.fields===evidence.reference)matches.push({tenancy:lease.id,reference:d.fields,account:d.accountId});}
   return matches.length===1?{unique:true,...matches[0]}:{unique:false,reason:matches.length?'Ambiguous approved reference':'No approved reference'};
  }
 };
}
