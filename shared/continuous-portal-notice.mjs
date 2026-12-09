// Generic account-change notices only. No balance or payment instructions in a queued message.
const messages={
 'charge-issued':['Rent update','A rental charge has been issued. Open your rent account to see the current details.'],
 'receipt-posted':['Payment update','A payment or historical credit was recorded. Open your account for the current details.'],
 'receipt-reversed':['Payment correction','A payment correction was recorded. Open your account for the current details.'],
 'protected-refund':['Account update','A protected-fund refund was recorded. Open your account for the current details.']
};
const check=(v,m)=>{if(!v)throw Object.assign(Error(m),{status:409});};
export function portalNotice(data,event,at,sender){
 check(typeof event?.id==='string'&&/^[a-f0-9]{64}$/.test(event.id)&&Object.hasOwn(messages,event.kind)&&typeof event.tenancy==='string','Invalid continuous notice event');
 check(data.tenancies?.some(x=>x.id===event.tenancy),'Tenancy unavailable');
 const h=event.id.slice(0,32),id=h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20),[title,body]=messages[event.kind];
 const prior=data.deliveries?.find(r=>r.id===id);
 if(prior){check(prior.continuousEvent===event.id&&prior.tenancy===event.tenancy&&prior.title===title&&prior.body===body&&prior.status==='delivered','Notice identity conflict');return {status:'accepted',id,existing:true};}
 const subjects=[...new Set((data.grants??[]).filter(g=>g.active===true&&g.role==='tenant'&&g.scope===event.tenancy).map(g=>g.subject).filter(Boolean))];
 if(!subjects.length)return {status:'skipped'};
 return {status:'accepted',id,subjects,notice:{id,continuousEvent:event.id,tenancy:event.tenancy,title,body,locale:'en',sender,category:'general',at,status:'delivered',deliveredAt:at,attempts:[{at,result:'delivered'}]}};
}
