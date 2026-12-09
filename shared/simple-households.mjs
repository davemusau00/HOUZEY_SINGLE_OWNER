// Current scoped house/tenancy projection. Counts households, never individual charges.
const validAmount=v=>Number.isSafeInteger(v)&&v>=0;
const sum=xs=>{const v=xs.reduce((a,b)=>a+b,0);if(!validAmount(v))throw Error('Invalid amount total');return v;};
const validDay=x=>typeof x==='string'&&/^20\d\d-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export function householdRows({units=[],tenancies=[],rows=[],asOf,period,coverage,repairs=[]}){
 if(!validDay(asOf)||!/^20\d\d-(0[1-9]|1[0-2])$/.test(period))throw Error('Invalid rental position');
 const seen=new Set(),map=new Map(),unitMap=new Map(units.map(u=>[u.id,u])),leaseMap=new Map(tenancies.map(t=>[t.id,t]));
 const current=period===asOf.slice(0,7),complete=coverage==='issued-plan-complete';
 for(const r of rows){
  if(!r.id||seen.has(r.id)||!r.tenancyId||![r.charged,r.applied,r.outstanding].every(validAmount)||r.applied+r.outstanding!==r.charged)throw Error('Invalid rent row');seen.add(r.id);
  const old=map.get(r.tenancyId)??[];old.push(r);map.set(r.tenancyId,old);
 }
 // Include active leases without charges only in the current month; never fabricate historical occupancy.
 if(current)for(const t of tenancies)if(t.terms?.some(term=>term.start<=asOf&&(!term.end||term.end>asOf))&&!map.has(t.id))map.set(t.id,[]);
 const households=[...map].map(([id,charges])=>{
  const lease=leaseMap.get(id),unitIds=new Set(charges.map(c=>c.unitId).filter(Boolean));if(unitIds.size>1)throw Error('Inconsistent rent unit');
  const unitId=charges[0]?.unitId??lease?.unit??null,unit=unitMap.get(unitId);
  const charged=sum(charges.map(c=>c.charged)),applied=sum(charges.map(c=>c.applied)),outstanding=sum(charges.map(c=>c.outstanding));
  const unpaid=charges.filter(c=>c.outstanding>0),known=complete&&charges.length>0;
  const state=!known?'unknown':outstanding===0?'paid':applied===0?'unpaid':'partial';
  return {tenancyId:id,unitId,unitLabel:unit?[unit.block,unit.code??unit.houseNumber??unit.label??unit.id].filter(Boolean).join(' · '):unitId??'Unknown house',tenantName:lease?.name??null,charged,applied,outstanding,state,overdue:unpaid.some(c=>validDay(c.due)&&c.due<asOf),due:unpaid.map(c=>c.due).filter(validDay).sort()[0]??null,chargeCount:charges.length,coverage:known?'issued':'incomplete'};
 }).sort((a,b)=>a.unitLabel.localeCompare(b.unitLabel,undefined,{numeric:true})||a.tenancyId.localeCompare(b.tenancyId));
 const counts={paid:0,partial:0,unpaid:0,unknown:0};for(const h of households)counts[h.state]++;
 const houses=current?units.map(u=>{
  const active=tenancies.filter(t=>t.unit===u.id&&t.terms?.some(term=>term.start<=asOf&&(!term.end||term.end>asOf)));
  const h=active.length===1?households.find(x=>x.tenancyId===active[0].id):null;
  // Absence of a tenancy alone does not establish physical vacancy; only a recorded vacant state does.
  const occupancy=active.length===1?'occupied':active.length>1?'unknown':u.census?.occupancy==='vacant'&&validDay(u.census.observedOn)&&u.census.observedOn<=asOf?'vacant':'unknown';
  return {id:u.id,label:[u.block,u.code??u.houseNumber??u.label??u.id].filter(Boolean).join(' · '),occupancy,rentState:h?.state??'unknown',tenancyId:h?.tenancyId??null,openRepairs:repairs.filter(r=>r.unit===u.id&&r.status!=='closed').length};
 }):[];
 return {households,counts,houses,occupancyBasis:current?'current-register':'unavailable-for-historical-month'};
}
export function filterHouseholds(rows,filter='all',query=''){
 const q=query.trim().toLocaleLowerCase();return rows.filter(r=>(filter==='all'||filter==='outstanding'&&r.outstanding>0||filter==='overdue'&&r.overdue||r.state===filter)&&[r.unitLabel,r.tenantName,r.tenancyId].some(v=>String(v??'').toLocaleLowerCase().includes(q)));
}
