// Node-only scheduler for explicitly isolated authority. No overlapping ticks; persistent job state
// lives in ContinuousRepository. The caller provides the same guarded service used by authenticated commands.
export function createBillingScheduler({repository,serviceFor,intervalMs=60000,log=()=>{}}){
 if(typeof serviceFor!=='function'||!Number.isSafeInteger(intervalMs)||intervalMs<1000)throw Error('Invalid scheduler');
 let active=null,timer=null,stopped=false;
 const tick=()=>{
  if(stopped)return Promise.resolve([]);if(active)return active;
  active=(async()=>{const outcomes=[];for(const row of repository.all('SELECT property FROM continuous_authority ORDER BY property')){
   if(stopped)break;
   try{const service=await serviceFor(row.property);outcomes.push({property:row.property,result:await service.runProperty(row.property)});}
   catch{outcomes.push({property:row.property,status:'blocked'});log('Continuous billing property requires review');}
  }return outcomes;})().finally(()=>{active=null;});return active;
 };
 return {tick,start(){if(timer||stopped)return;void tick().catch(()=>log('Continuous billing tick failed'));timer=setInterval(()=>void tick().catch(()=>log('Continuous billing tick failed')),intervalMs);timer.unref?.();},async stop(){stopped=true;if(timer)clearInterval(timer);timer=null;await active;}};
}
