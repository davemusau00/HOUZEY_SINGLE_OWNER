// Continuous rental candidate: durable SQLite REHEARSAL repository.
// Not wired to a production route. No legacy ledger or external channel writes.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { periodBounds, occurrenceKey } from '../../shared/continuous-rent-plan.mjs';
import { reconcilePlan } from '../../shared/occurrence-replay.mjs';
import { auditCutover } from '../../shared/cutover-audit.mjs';
import { mapLegacySuspense } from './legacy-suspense.mjs';
import { movementIdentity, externalKeyValid, validateLegacyHistory, legacyReversalRights } from './legacy-history.mjs';

const require = (condition,message) => { if(!condition) throw new Error(message); };
const text = x => typeof x==='string' && x.trim()===x && x.length>0 && x.length<=500 && !/[\x00-\x1f\x7f]/.test(x);
const minor = x => Number.isSafeInteger(x)&&x>=0;
const date = x => typeof x==='string' && /^20\d\d-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
const canonical = x => Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const json = x => JSON.stringify(canonical(x));
export const fingerprint = x => createHash('sha256').update(json(x)).digest('hex');
const key = (...x)=>fingerprint(x);
const sum = rows => {const n=rows.reduce((a,b)=>a+b,0);require(minor(n),'Amount overflow');return n;};
const parse = r => JSON.parse(r.payload);
const schema = `
CREATE TABLE IF NOT EXISTS continuous_meta (name TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS continuous_authority (property TEXT PRIMARY KEY, start_period TEXT NOT NULL, source_hash TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS continuous_charge (id TEXT PRIMARY KEY, property TEXT NOT NULL, tenancy TEXT NOT NULL, period TEXT NOT NULL, kind TEXT NOT NULL, due TEXT NOT NULL, issued TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), outstanding INTEGER NOT NULL CHECK(outstanding>=0 AND outstanding<=amount), payload TEXT NOT NULL, FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE INDEX IF NOT EXISTS continuous_debt ON continuous_charge(property,tenancy,due,issued,id);
CREATE UNIQUE INDEX IF NOT EXISTS continuous_occurrence ON continuous_charge(property,tenancy,period,kind) WHERE json_extract(payload,'$.opening') IS NULL;
CREATE TABLE IF NOT EXISTS continuous_hold (property TEXT NOT NULL,tenancy TEXT NOT NULL,deposit INTEGER NOT NULL CHECK(deposit>=0),credit INTEGER NOT NULL CHECK(credit>=0),PRIMARY KEY(property,tenancy),FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE TABLE IF NOT EXISTS continuous_evidence (id TEXT PRIMARY KEY, property TEXT NOT NULL, account TEXT NOT NULL, external_id TEXT NOT NULL, payload TEXT NOT NULL, imported_by TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','posted')), UNIQUE(account,external_id),FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE TABLE IF NOT EXISTS continuous_receipt (id TEXT PRIMARY KEY,evidence_id TEXT NOT NULL UNIQUE,property TEXT NOT NULL,tenancy TEXT NOT NULL,payload TEXT NOT NULL,FOREIGN KEY(evidence_id) REFERENCES continuous_evidence(id));
CREATE TABLE IF NOT EXISTS continuous_reversal (id TEXT PRIMARY KEY,receipt TEXT NOT NULL,payload TEXT NOT NULL,FOREIGN KEY(receipt) REFERENCES continuous_receipt(id));
CREATE TABLE IF NOT EXISTS continuous_legacy_movement (identity TEXT PRIMARY KEY,property TEXT NOT NULL,payload TEXT NOT NULL,FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE TABLE IF NOT EXISTS continuous_legacy_receipt (property TEXT NOT NULL,book TEXT NOT NULL,id TEXT NOT NULL,tenancy TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(property,book,id),FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE TABLE IF NOT EXISTS continuous_legacy_right (property TEXT NOT NULL,book TEXT NOT NULL,receipt_id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(property,book,receipt_id),FOREIGN KEY(property,book,receipt_id) REFERENCES continuous_legacy_receipt(property,book,id));
CREATE TABLE IF NOT EXISTS continuous_legacy_reversal (id TEXT PRIMARY KEY,property TEXT NOT NULL,book TEXT NOT NULL,receipt_id TEXT NOT NULL,evidence_id TEXT NOT NULL UNIQUE,payload TEXT NOT NULL,FOREIGN KEY(property,book,receipt_id) REFERENCES continuous_legacy_right(property,book,receipt_id),FOREIGN KEY(evidence_id) REFERENCES continuous_evidence(id));
CREATE TABLE IF NOT EXISTS continuous_suspense (evidence_id TEXT PRIMARY KEY,property TEXT NOT NULL,payload TEXT NOT NULL,FOREIGN KEY(evidence_id) REFERENCES continuous_evidence(id));
CREATE TABLE IF NOT EXISTS continuous_legacy_suspense (property TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(property,id),FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE TABLE IF NOT EXISTS continuous_legacy_allocation (property TEXT NOT NULL,suspense_id TEXT NOT NULL,tenancy TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(property,suspense_id),FOREIGN KEY(property,suspense_id) REFERENCES continuous_legacy_suspense(property,id));
CREATE TABLE IF NOT EXISTS continuous_refund (id TEXT PRIMARY KEY,evidence_id TEXT NOT NULL UNIQUE,property TEXT NOT NULL,tenancy TEXT NOT NULL,payload TEXT NOT NULL,FOREIGN KEY(evidence_id) REFERENCES continuous_evidence(id));
CREATE TABLE IF NOT EXISTS continuous_paid_expense (id TEXT PRIMARY KEY,property TEXT NOT NULL,expense_id TEXT NOT NULL,evidence_id TEXT NOT NULL UNIQUE,payload TEXT NOT NULL,UNIQUE(property,expense_id),FOREIGN KEY(property) REFERENCES continuous_authority(property),FOREIGN KEY(evidence_id) REFERENCES continuous_evidence(id));
CREATE TABLE IF NOT EXISTS continuous_job (property TEXT NOT NULL,period TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','blocked','complete')),attempts INTEGER NOT NULL DEFAULT 0,reason TEXT,completed_at TEXT,PRIMARY KEY(property,period),FOREIGN KEY(property) REFERENCES continuous_authority(property));
CREATE TABLE IF NOT EXISTS continuous_outbox (id TEXT PRIMARY KEY,property TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS continuous_delivery (event_id TEXT PRIMARY KEY,property TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('leased','retry','accepted','skipped','dead')),attempts INTEGER NOT NULL CHECK(attempts>0),lease_token TEXT,lease_until INTEGER,next_at INTEGER NOT NULL,provider_ref TEXT,FOREIGN KEY(event_id) REFERENCES continuous_outbox(id));
CREATE INDEX IF NOT EXISTS continuous_delivery_due ON continuous_delivery(property,status,next_at,lease_until);
CREATE TABLE IF NOT EXISTS continuous_audit (seq INTEGER PRIMARY KEY,property TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,at TEXT NOT NULL);
`;
const tables=['continuous_meta','continuous_authority','continuous_charge','continuous_hold','continuous_evidence','continuous_receipt','continuous_reversal','continuous_job','continuous_outbox','continuous_audit','continuous_legacy_movement','continuous_legacy_receipt','continuous_refund','continuous_delivery','continuous_suspense','continuous_legacy_right','continuous_legacy_reversal','continuous_legacy_suspense','continuous_legacy_allocation','continuous_paid_expense'];
const immutable=['continuous_authority','continuous_receipt','continuous_reversal','continuous_outbox','continuous_audit','continuous_legacy_movement','continuous_legacy_receipt','continuous_refund','continuous_suspense','continuous_legacy_right','continuous_legacy_reversal','continuous_legacy_suspense','continuous_legacy_allocation','continuous_paid_expense'];
export class ContinuousRepository {
  constructor(path=':memory:') {
    require(path===':memory:'||path.endsWith('.continuous-rehearsal.sqlite'),'Use a separate .continuous-rehearsal.sqlite file, never a live HOUZEY database');
    this.db=new DatabaseSync(path);
    try {
      this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
      const found=this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
      require(found.every(t=>tables.includes(t.name)),'Not a continuous rehearsal database');
      if(found.length)require(this.db.prepare("SELECT value FROM continuous_meta WHERE name='purpose'").get()?.value==='rehearsal-v1','Unknown database lineage');
      this.db.exec(schema);
      this.db.prepare('INSERT OR IGNORE INTO continuous_meta VALUES (?,?)').run('purpose','rehearsal-v1');
      for(const table of immutable)for(const action of ['UPDATE','DELETE'])this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_${action} BEFORE ${action} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable record'); END;`);
      this.db.exec(`CREATE TRIGGER IF NOT EXISTS continuous_charge_snapshot BEFORE UPDATE OF id,property,tenancy,period,kind,due,issued,amount,payload ON continuous_charge BEGIN SELECT RAISE(ABORT,'immutable charge'); END;
      CREATE TRIGGER IF NOT EXISTS continuous_charge_delete BEFORE DELETE ON continuous_charge BEGIN SELECT RAISE(ABORT,'immutable charge'); END;
      CREATE TRIGGER IF NOT EXISTS continuous_evidence_snapshot BEFORE UPDATE OF id,property,account,external_id,payload,imported_by ON continuous_evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
      CREATE TRIGGER IF NOT EXISTS continuous_evidence_delete BEFORE DELETE ON continuous_evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;`);
    }catch(e){this.db.close();throw e;}
  }
  close(){this.db.close();}
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  one(sql,...args){return this.db.prepare(sql).get(...args);}
  all(sql,...args){return this.db.prepare(sql).all(...args);}
  run(sql,...args){return this.db.prepare(sql).run(...args);}
  authority(property){const row=this.one('SELECT * FROM continuous_authority WHERE property=?',property);require(row,'Property is not staged in this rehearsal');return row;}
  audit(property,kind,payload,at){this.run('INSERT INTO continuous_audit(property,kind,payload,at) VALUES (?,?,?,?)',property,kind,json(payload),at);}
  notify(property,kind,id,payload,at){this.run('INSERT INTO continuous_outbox VALUES (?,?,?,?,?)',key(kind,id),property,kind,json(payload),at);}
  insertCharge(c){this.run('INSERT INTO continuous_charge VALUES (?,?,?,?,?,?,?,?,?,?)',c.id,c.property,c.tenancy,c.period,c.kind,c.due,c.issued,c.amount,c.amount,json(c));}
  hold(property,tenancy){return this.one('SELECT deposit,credit FROM continuous_hold WHERE property=? AND tenancy=?',property,tenancy)??{deposit:0,credit:0};}
  setHold(property,tenancy,deposit,credit){require(minor(deposit)&&minor(credit),'Invalid protected balance');this.run('INSERT INTO continuous_hold VALUES (?,?,?,?) ON CONFLICT(property,tenancy) DO UPDATE SET deposit=excluded.deposit,credit=excluded.credit',property,tenancy,deposit,credit);}
  // The snapshot is an explicit independently reviewed *rehearsal* input, not an authority switch in the live app.
  // Outstanding historical balances are imported as opening obligations, not as new full original bills.
  stageOpening({property,startPeriod,source,sourceHash,reviewer,at}){
    const {start}=periodBounds(startPeriod);
    require(text(property)&&text(reviewer)&&date(at)&&at>=start&&sourceHash===fingerprint(source),'Invalid or changed opening manifest');
    require(source.property===property&&Array.isArray(source.bills)&&Array.isArray(source.holds)&&Array.isArray(source.accounts)&&source.accounts.length&&source.accounts.every(text)&&new Set(source.accounts).size===source.accounts.length,'Incomplete opening manifest');
    require(source.accounts.length<=20&&Array.isArray(source.unresolved)&&source.unresolved.length===0,'Resolve all unsupported opening items first');
    require(auditCutover(source,source).passed,'Invalid opening identities');
    require(source.bills.every(b=>b.property===property&&date(b.issueDate)&&date(b.due)&&b.issueDate<start&&text(b.reference)), 'Invalid historical bill');
    require(source.holds.every(h=>h.property===property),'Opening hold scope mismatch');
    require(Array.isArray(source.archive)&&source.archive.every(a=>text(a.id)&&/^[a-f0-9]{64}$/.test(a.sourceHash)),'Missing archive provenance');
    if(source.history)require(validateLegacyHistory(source.history,{property,start,archive:source.archive}).length===0,'Invalid or unsupported legacy history');
    if(source.legacySuspense){
      const items=source.legacySuspense;require(Array.isArray(items),'Invalid historical suspense');
      const rows=items.map(x=>({id:x.id,key:x.externalId,groupKey:source.history?.movements?.find(m=>movementIdentity(m.account,m.externalId)===x.movement)?.legacyKey,date:x.date,amount:x.amount}));
      const mapped=mapLegacySuspense(rows,source.history,{property,total:sum(items.map(x=>x.amount)),accounts:source.accounts});
      require(!mapped.issues.length&&json(mapped.items)===json(items),'Historical suspense mapping mismatch');
    }
    return this.tx(()=>{
      const existing=this.one('SELECT * FROM continuous_authority WHERE property=?',property);
      if(existing){require(existing.source_hash===sourceHash&&existing.start_period===startPeriod,'Opening authority already exists with different source');return false;}
      this.run('INSERT INTO continuous_authority VALUES (?,?,?,?)',property,startPeriod,sourceHash,json({source,reviewer,at}));
      for(const b of source.bills)for(const [kind,amount] of [['rent',b.rent],['utility',b.water]])if(amount)this.insertCharge({id:key('opening',property,b.tenancy,b.id,kind),legacyId:b.id,property,tenancy:b.tenancy,period:b.issueDate.slice(0,7),kind,due:b.due,issued:b.issueDate,amount,reference:b.reference,opening:true});
      for(const h of source.holds)this.setHold(property,h.tenancy,h.deposit,h.credit);
      if(source.history){
        for(const m of source.history.movements){
          require(!this.one('SELECT id FROM continuous_evidence WHERE account=? AND upper(external_id)=?',m.account,m.externalId.toUpperCase()),'Historical movement already staged in continuous ledger');
          this.run('INSERT INTO continuous_legacy_movement VALUES (?,?,?)',movementIdentity(m.account,m.externalId),property,json(m));
        }
        for(const r of source.history.receipts)this.run('INSERT INTO continuous_legacy_receipt VALUES (?,?,?,?,?)',property,r.book,r.id,r.tenancy,json(r));
        const rights=legacyReversalRights(source.history,{property,start});require(!rights.issues.length,'Historical reversal rights unavailable');
        for(const r of rights.rights){require(source.accounts.includes(r.account),'Historical reversal account outside opening scope');this.run('INSERT INTO continuous_legacy_right VALUES (?,?,?,?)',property,r.book,r.receiptId,json(r));}
        const actualHistory=this.archivedHistory(property);
        const sorted=items=>items.map(json).sort();
        require(json(sorted(actualHistory.movements))===json(sorted(source.history.movements))&&json(sorted(actualHistory.receipts))===json(sorted(source.history.receipts)),'Historical archive parity failed');
      }
      for(const row of source.legacySuspense??[])this.run('INSERT INTO continuous_legacy_suspense VALUES (?,?,?)',property,row.id,json(row));
      require(json(this.legacyUnallocated(property))===json([...(source.legacySuspense??[])].sort((a,b)=>a.id.localeCompare(b.id))),'Historical suspense parity failed');
      // Independently reconstruct rows from the actual written tables, not the input manifest.
      const actual=this.openingPosition(property);
      require(auditCutover(source,actual).passed,'Written opening rows do not reconcile');
      this.audit(property,'opening-staged',{sourceHash,reviewer,startPeriod},at);return true;
    });
  }
  archivedHistory(property,tenancy=null){
    this.authority(property);
    const args=tenancy==null?[property]:[property,tenancy];
    const receipts=this.all('SELECT payload FROM continuous_legacy_receipt WHERE property=?'+(tenancy==null?'':' AND tenancy=?')+' ORDER BY book,id',...args).map(parse);
    // Tenant callers must not receive raw bank movements or another tenant's receipt.
    return {receipts,...(tenancy==null?{movements:this.all('SELECT payload FROM continuous_legacy_movement WHERE property=? ORDER BY identity',property).map(parse)}:{})};
  }
  openingPosition(property){
    const byId=new Map();for(const row of this.all('SELECT * FROM continuous_charge WHERE property=?',property)){
      const c=parse(row);if(!c.opening||c.reopened)continue;const k=key(c.tenancy,c.legacyId);
      const b=byId.get(k)??{id:c.legacyId,property,tenancy:c.tenancy,issueDate:c.issued,due:c.due,reference:c.reference,rent:0,water:0};b[c.kind==='rent'?'rent':'water']+=row.outstanding;byId.set(k,b);
    }
    const holds=this.all('SELECT * FROM continuous_hold WHERE property=?',property).map(r=>({...r}));return {bills:[...byId.values()],holds};
  }
  queueMonth(property,period){periodBounds(period);return this.tx(()=>{const a=this.authority(property);require(period>=a.start_period,'Cannot issue a period before cutover');return this.run("INSERT OR IGNORE INTO continuous_job(property,period,status) VALUES (?,?,'pending')",property,period).changes;});}
  job(property,period){return this.one('SELECT * FROM continuous_job WHERE property=? AND period=?',property,period);}
  pendingJobs(property){this.authority(property);return this.all("SELECT * FROM continuous_job WHERE property=? AND status<>'complete' ORDER BY period",property);}
  // A plan must come from the scoped existing billing-policy adapter. Recompute on retry; no browser payload is accepted here.
  // Transactional issuance and outbox are atomic; no external delivery is done by this repository.
  applyMonth(property,period,plan,asOf){
    const {start,next}=periodBounds(period);require(date(asOf)&&asOf>=start,'Period not yet eligible');
    return this.tx(()=>{
      const a=this.authority(property);require(period>=a.start_period&&this.job(property,period),'Month not queued');
      require(plan.property===property&&plan.period===period&&plan.asOf===asOf&&Array.isArray(plan.charges),'Wrong scoped plan');
      const prior=this.all('SELECT * FROM continuous_charge WHERE property=? AND period=?',property,period).map(parse).filter(c=>!c.opening);
      const approvedAccounts=JSON.parse(a.payload).source.accounts;
      for(const c of plan.charges){require(c.property===property&&c.period===period&&c.id===occurrenceKey(property,c.tenancy,period,c.kind)&&text(c.tenancy)&&text(c.unit)&&['rent','utility'].includes(c.kind)&&minor(c.amount)&&c.amount>0&&date(c.due)&&c.due>=start&&c.due<next&&c.issued===asOf&&date(c.from)&&c.from>=start&&c.from<=asOf&&date(c.until)&&c.until>c.from&&c.until<=next&&approvedAccounts.includes(c.account)&&text(c.channel)&&text(c.reference)&&text(c.paybill),'Invalid or unapproved planned charge');}
      const result=reconcilePlan(plan,prior);
      // A previously issued occurrence that vanished from the plan needs explicit correction.
      const ids=new Set(plan.charges.map(c=>c.id));const missing=prior.filter(c=>!ids.has(c.id));
      if(!result.ready||missing.length){const reason=missing.length?'Previously issued occurrence missing from revised plan':result.reason;this.run("UPDATE continuous_job SET status='blocked',attempts=attempts+1,reason=? WHERE property=? AND period=?",reason,property,period);return {status:'blocked',reason};}
      for(const c of result.newCharges){this.insertCharge(c);this.notify(property,'charge-issued',c.id,{charge:c.id,tenancy:c.tenancy},asOf);}
      this.run("UPDATE continuous_job SET status='complete',attempts=attempts+1,reason=NULL,completed_at=? WHERE property=? AND period=?",asOf,property,period);
      if(result.newCharges.length)this.audit(property,'charges-issued',{period,ids:result.newCharges.map(c=>c.id)},asOf);
      return {status:'complete',issued:result.newCharges.length};
    });
  }
  // Evidence is imported from a trusted server-side adapter; no self-attestation field or browser route.
  stageEvidence(e,importer){
    require(text(importer)&&text(e.property)&&text(e.account)&&externalKeyValid(e.externalId)&&text(e.reference)&&text(e.sourceId)&&/^[a-f0-9]{64}$/.test(e.sourceHash)&&date(e.date)&&minor(e.amount)&&e.amount>0&&['credit','debit'].includes(e.direction),'Invalid receiving evidence');
    const a=this.authority(e.property);require(JSON.parse(a.payload).source.accounts.includes(e.account),'Receiving account outside opening scope');
    require(e.date>=a.start_period+'-01','Evidence predates cutover; historical review required');
    const id=key('evidence',e.account,e.externalId);
    return this.tx(()=>{
      require(!this.one('SELECT identity FROM continuous_legacy_movement WHERE identity=?',movementIdentity(e.account,e.externalId)),'Movement already exists in historical books');
      const old=this.one('SELECT * FROM continuous_evidence WHERE account=? AND upper(external_id)=?',e.account,e.externalId.toUpperCase());if(old){require(old.payload===json(e),'Conflicting bank movement');return old.id;}
      this.run('INSERT INTO continuous_evidence VALUES (?,?,?,?,?,?,?)',id,e.property,e.account,e.externalId,json(e),importer,'pending');this.audit(e.property,'evidence-staged',{id,importer},e.date);return id;});
  }
  // Verify a real incoming movement without guessing its tenant. The entire amount remains
  // in suspense until a later independently reviewed, exact mapping allocates it.
  verifyUnallocated({property,evidenceId,reviewer,at,reason}){
    require(text(reviewer)&&date(at)&&text(reason),'Unallocated review requires a reason');
    return this.tx(()=>{
      const ev=this.one('SELECT * FROM continuous_evidence WHERE id=? AND property=?',evidenceId,property);require(ev,'Evidence unavailable');const e=parse(ev);
      require(ev.imported_by!==reviewer&&e.direction==='credit'&&at>=e.date,'Independent incoming evidence review required');
      const record={property,evidenceId,reviewer,at,reason,amount:e.amount,account:e.account,externalId:e.externalId};
      const old=this.one('SELECT payload FROM continuous_suspense WHERE evidence_id=?',evidenceId);if(old){require(old.payload===json(record),'Conflicting unallocated review');return parse(old);}
      require(ev.status==='pending','Evidence already used');
      this.run('INSERT INTO continuous_suspense VALUES (?,?,?)',evidenceId,property,json(record));
      this.run("UPDATE continuous_evidence SET status='posted' WHERE id=?",evidenceId);
      this.audit(property,'credit-held-unallocated',record,at);return record;
    });
  }
  unallocated(property){this.authority(property);return this.all('SELECT s.payload FROM continuous_suspense s LEFT JOIN continuous_receipt r ON r.evidence_id=s.evidence_id WHERE s.property=? AND r.id IS NULL ORDER BY s.evidence_id',property).map(parse);}
  legacyUnallocated(property){this.authority(property);return this.all('SELECT s.payload FROM continuous_legacy_suspense s LEFT JOIN continuous_legacy_allocation a ON a.property=s.property AND a.suspense_id=s.id WHERE s.property=? AND a.suspense_id IS NULL ORDER BY s.id',property).map(parse);}
  // Historical cash already belongs to the reviewed opening bank balance. Matching it changes only debt and holds.
  // Keep original value date, separate allocation date and immutable identity. Full part only; no automatic split.
  allocateLegacySuspense({property,id,tenancy,reviewer,at,approvedReference}){
    require(text(tenancy)&&text(reviewer)&&date(at),'Invalid historical allocation review');
    return this.tx(()=>{
      const a=this.authority(property),row=this.one('SELECT payload FROM continuous_legacy_suspense WHERE property=? AND id=?',property,id);require(row,'Historical suspense unavailable');
      const s=parse(row);require(at>=a.start_period+'-01'&&approvedReference===s.reference,'Exact historical reference review required');
      const prior=this.one('SELECT payload FROM continuous_legacy_allocation WHERE property=? AND suspense_id=?',property,id);
      if(prior){const p=parse(prior);require(p.tenancy===tenancy,'Historical funds already assigned');return p;}
      const held=this.hold(property,tenancy);let remaining=s.amount;const allocations=[];
      for(const c of this.all('SELECT * FROM continuous_charge WHERE property=? AND tenancy=? AND issued<=? AND outstanding>0 ORDER BY due,issued,id',property,tenancy,at)){
        const amount=Math.min(remaining,c.outstanding);if(amount){this.run('UPDATE continuous_charge SET outstanding=outstanding-? WHERE id=?',amount,c.id);allocations.push({charge:c.id,kind:c.kind,amount});remaining-=amount;}
      }
      this.setHold(property,tenancy,held.deposit,sum([held.credit,remaining]));
      const record={id:'REHEARSAL-ALLOC-'+key(property,id).slice(0,24),property,suspenseId:id,tenancy,date:s.date,at,amount:s.amount,reference:s.reference,externalId:s.externalId,account:s.account,allocations,credit:remaining,reviewer,historicalCash:true};
      this.run('INSERT INTO continuous_legacy_allocation VALUES (?,?,?,?)',property,id,tenancy,json(record));this.audit(property,'historical-credit-allocated',record,at);this.notify(property,'receipt-posted',record.id,{receipt:record.id,tenancy},at);return record;
    });
  }
  // Review must be independently authorised by the caller's server policy. Repository enforces actor distinction and scope.
  postReceipt({property,evidenceId,tenancy,reviewer,at,purpose='rent',approvedReference,expectedPreview=null}){
    require(text(reviewer)&&text(tenancy)&&date(at)&&['rent','deposit'].includes(purpose),'Invalid payment review');
    return this.tx(()=>{
      const evidence=this.one('SELECT * FROM continuous_evidence WHERE id=? AND property=?',evidenceId,property);require(evidence,'Evidence unavailable');const e=parse(evidence);
      require(evidence.imported_by!==reviewer&&e.direction==='credit'&&at>=e.date,'Independent credit evidence review required');
      require(approvedReference===e.reference&&text(approvedReference),'Exact approved reference match required');
      const existing=this.one('SELECT * FROM continuous_receipt WHERE evidence_id=?',evidenceId);
      if(existing){const r=parse(existing);require(r.tenancy===tenancy&&r.purpose===purpose,'Payment already posted to different scope');return r;}
      const suspense=this.one('SELECT payload FROM continuous_suspense WHERE evidence_id=? AND property=?',evidenceId,property);
      require(evidence.status==='pending'||(evidence.status==='posted'&&suspense&&parse(suspense).at<=at),'Evidence already used');
      const debts=this.all('SELECT * FROM continuous_charge WHERE property=? AND tenancy=? AND issued<=? AND outstanding>0 ORDER BY due,issued,id',property,tenancy,e.date);
      // The approved mapping must be resolved server-side. Opening historical debt may have a different reference.
      // Fixed oldest-due allocation is a rehearsal policy. Production policy must be separately approved.
      let remaining=e.amount;const allocations=[];
      const held=this.hold(property,tenancy);
      if(expectedPreview!==null){
        const snapshot={property,evidenceId,tenancy,purpose,asOf:at,evidence:e,status:evidence.status,debts:debts.map(({id,kind,due,issued,outstanding})=>({id,kind,due,issued,outstanding})),held};
        require(expectedPreview===fingerprint(snapshot),'Payment or balance changed; review again');
      }
      if(purpose==='rent'){for(const c of debts){const amount=Math.min(c.outstanding,remaining);if(!amount)break;this.run('UPDATE continuous_charge SET outstanding=outstanding-? WHERE id=?',amount,c.id);allocations.push({charge:c.id,amount,kind:c.kind});remaining-=amount;}}
      const deposit=purpose==='deposit'?e.amount:0,credit=purpose==='rent'?remaining:0;
      this.setHold(property,tenancy,sum([held.deposit,deposit]),sum([held.credit,credit]));
      const id='REHEARSAL-RCT-'+key(property,evidenceId).slice(0,24);const receipt={id,property,tenancy,purpose,evidenceId,account:e.account,externalId:e.externalId,reference:e.reference,date:e.date,amount:e.amount,allocations,deposit,credit,reviewer,at};
      this.run('INSERT INTO continuous_receipt VALUES (?,?,?,?,?)',id,evidenceId,property,tenancy,json(receipt));this.run("UPDATE continuous_evidence SET status='posted' WHERE id=?",evidenceId);
      this.audit(property,'receipt-posted',receipt,at);this.notify(property,'receipt-posted',id,{receipt:id,tenancy},at);return receipt;
    });
  }
  // Partial reversals use an explicit reviewed split across the original receipt's remaining allocations/holds.
  reverseReceipt({property,evidenceId,receiptId,reviewer,at,allocations=[],credit=0,deposit=0}){
    require(text(reviewer)&&date(at)&&Array.isArray(allocations)&&minor(credit)&&minor(deposit),'Invalid reversal review');
    return this.tx(()=>{
      const ev=this.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);const original=this.one('SELECT * FROM continuous_receipt WHERE property=? AND id=?',property,receiptId);require(ev&&original,'Reversal source unavailable');
      const e=parse(ev),r=parse(original),id=key('reversal',evidenceId);const reversal={id,property,receipt:receiptId,evidenceId,allocations,credit,deposit,reviewer,at};
      require(ev.imported_by!==reviewer&&e.direction==='debit'&&e.account===r.account&&e.date>=r.date&&at>=e.date&&e.reference===r.externalId,'Independent linked debit evidence required');
      const prior=this.one('SELECT payload FROM continuous_reversal WHERE id=?',id);if(prior){require(prior.payload===json(reversal),'Conflicting reversal retry');return parse(prior);}
      require(ev.status==='pending','Reversal evidence already used');
      require(allocations.every(a=>text(a.charge)&&minor(a.amount)&&a.amount>0)&&new Set(allocations.map(a=>a.charge)).size===allocations.length,'Invalid reversal allocations');
      require(sum([...allocations.map(a=>a.amount),credit,deposit])===e.amount,'Reversal does not match debit amount');
      const previous=this.all('SELECT payload FROM continuous_reversal WHERE receipt=?',receiptId).map(parse);
      require(sum([...previous.map(x=>x.credit),credit])<=r.credit&&sum([...previous.map(x=>x.deposit),deposit])<=r.deposit,'Protected reversal exceeds original receipt');
      for(const a of allocations){const orig=r.allocations.find(x=>x.charge===a.charge);require(orig&&sum([...previous.flatMap(x=>x.allocations.filter(y=>y.charge===a.charge).map(y=>y.amount)),a.amount])<=orig.amount,'Reversal exceeds original allocation');const c=this.one('SELECT * FROM continuous_charge WHERE id=? AND property=? AND tenancy=?',a.charge,property,r.tenancy);require(c&&c.outstanding+a.amount<=c.amount,'Charge reversal would exceed original amount');this.run('UPDATE continuous_charge SET outstanding=outstanding+? WHERE id=?',a.amount,a.charge);}
      const held=this.hold(property,r.tenancy);this.setHold(property,r.tenancy,held.deposit-deposit,held.credit-credit);
      this.run('INSERT INTO continuous_reversal VALUES (?,?,?)',id,receiptId,json(reversal));this.run("UPDATE continuous_evidence SET status='posted' WHERE id=?",evidenceId);this.audit(property,'receipt-reversed',reversal,at);this.notify(property,'receipt-reversed',id,{receipt:receiptId,tenancy:r.tenancy},at);return reversal;
    });
  }
  // A legacy receipt remains immutable. A reviewed debit reopens only its carried
  // allocation remainder as a linked correction, including a fully settled old bill.
  reverseLegacyReceipt({property,book,receiptId,evidenceId,reviewer,at,allocations=[],credit=0,deposit=0}){
    require(text(reviewer)&&date(at)&&Array.isArray(allocations)&&minor(credit)&&minor(deposit),'Invalid historical reversal review');
    return this.tx(()=>{
      const row=this.one('SELECT payload FROM continuous_legacy_right WHERE property=? AND book=? AND receipt_id=?',property,book,receiptId),ev=this.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);require(row&&ev,'Historical reversal source unavailable');
      const r=parse(row),e=parse(ev),id=key('legacy-reversal',evidenceId);
      const reversal={id,property,book,receiptId,evidenceId,tenancy:r.tenancy,reviewer,at,date:e.date,amount:e.amount,allocations,credit,deposit};
      require(ev.imported_by!==reviewer&&e.direction==='debit'&&e.account===r.account&&e.date>=r.date&&at>=e.date&&e.reference===r.externalId,'Independent linked historical debit evidence required');
      const old=this.one('SELECT payload FROM continuous_legacy_reversal WHERE id=?',id);if(old){require(old.payload===json(reversal),'Conflicting historical reversal retry');return parse(old);}
      require(ev.status==='pending'&&Date.parse(e.date)-Date.parse(r.date)<=185*86400000,'Historical reversal requires review or is expired');
      require(allocations.every(a=>text(a.bill)&&['rent','utility'].includes(a.kind)&&minor(a.amount)&&a.amount>0)&&new Set(allocations.map(a=>json([a.bill,a.kind]))).size===allocations.length,'Invalid historical reversal allocations');
      require(sum([...allocations.map(a=>a.amount),credit,deposit])===e.amount,'Historical reversal does not match debit');
      const prior=this.all('SELECT payload FROM continuous_legacy_reversal WHERE property=? AND book=? AND receipt_id=?',property,book,receiptId).map(parse);
      require(sum([...prior.map(x=>x.amount),e.amount])<=r.amount&&sum([...prior.map(x=>x.credit),credit])<=r.credit&&sum([...prior.map(x=>x.deposit),deposit])<=r.deposit,'Historical reversal exceeds carried remainder');
      for(const a of allocations){const original=r.reopen.find(x=>x.id===a.bill);const k=a.kind==='rent'?'rent':'water';require(original&&sum([...prior.flatMap(x=>x.allocations.filter(y=>y.bill===a.bill&&y.kind===a.kind).map(y=>y.amount)),a.amount])<=original[k],'Historical reversal exceeds carried allocation');
        this.insertCharge({id:key('legacy-reopened',id,a.bill,a.kind),property,tenancy:r.tenancy,legacyId:a.bill,period:original.issueDate.slice(0,7),kind:a.kind,issued:e.date,originalIssueDate:original.issueDate,due:original.due,amount:a.amount,reference:original.reference,opening:true,reopened:true,reversal:id});}
      const held=this.hold(property,r.tenancy);this.setHold(property,r.tenancy,held.deposit-deposit,held.credit-credit);
      this.run('INSERT INTO continuous_legacy_reversal VALUES (?,?,?,?,?,?)',id,property,book,receiptId,evidenceId,json(reversal));this.run("UPDATE continuous_evidence SET status='posted' WHERE id=?",evidenceId);this.audit(property,'historical-receipt-reversed',reversal,at);this.notify(property,'receipt-reversed',id,{receipt:receiptId,tenancy:r.tenancy},at);return reversal;
    });
  }
  // Reviewed protected-fund refund. Never a rent expense, never a fabricated bank movement.
  // Caller must bind verified beneficiary identity and an independent policy decision before production use.
  refundHold({property,evidenceId,tenancy,reviewer,at,kind,beneficiaryProof}){
    require(text(tenancy)&&text(reviewer)&&date(at)&&['deposit','credit'].includes(kind)&&text(beneficiaryProof),'Refund review requires verified beneficiary evidence');
    return this.tx(()=>{
      const ev=this.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);require(ev,'Refund evidence unavailable');const e=parse(ev);
      require(ev.imported_by!==reviewer&&e.direction==='debit'&&at>=e.date,'Independent outgoing evidence review required');
      const id=key('refund',evidenceId),refund={id,property,tenancy,evidenceId,reviewer,at,kind,beneficiaryProof,amount:e.amount,date:e.date,account:e.account,externalId:e.externalId};
      const old=this.one('SELECT payload FROM continuous_refund WHERE id=?',id);if(old){require(old.payload===json(refund),'Conflicting refund retry');return parse(old);}
      require(ev.status==='pending','Refund evidence already used');
      const held=this.hold(property,tenancy);require(held[kind]>=e.amount,'Refund exceeds protected balance');
      this.setHold(property,tenancy,held.deposit-(kind==='deposit'?e.amount:0),held.credit-(kind==='credit'?e.amount:0));
      this.run('INSERT INTO continuous_refund VALUES (?,?,?,?,?)',id,evidenceId,property,tenancy,json(refund));
      this.run("UPDATE continuous_evidence SET status='posted' WHERE id=?",evidenceId);
      this.audit(property,'protected-refund',refund,at);this.notify(property,'protected-refund',id,{refund:id,tenancy},at);return refund;
    });
  }
  // Rehearsal-only exact repair invoice settlement. Source approval comes from the scoped original register.
  settleRepairExpense({property,evidenceId,expense,reviewer,at,expectedPreview}){
    require(text(reviewer)&&date(at)&&text(expense?.id)&&text(expense?.repair)&&text(expense?.reference)&&text(expense?.title)&&minor(expense?.amount)&&expense.amount>0&&expense.status==='approved','Approved linked repair expense required');
    return this.tx(()=>{
      const authority=this.authority(property);require(typeof expense.at==='string'&&date(expense.at.slice(0,10))&&expense.at.slice(0,10)>=authority.start_period+'-01','Historical expense requires migration review');const ev=this.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);require(ev,'Expense evidence unavailable');const e=parse(ev);
      require(ev.imported_by!==reviewer&&e.direction==='debit'&&e.classification==='repair_debit'&&e.date<=at&&e.amount===expense.amount&&e.reference===expense.reference,'Independent exact repair debit evidence required');
      const prior=this.one('SELECT payload FROM continuous_paid_expense WHERE property=? AND expense_id=?',property,expense.id);
      require(!prior&&ev.status==='pending','Expense or evidence already settled');
      require(expectedPreview===fingerprint({property,evidenceId,e,expense,at}),'Expense or evidence changed; review again');
      const result={id:'REHEARSAL-EXP-'+key(property,expense.id,evidenceId).slice(0,24),property,expenseId:expense.id,repair:expense.repair,title:expense.title,amount:e.amount,reference:e.reference,date:e.date,at,account:e.account,evidenceId,reviewer};
      this.run('INSERT INTO continuous_paid_expense VALUES (?,?,?,?,?)',result.id,property,expense.id,evidenceId,json(result));
      this.run("UPDATE continuous_evidence SET status='posted' WHERE id=?",evidenceId);this.audit(property,'repair-expense-settled',result,at);return result;
    });
  }
  position(property,tenancy){this.authority(property);const charges=this.all('SELECT * FROM continuous_charge WHERE property=? AND tenancy=? ORDER BY due,id',property,tenancy).map(r=>({...parse(r),outstanding:r.outstanding}));const receipts=this.all('SELECT payload FROM continuous_receipt WHERE property=? AND tenancy=?',property,tenancy).map(parse);return {charges,due:sum(charges.map(c=>c.outstanding)),...this.hold(property,tenancy),receipts};}
}
