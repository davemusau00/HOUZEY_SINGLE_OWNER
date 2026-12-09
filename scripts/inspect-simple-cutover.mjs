// Run on an isolated restored copy, NOT a live database. Output is sensitive; never commit it.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { publishedProof } from '../server/books/accounting.mjs';
import { nextPeriod } from '../server/books/rollover.mjs';
import { extractLegacyHistory } from '../server/continuous/legacy-history.mjs';
import { auditCutover } from '../shared/cutover-audit.mjs';
const [dbPath,output]=process.argv.slice(2);
if(!dbPath||!output||!dbPath.endsWith('.rehearsal.sqlite'))throw Error('Usage: node scripts/inspect-simple-cutover.mjs <isolated-copy.rehearsal.sqlite> <new-output.json>');
const db=new DatabaseSync(dbPath,{readOnly:true});
try{
  const rows=db.prepare("select b.id,coalesce(b.property_id,json_extract(b.state_json,'$.opening.rootId'),b.id) as property,b.state_json from pilot_book b order by json_extract(b.state_json,'$.config.period') desc,b.id").all();
  const groups=Map.groupBy(rows,r=>r.property), result={status:'review_required',properties:[],bills:[],holds:[],issues:[],archive:[]};
  for(const [property,books] of groups){
    const decoded=books.map(b=>({...b,state:JSON.parse(b.state_json)}));
    const issued=decoded.filter(b=>b.state.issued);
    const latest=issued[0];
    for(const b of decoded)result.archive.push({property,book:b.id,period:b.state.config.period,sourceHash:createHash('sha256').update(b.state_json).digest('hex'),closed:!!b.state.close,closeDigest:b.state.close?.digest??null});
    if(!latest){result.issues.push({property,reason:'No issued financial source. Verify opening obligations and protected funds.'});continue;}
    if(decoded[0].id!==latest.id)result.issues.push({property,reason:'Newer unissued source exists. Review pending setup before migration.'});
    if(issued.filter(b=>b.state.config.period===latest.state.config.period).length!==1){result.issues.push({property,reason:'Ambiguous latest issued month'});continue;}
    const proof=publishedProof(latest.state);
    if(!Array.isArray(proof?.outstandingBills)||!Array.isArray(proof?.tenantHolds)){result.issues.push({property,reason:'Missing published position'});continue;}
    const bills=proof.outstandingBills.map(r=>({...r,property})),holds=proof.tenantHolds.map(r=>({...r,property}));
    result.bills.push(...bills);result.holds.push(...holds);
    const due=bills.reduce((n,r)=>n+r.rent+r.water,0);
    if(!Number.isSafeInteger(due)||due!==proof.totals.due)result.issues.push({property,reason:'Outstanding obligations do not tie to published total'});
    // Preserve source evidence and reporting facts; do not treat an open proof as reconciled cash.
    const history=extractLegacyHistory(property,decoded.map(b=>({...b,sourceHash:createHash('sha256').update(b.state_json).digest('hex')})),publishedProof,nextPeriod);
    result.properties.push({property,history,book:latest.id,period:latest.state.config.period,closed:!!latest.state.close,totals:proof.totals,receivingAccounts:proof.receivingAccounts??null,cash:proof.cash,unallocated:proof.unallocated??[],reversalRemainders:proof.reversalRemainders??[],blockers:proof.blockers??[],receipts:proof.receipts.map(r=>({id:r.id,key:r.key,date:r.date,rail:r.rail,amount:r.amount,tenancy:r.tenancy,allocations:r.allocations,evidence:r.evidence}))});
  }
  result.identityAudit=auditCutover(result,result);
  // A self-check does not verify a target ledger or permit cutover.
  writeFileSync(output,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
  console.log(`Inventory written: ${result.properties.length} properties, ${result.bills.length} outstanding bills, ${result.issues.length} review items. No database writes. Cutover not approved.`);
}finally{db.close();}
