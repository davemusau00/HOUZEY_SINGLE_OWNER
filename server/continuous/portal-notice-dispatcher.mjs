// Opt-in isolated portal-only delivery. Reuses original operations writer and notice inbox; no push/SMS.
import { ContinuousOutbox } from './outbox.mjs';
import { portalNotice } from '../../shared/continuous-portal-notice.mjs';
import { assertFrozenAuthority } from './legacy-freeze.mjs';
export function createPortalNoticeDispatcher({legacy,repository,db,propertyContext,updateOperations,actor,intervalMs=60000,log=()=>{}}){
 if(typeof actor!=='string'||!actor||![propertyContext,updateOperations].every(f=>typeof f==='function')||!Number.isSafeInteger(intervalMs)||intervalMs<1000)throw Error('Trusted portal delivery configuration required');
 const outbox=new ContinuousOutbox(repository);let active=null,stopped=false,timer=null;
 const load=async property=>{assertFrozenAuthority(legacy,repository,property);const ctx=await propertyContext(db,property,actor,false,'owner');if(ctx.id!==property||ctx.member.subject!==actor||ctx.member.role!=='operator')throw Error('Owner membership required');return ctx;};
 const input=e=>({id:e.id,kind:e.kind,tenancy:e.payload.tenancy});
 const tick=()=>{if(stopped)return Promise.resolve([]);if(active)return active;active=(async()=>{const results=[];for(const row of repository.all('SELECT property FROM continuous_authority ORDER BY property')){if(stopped)break;const property=row.property;
  try{const r=await outbox.run(property,{eligible:async e=>{const ctx=await load(property);return portalNotice(ctx.data,input(e),new Date().toISOString(),ctx.member.name).status==='accepted';},send:async e=>{const ctx=await load(property),i=input(e),planned=portalNotice(ctx.data,i,new Date().toISOString(),ctx.member.name);if(planned.status==='skipped')return {status:'skipped'};if(planned.existing)return {status:'accepted',providerRef:planned.id};
   const result=await updateOperations(db,property,actor,'continuous-portal-notice',{membership:ctx.member.id,version:ctx.version,input:i},'cn-'+e.id+'-'+ctx.version,{pushEnabled:false,continuousEvent:true});
   if(result.target===planned.id)return {status:'accepted',providerRef:planned.id};return result.summary==='No active tenant recipient'?{status:'skipped'}:{status:'retry'};
  }});results.push({property,result:r});}catch{log('Continuous portal delivery needs review');results.push({property,status:'blocked'});}
 }return results;})().finally(()=>{active=null;});return active;};
 return {tick,start(){if(timer||stopped)return;void tick().catch(()=>log('Continuous portal delivery failed'));timer=setInterval(()=>void tick().catch(()=>log('Continuous portal delivery failed')),intervalMs);timer.unref?.();},async stop(){stopped=true;if(timer)clearInterval(timer);timer=null;await active;}};
}
