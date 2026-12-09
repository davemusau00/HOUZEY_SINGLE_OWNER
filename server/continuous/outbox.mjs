// Persistent delivery bookkeeping for the isolated continuous repository. Not wired to any live provider.
// A downstream sink MUST enforce idempotency using event.id. An accepted attempt is not a tenant read receipt.
import { randomUUID } from 'node:crypto';
const check=(v,m)=>{if(!v)throw Error(m);};
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
const allowedKinds=new Set(['charge-issued','receipt-posted','receipt-reversed','protected-refund']);
export class ContinuousOutbox {
 constructor(repo,{clock=Date.now,leaseMs=60000,maxAttempts=5,retryMs=30000}={}){
  check(typeof clock==='function'&&Number.isSafeInteger(leaseMs)&&leaseMs>=1000&&leaseMs<=3600000&&Number.isInteger(maxAttempts)&&maxAttempts>=1&&maxAttempts<=20&&Number.isSafeInteger(retryMs)&&retryMs>=1000&&retryMs<=3600000,'Invalid delivery policy');
  Object.assign(this,{repo,clock,leaseMs,maxAttempts,retryMs});
 }
 now(){const n=this.clock();check(validTime(n)&&validTime(n+this.leaseMs)&&validTime(n+this.retryMs*2**(this.maxAttempts-1)),'Invalid delivery clock');return n;}
 claim(property){
  const now=this.now(),token=randomUUID();this.repo.authority(property);
  return this.repo.tx(()=>{
   // Recovered leases at the retry limit require an operator to inspect downstream status; do not retry indefinitely.
   this.repo.run("UPDATE continuous_delivery SET status='dead',lease_token=NULL,lease_until=NULL WHERE property=? AND (status='retry' OR (status='leased' AND lease_until<=?)) AND attempts>=?",property,now,this.maxAttempts);
   const e=this.repo.one(`SELECT o.*,coalesce(d.attempts,0) AS attempts FROM continuous_outbox o LEFT JOIN continuous_delivery d ON d.event_id=o.id WHERE o.property=? AND (d.event_id IS NULL OR (d.status='retry' AND d.next_at<=? AND d.attempts<?) OR (d.status='leased' AND d.lease_until<=? AND d.attempts<?)) ORDER BY o.created_at,o.id LIMIT 1`,property,now,this.maxAttempts,now,this.maxAttempts);
   if(!e)return null;
   this.repo.run(`INSERT INTO continuous_delivery(event_id,property,status,attempts,lease_token,lease_until,next_at) VALUES (?,?,'leased',?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET status='leased',attempts=excluded.attempts,lease_token=excluded.lease_token,lease_until=excluded.lease_until,next_at=excluded.next_at`,e.id,property,e.attempts+1,token,now+this.leaseMs,now);
   return {id:e.id,property,kind:e.kind,payload:JSON.parse(e.payload),attempts:e.attempts+1,token};
  });
 }
 settle(event,result){
  const now=this.now();check(['accepted','skipped','retry'].includes(result?.status),'Unknown delivery outcome');
  const ref=result.providerRef??null;check(ref===null||typeof ref==='string'&&ref.length<=180&&!/[\x00-\x1f\x7f]/.test(ref),'Invalid provider reference');
  return this.repo.tx(()=>{
   const row=this.repo.one('SELECT * FROM continuous_delivery WHERE event_id=? AND property=?',event.id,event.property);
   if(!row||row.status!=='leased'||row.lease_token!==event.token||row.lease_until<=now)return false;
   const status=result.status==='retry'&&row.attempts>=this.maxAttempts?'dead':result.status;
   const next=status==='retry'?now+Math.min(86400000,this.retryMs*2**(row.attempts-1)):now;
   this.repo.run('UPDATE continuous_delivery SET status=?,lease_token=NULL,lease_until=NULL,next_at=?,provider_ref=? WHERE event_id=?',status,next,ref,event.id);
   return true;
  });
 }
 // Explicit trusted worker call only. Scope/consent/eligibility and stable downstream idempotency are ports.
 // Throws from a sink are ambiguous, so retry the same event id rather than inventing delivery success.
 async run(property,{eligible,send,limit=20}){
  check(typeof eligible==='function'&&typeof send==='function'&&Number.isInteger(limit)&&limit>0&&limit<=100,'Trusted delivery ports and bounded limit required');
  const outcomes=[];
  for(let i=0;i<limit;i++){
   const event=this.claim(property);if(!event)break;
   let result;
   try{
    if(!allowedKinds.has(event.kind))result={status:'skipped'};
    else {
     const decision=await eligible({id:event.id,property:event.property,kind:event.kind,payload:event.payload});
     if(decision===false)result={status:'skipped'};
     else if(decision!==true)result={status:'retry'};
     else if(!this.repo.one("SELECT event_id FROM continuous_delivery WHERE event_id=? AND property=? AND status='leased' AND lease_token=? AND lease_until>?",event.id,event.property,event.token,this.now())){outcomes.push({id:event.id,saved:false,status:'lease-lost'});continue;}
     else {
     result=await send({id:event.id,property:event.property,kind:event.kind,payload:event.payload,idempotencyKey:event.id});
     if(!['accepted','skipped','retry'].includes(result?.status)||result.providerRef!=null&&(typeof result.providerRef!=='string'||result.providerRef.length>180||/[\x00-\x1f\x7f]/.test(result.providerRef)))result={status:'retry'};
     }
    }
   }catch{result={status:'retry'};}
   const saved=this.settle(event,result);outcomes.push({id:event.id,saved,status:saved?this.repo.one('SELECT status FROM continuous_delivery WHERE event_id=?',event.id).status:'lease-lost'});
  }
  return outcomes;
 }
}
