// Compare a planned occurrence to an already issued immutable occurrence. Retry time is not a business field.
// Changed effective terms/destinations require an explicit correction, never automatic overwrite.
const fields=['id','property','tenancy','unit','period','kind','amount','due','from','until','reference','account','channel','paybill','policy'];
export function compareOccurrence(prior,next){
  if(!prior)return 'new';
  return fields.every(f=>(prior[f]??null)===(next[f]??null))?'already-issued':'review-required';
}
export function reconcilePlan(plan,issued){
  if(!plan?.complete)return {ready:false,newCharges:[],existing:[],conflicts:[],reason:'Incomplete plan'};
  const byId=new Map(),conflicts=[];for(const row of issued){if(byId.has(row.id))conflicts.push(row.id);else byId.set(row.id,row);}
  const newCharges=[],existing=[],seen=new Set();
  for(const row of plan.charges){if(seen.has(row.id)){conflicts.push(row.id);continue;}seen.add(row.id);const state=compareOccurrence(byId.get(row.id),row);if(state==='new')newCharges.push(row);else if(state==='already-issued')existing.push(row.id);else conflicts.push(row.id);}
  return {ready:!conflicts.length,newCharges:conflicts.length?[]:newCharges,existing,conflicts,reason:conflicts.length?'Existing charge differs. Review a correction.':null};
}
