// A selection is a proposal only. The existing campaign server remains the recipient authority.
export const recipientLimit=40;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=180&&!/[\x00-\x1f\x7f]/.test(v);
export function reminderCandidates(rows,property){
  const eligible=new Map(),blocked=new Set();
  for(const r of rows){if(!id(r.tenancyId)||r.propertyId!==property)continue;
    if(r.review||!Number.isSafeInteger(r.outstanding)||r.outstanding<0)blocked.add(r.tenancyId);
    if(r.outstanding>0&&Number.isSafeInteger(r.outstanding))eligible.set(r.tenancyId,r);
  }return [...eligible.values()].filter(r=>!blocked.has(r.tenancyId));
}
export function reminderTab(ids){if(!Array.isArray(ids)||!ids.length||ids.length>recipientLimit||ids.some(x=>!id(x))||new Set(ids).size!==ids.length)throw Error('Choose 1 to 40 distinct tenancies');return 'remind:'+JSON.stringify(ids);}
export function readReminderTab(tab,tenancies){
  if(typeof tab!=='string'||!tab.startsWith('remind:'))return {requested:false,ids:[],invalid:false};
  try{const raw=JSON.parse(tab.slice(7));reminderTab(raw);const allowed=new Set(tenancies.map(t=>t.id));const ids=raw.filter(x=>allowed.has(x));return {requested:true,ids,invalid:ids.length!==raw.length};}
  catch{return {requested:true,ids:[],invalid:true};}
}
