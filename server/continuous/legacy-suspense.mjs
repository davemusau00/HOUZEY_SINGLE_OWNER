// Map only fully evidenced historical unallocated remainders. No second cash event is created.
import { movementIdentity } from './legacy-history.mjs';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const text=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=500&&!/[\x00-\x1f\x7f]/.test(x);
export function mapLegacySuspense(rows,history,{property,total,accounts}){
 const issues=[],items=[],ids=new Set(),groups=new Map();
 if(!Array.isArray(rows)||!integer(total))return {items,issues:['Historical unallocated proof is incomplete']};
 if(!rows.length){if(total!==0)issues.push('Historical unallocated total is unsupported');return {items,issues};}
 if(!Array.isArray(history?.movements)||!Array.isArray(history?.receipts))return {items,issues:['Historical movement archive required for suspense']};
 for(const row of rows){
  if(!text(row.id)||ids.has(row.id)||!text(row.key)||!text(row.groupKey)||!text(row.date)||!integer(row.amount)||!row.amount){issues.push('Invalid or duplicate historical suspense part');continue;}
  ids.add(row.id);
  const candidates=history.movements.filter(m=>m.property===property&&m.legacyKey===row.groupKey&&m.externalId===row.key&&m.date===row.date&&m.amount>0&&accounts.includes(m.account)&&text(m.reference));
  if(candidates.length!==1){issues.push('Historical suspense movement needs a unique account and reference');continue;}
  const m=candidates[0],identity=movementIdentity(m.account,m.externalId);
  const item={id:row.id,property,account:m.account,externalId:m.externalId,reference:m.reference,date:m.date,amount:row.amount,book:m.book,movement:identity};
  items.push(item);groups.set(identity,{movement:m,sum:(groups.get(identity)?.sum??0)+row.amount});
 }
 for(const [identity,{movement:m,sum}] of groups){
  const receipts=history.receipts.filter(r=>movementIdentity(r.account,r.externalId)===identity);
  const allocated=receipts.reduce((n,r)=>n+r.snapshot.amount,0);
  if(!integer(sum)||!integer(allocated)||allocated+sum!==m.amount)issues.push('Historical suspense and receipts do not tie to original movement');
 }
 const sum=items.reduce((n,r)=>n+r.amount,0);
 if(!integer(sum)||sum!==total)issues.push('Historical suspense does not tie to published total');
 return {items,issues};
}
