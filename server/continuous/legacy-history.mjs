// Account-level archive adapter for the original HOUZEY book format. Never writes legacy records.
// Keep physical bank movements separate from split receipt documents. No invented account identity.
const text = x => typeof x === 'string' && x.length > 0 && x.trim() === x && x.length <= 500 && !/[\x00-\x1f\x7f]/.test(x);
const day = x => typeof x === 'string' && /^20\d\d-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
export const externalKeyValid = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(x);
export const movementIdentity = (account,externalId) => JSON.stringify([account,externalId.toUpperCase()]);
// Each book is decoded from its original persisted state. The supplied proof is the existing publishedProof.
export function extractLegacyHistory(property,books,proofFor,nextPeriod){
 const history={complete:true,movements:[],receipts:[],reversible:[],coveredBooks:[],issues:[]};
 const fail=reason=>{history.complete=false;history.issues.push(reason);};
 for(const {id,state,sourceHash} of books){
  if(!state.issued) {fail('Unissued book requires review: '+id);continue;}
  if(!state.close){fail('Unclosed historical book: '+id);continue;}
  const proof=proofFor(state);
  if(!Array.isArray(proof?.receipts)){fail('Missing published receipt records: '+id);continue;}
  if(!Array.isArray(state.accountPlan)||!state.accountPlan.length||!state.accountStatements){fail('No explicit receiving account plan: '+id);continue;}
  const moves=[];
  for(const account of state.accountPlan){
   // Generic rail IDs cannot prove cross-property physical receiving account identity.
   if(['bank','paybill'].includes(account.id)){fail('Generic receiving rail needs reviewed account mapping: '+id);continue;}
   const file=state.accountStatements[account.id];
   if(!file||!Array.isArray(file.rows)||!hash(file.hash)){fail('Missing statement provenance: '+id);continue;}
   for(const row of file.rows){
    if(row.sourceAccount!==account.id||!externalKeyValid(row.externalKey)||!text(row.key)||!Number.isSafeInteger(row.amount)||row.amount===0||!day(row.date)||row.date.slice(0,7)!==state.config.period){fail('Invalid account movement: '+id);continue;}
    const m={property,book:id,account:account.id,externalId:row.externalKey,legacyKey:row.key,date:row.date,amount:row.amount,reference:row.reference??null,sourceHash:file.hash,bookHash:sourceHash,sourceEvidence:row.sourceEvidence??null};
    moves.push(m);history.movements.push(m);
   }
  }
  history.coveredBooks.push({id,sourceHash,receiptCount:proof.receipts.length,movementCount:moves.length});
  for(const r of proof.receipts){
   // Daily split allocations retain groupKey and externalKey. Non-daily receipts retain the account-prefixed key.
   const candidates=moves.filter(m=>r.sourceAccount?m.account===r.sourceAccount&&(r.externalKey?m.externalId===r.externalKey:m.legacyKey===(r.groupKey??r.key)):m.legacyKey===(r.groupKey??r.key));
   if(candidates.length!==1){fail('Receipt movement mapping requires review: '+id+'/'+r.id);continue;}
   const m=candidates[0];history.receipts.push({property,book:id,id:r.id,tenancy:r.tenancy,account:m.account,externalId:m.externalId,sourceHash, snapshot:r});
  }
 }
 const latest=books.filter(b=>b.state.issued).sort((a,b)=>b.state.config.period.localeCompare(a.state.config.period))[0];
 if(!latest?.state.close)fail('No closed source for carried reversal rights');
 else try{const next=nextPeriod(latest.state,latest.id);if(!Array.isArray(next.opening?.reversible))fail('Reversal rights unavailable');else history.reversible=next.opening.reversible;}catch{fail('Cannot establish carried reversal rights');}
 return history;
}
// Normalise only independently evidenced, unambiguous carried reversal rights. The source
// is the existing nextPeriod opening snapshot, not user-supplied refund instructions.
export function legacyReversalRights(history,{property,start}){
 const rights=[],issues=[],seen=new Set();const fail=m=>issues.push(m);
 if(!Array.isArray(history?.reversible)||!Array.isArray(history?.receipts))return {rights,issues:['Missing historical reversal source']};
 const minor=x=>Number.isSafeInteger(x)&&x>=0;
 const total=xs=>xs.reduce((a,b)=>a+b,0);
 for(const r of history.reversible??[]){
  const candidates=(history.receipts??[]).filter(x=>x.id===r.receiptNumber&&x.tenancy===r.tenancy&&x.snapshot?.key===r.key&&x.snapshot?.rail===r.rail&&x.snapshot?.date===r.date);
  if(candidates.length!==1){fail('Historical reversal receipt mapping requires review');continue;}
  const rec=candidates[0],snap=rec.snapshot,identity=JSON.stringify([rec.book,rec.id]);
  if(seen.has(identity)||rec.property!==property||!day(r.date)||r.date>=start||!minor(r.amount)||r.amount===0||!['rent','water','deposit','credit'].every(k=>minor(r[k])&&minor(snap[k])&&r[k]<=snap[k])||total([r.rent,r.water,r.deposit,r.credit])!==r.amount||r.amount>snap.amount||!Array.isArray(r.reopen)){fail('Invalid historical reversal remainder');continue;}
  const orig=Array.isArray(snap.allocations)?snap.allocations:snap.bill?[{bill:snap.bill,rent:snap.rent,water:snap.water}]:[];
  const ids=new Set();let valid=true;for(const p of r.reopen){const matches=orig.filter(a=>a.bill===p.id);if(!text(p.id)||ids.has(p.id)||p.tenancy!==r.tenancy||!text(p.reference)||!day(p.issueDate)||!day(p.due)||p.issueDate>=start||matches.length!==1||!['rent','water'].every(k=>minor(p[k])&&minor(matches[0][k])&&p[k]<=matches[0][k])||p.rent+p.water<=0){valid=false;break;}ids.add(p.id);}
  if(!valid||total(r.reopen.map(x=>x.rent))!==r.rent||total(r.reopen.map(x=>x.water))!==r.water){fail('Historical reversal allocation mapping requires review');continue;}
  seen.add(identity);rights.push({property,book:rec.book,receiptId:rec.id,tenancy:r.tenancy,account:rec.account,externalId:rec.externalId,legacyKey:r.key,rail:r.rail,date:r.date,amount:r.amount,deposit:r.deposit,credit:r.credit,reopen:r.reopen.map(p=>({id:p.id,reference:p.reference,issueDate:p.issueDate,due:p.due,rent:p.rent,water:p.water}))});
 }
 return {rights,issues};
}
// Complete account history, immutable documents and individually mapped active reversal rights.
export function validateLegacyHistory(history,{property,start,archive}){
 const issues=[],fail=x=>issues.push(x), movements=new Map(), receipts=new Set(), totals=new Map();
 if(history?.complete!==true||!Array.isArray(history.issues)||history.issues.length||!['movements','receipts','reversible','coveredBooks'].every(k=>Array.isArray(history?.[k])))return ['Incomplete historical receipt and movement coverage'];
 for(const issue of legacyReversalRights(history,{property,start}).issues)fail(issue);
 const books=new Map(archive.map(a=>[a.id,a]));
 const covered=new Map();
 for(const b of history.coveredBooks){
   if(covered.has(b.id)||books.get(b.id)?.sourceHash!==b.sourceHash||!Number.isSafeInteger(b.receiptCount)||b.receiptCount!==history.receipts.filter(r=>r.book===b.id).length||!Number.isSafeInteger(b.movementCount)||b.movementCount!==history.movements.filter(m=>m.book===b.id).length)fail('Historical book coverage mismatch');
   covered.set(b.id,b);
 }
 if(books.size!==archive.length||covered.size!==books.size||[...books.keys()].some(id=>!covered.has(id)))fail('Not all archived books are covered');
 for(const m of history.movements){
  if(m.property!==property||!text(m.account)||['bank','paybill'].includes(m.account)||!externalKeyValid(m.externalId)||!day(m.date)||m.date>=start||!Number.isSafeInteger(m.amount)||!m.amount||!hash(m.sourceHash)||!books.has(m.book)||books.get(m.book).sourceHash!==m.bookHash){fail('Invalid archived movement');continue;}
  const key=movementIdentity(m.account,m.externalId);if(movements.has(key))fail('Duplicate historical physical movement');else movements.set(key,m);
 }
 for(const r of history.receipts){
  const s=r.snapshot;const k=text(r.account)&&externalKeyValid(r.externalId)?movementIdentity(r.account,r.externalId):null;const m=movements.get(k);const id=JSON.stringify([r.book,r.id]);
  if(r.property!==property||!text(r.id)||!text(r.tenancy)||!m||m.book!==r.book||books.get(r.book)?.sourceHash!==r.sourceHash||s?.id!==r.id||s?.tenancy!==r.tenancy||s?.date!==m.date||!Number.isSafeInteger(s?.amount)||s.amount<=0||m.amount<=0){fail('Invalid archived receipt mapping');continue;}
  if(receipts.has(id))fail('Duplicate archived receipt identity');receipts.add(id);
  const n=(totals.get(k)??0)+s.amount;totals.set(k,n);if(!Number.isSafeInteger(n)||n>m.amount)fail('Archived receipts exceed original credit');
 }
 return issues;
}
