// S03 architecture spike. Synthetic data only. NOT imported by server or UI.
// Single append-only event authority inside a fresh, isolated SQLite fixture file.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
const fail = (condition, message) => { if (!condition) throw Error(message); };
const text = x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.length <= 180;
const money = x => Number.isSafeInteger(x) && x >= 0;
const day = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const stable = x => Array.isArray(x) ? x.map(stable) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])) : x;
const encode = x => JSON.stringify(stable(x));
const hash = x => createHash('sha256').update(encode(x)).digest('hex');
const key = (...parts) => JSON.stringify(parts);
const plus = (a,b) => { const n=a+b; fail(money(n),'Amount overflow or negative balance'); return n; };
const scope = x => fail(text(x.property) && text(x.tenancy),'Property and tenancy required');
const state = () => ({charges: new Map(), movements: new Map(), receipts: new Map(), deposits:new Map(), credits:new Map(), unallocated:new Map(), reversals:new Set()});
function apply(s, e) {
  const {kind, data:d}=e;
  if(kind==='charge') {
    scope(d); fail(text(d.id)&&day(d.due)&&day(d.issued)&&money(d.amount)&&d.amount>0,'Invalid charge');
    fail(!s.charges.has(d.id),'Duplicate charge');
    s.charges.set(d.id,{...d,paid:0});
  } else if(kind==='movement') {
    fail(text(d.property)&&text(d.account)&&text(d.transaction)&&text(d.evidence)&&day(d.date)&&money(d.amount)&&d.amount>0,'Invalid receiving evidence');
    const id=key(d.account,d.transaction); fail(!s.movements.has(id),'Duplicate receiving movement');
    fail(['rent','deposit','unallocated'].includes(d.purpose),'Unsupported movement');
    s.movements.set(id,d);
    if(d.purpose==='unallocated'){s.unallocated.set(id,d); return;}
    scope(d);
    const tenant=key(d.property,d.tenancy), allocations=[];
    let remaining=d.amount;
    if(d.purpose==='deposit'){s.deposits.set(tenant,plus(s.deposits.get(tenant)??0,remaining));remaining=0;}
    else {
      // Fixture policy: oldest original due date first, only already issued charges in this tenancy.
      const charges=[...s.charges.values()].filter(c=>c.property===d.property&&c.tenancy===d.tenancy&&c.issued<=d.date).sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id));
      for(const c of charges){const amount=Math.min(c.amount-c.paid,remaining);if(amount){c.paid=plus(c.paid,amount); allocations.push({id:c.id,amount});remaining-=amount;}}
      s.credits.set(tenant,plus(s.credits.get(tenant)??0,remaining));
    }
    s.receipts.set(id,{id:'PROOF-'+hash(id).slice(0,24),...d,allocations,credit:remaining,deposit:d.purpose==='deposit'?d.amount:0});
  } else if(kind==='reverse') {
    fail(text(d.account)&&text(d.transaction)&&text(d.original)&&text(d.evidence)&&text(d.property)&&day(d.date)&&money(d.amount)&&d.amount>0,'Invalid reversal evidence');
    const id=key(d.account,d.transaction), original=key(d.account,d.original);
    fail(!s.movements.has(id)&&!s.reversals.has(original),'Duplicate reversal');
    const r=s.receipts.get(original);fail(r&&r.property===d.property&&d.date>=r.date&&r.amount===d.amount,'Full original verified receipt required');
    const tenant=key(r.property,r.tenancy);
    for(const a of r.allocations){const c=s.charges.get(a.id);c.paid=plus(c.paid,-a.amount);}
    if(r.credit)s.credits.set(tenant,plus(s.credits.get(tenant)??0,-r.credit));
    if(r.deposit)s.deposits.set(tenant,plus(s.deposits.get(tenant)??0,-r.deposit));
    s.movements.set(id,d);s.reversals.add(original);
  } else throw Error('Unknown event');
}
export class ContinuousRentProof {
  constructor(path=':memory:') {
    // Named files must be explicitly identified as isolated architecture-spike fixtures.
    fail(path===':memory:'||path.endsWith('.houzey-proof.sqlite'),'Use only an isolated proof database');
    this.db=new DatabaseSync(path);
    this.db.exec('PRAGMA busy_timeout=3000;');
    const tables=this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    fail(tables.every(t=>t.name==='proof_event'),'Not a proof database');
    this.db.exec(`CREATE TABLE IF NOT EXISTS proof_event(seq INTEGER PRIMARY KEY, event_key TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
      CREATE TRIGGER IF NOT EXISTS proof_event_no_update BEFORE UPDATE ON proof_event BEGIN SELECT RAISE(ABORT,'immutable event'); END;
      CREATE TRIGGER IF NOT EXISTS proof_event_no_delete BEFORE DELETE ON proof_event BEGIN SELECT RAISE(ABORT,'immutable event'); END;`);
  }
  close(){this.db.close();}
  replay(){const s=state();for(const row of this.db.prepare('SELECT payload FROM proof_event ORDER BY seq').all())apply(s,JSON.parse(row.payload));return s;}
  append(events){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const s=this.replay();let added=0;
      const lookup=this.db.prepare('SELECT payload FROM proof_event WHERE event_key=?');
      const insert=this.db.prepare('INSERT INTO proof_event(event_key,payload) VALUES (?,?)');
      for(const e of events){const payload=encode({kind:e.kind,data:e.data});const prior=lookup.get(e.key);
        if(prior){fail(prior.payload===payload,'Conflicting replay; manual review required');continue;}
        apply(s,e);insert.run(e.key,payload);added++;}
      this.db.exec('COMMIT');return added;
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  // Only full-month, single fixed rent terms in this spike. Ambiguous or prorated terms fail closed.
  // A production adapter must use approved billing policy, readings, exact reference and scoped database records.
  issueMonth({property,period,asOf,terms}){
    const start=period+'-01';fail(text(property)&&day(start)&&day(asOf)&&asOf>=start&&Array.isArray(terms),'Invalid month');
    const next=new Date(Date.UTC(+period.slice(0,4),+period.slice(5,7),1)).toISOString().slice(0,10);
    const seen=new Set(), houses=new Set(), events=[];
    for(const t of terms){
      fail(text(t.tenancy)&&text(t.unit)&&day(t.start)&&(t.end==null||day(t.end)&&t.end>t.start)&&money(t.rent)&&Number.isInteger(t.dueDay)&&t.dueDay>=1&&t.dueDay<=28&&text(t.source),'Invalid approved term fixture');
      if(t.start>=next||t.end&&t.end<=start)continue;
      fail(t.start<=start&&(!t.end||t.end>=next),'Partial or changing term requires approved billing calculation');
      fail(!seen.has(t.tenancy)&&!houses.has(t.unit),'Overlapping tenancy or house');seen.add(t.tenancy);houses.add(t.unit);
      if(!t.rent)continue;
      const id=key(property,t.tenancy,period,'rent');
      events.push({key:key('charge',id),kind:'charge',data:{id,property,tenancy:t.tenancy,unit:t.unit,period,issued:start,due:period+'-'+String(t.dueDay).padStart(2,'0'),amount:t.rent,source:t.source}});
    }
    return this.append(events);
  }
  // Evidence is synthetic and supplied by the test harness, not user attestation or a provider API.
  verifiedFixture(d){fail(d.fixtureVerified===true,'Independent verified evidence fixture required');const {fixtureVerified,...data}=d;return this.append([{key:key('movement',d.account,d.transaction),kind:'movement',data}]);}
  reverseFixture(d){fail(d.fixtureVerified===true,'Verified debit fixture required');const {fixtureVerified,...data}=d;return this.append([{key:key('movement',d.account,d.transaction),kind:'reverse',data}]);}
  position(property,tenancy){const s=this.replay();const k=key(property,tenancy);const charges=[...s.charges.values()].filter(c=>c.property===property&&c.tenancy===tenancy).map(c=>({...c,outstanding:c.amount-c.paid}));return {charges,due:charges.reduce((n,c)=>plus(n,c.outstanding),0),deposit:s.deposits.get(k)??0,credit:s.credits.get(k)??0,receipts:[...s.receipts.entries()].filter(([,r])=>r.property===property&&r.tenancy===tenancy).map(([id,r])=>({...r,reversed:s.reversals.has(id)}))};}
  suspense(property){return [...this.replay().unallocated.values()].filter(r=>r.property===property);}
}
