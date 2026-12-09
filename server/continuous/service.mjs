// Rehearsal orchestration. Dependency ports must be bound to existing authenticated HOUZEY services
// before production use. No HTTP endpoints, automatic real messages, or runtime registration.
import { kenyaDate, periodBounds } from '../../shared/continuous-rent-plan.mjs';
const check=(v,m)=>{if(!v)throw Error(m);};
const sameScope=(a,b)=>a.id===b.id&&a.version===b.version&&a.member.subject===b.member.subject&&a.member.role===b.member.role&&a.member.scope===b.member.scope&&a.member.id===b.member.id;
const monthAfter=period=>periodBounds(period).next.slice(0,7);
export function catchupPeriods(start,current,limit=24){
  periodBounds(start);periodBounds(current);check(Number.isInteger(limit)&&limit>0&&limit<=120,'Invalid catch-up bound');
  const months=[];for(let p=start;p<=current;p=monthAfter(p)){check(months.length<limit,'Catch-up exceeds reviewed limit');months.push(p);}return months;
}
export class ContinuousService {
  constructor(repository,{loadScope,planFor,loadEvidence,resolveReference,resolveRefund=null,now=()=>new Date(),systemActor}){
    check([loadScope,planFor,loadEvidence,resolveReference,now].every(x=>typeof x==='function')&&typeof systemActor==='string'&&systemActor.length,'Trusted server ports required');
    check(resolveRefund===null||typeof resolveRefund==='function','Invalid refund policy adapter');
    Object.assign(this,{repository,loadScope,planFor,loadEvidence,resolveReference,resolveRefund,now,systemActor});
  }
  async scope(actor,property,roles){const s=await this.loadScope(actor,property);check(s?.id===property&&s.member?.subject===actor&&roles.includes(s.member.role),'Financial access denied');return s;}
  today(){return kenyaDate(this.now());}
  // Called by a trusted scheduler entry point. Revisit completed months in bounded catch-up to detect new effective terms;
  // current-month future move-ins become eligible on their actual start date. Never require a previous close.
  async runProperty(property,{limit=24}={}){
    const today=this.today(),a=this.repository.authority(property),currentPeriod=today.slice(0,7);
    check(Number.isInteger(limit)&&limit>0&&limit<=120,'Invalid catch-up bound');
    const known=new Map(this.repository.all('SELECT period,status FROM continuous_job WHERE property=?',property).map(r=>[r.period,r.status]));
    // Do not replan years of already completed historical months. Revisit the current month for new move-ins.
    const months=[];
    for(let p=a.start_period;p<=currentPeriod&&months.length<limit;p=monthAfter(p)){
      if(p===currentPeriod||known.get(p)!=='complete')months.push(p);
    }
    const result=[];
    for(const period of months){
      this.repository.queueMonth(property,period);
      try{
        const ctx=await this.scope(this.systemActor,property,['operator','finance']);
        const plan=await this.planFor(ctx,period,today);
        // Verify the source revision again immediately before the synchronous SQLite transaction.
        const current=await this.scope(this.systemActor,property,['operator','finance']);
        check(sameScope(ctx,current)&&plan.registerRevision===ctx.version,'Register changed during billing plan');
        result.push({period,...this.repository.applyMonth(property,period,plan,today)});
      }catch(error){
        // Do not treat the month as issued. Retry is explicit and durable. Only controlled text leaves the process.
        this.repository.tx(()=>this.repository.run("UPDATE continuous_job SET status='blocked',attempts=attempts+1,reason=? WHERE property=? AND period=?",'Billing plan requires review',property,period));
        result.push({period,status:'blocked',reason:'Billing plan requires review'});
      }
    }return result;
  }
  async importEvidence(actor,property,sourceId){
    const scope=await this.scope(actor,property,['operator','finance']);
    const e=await this.loadEvidence(scope,sourceId);
    check(e?.property===property&&e.sourceId===sourceId&&e.date<=this.today(),'Trusted receiving evidence unavailable');
    const current=await this.scope(actor,property,['operator','finance']);check(sameScope(scope,current),'Access or register changed; review again');
    return this.repository.stageEvidence(e,actor);
  }
  async holdUnmatched(actor,property,evidenceId,reason){
    const scope=await this.scope(actor,property,['operator','finance']);
    const row=this.repository.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);
    check(row,'Evidence unavailable');const evidence=JSON.parse(row.payload);
    const match=await this.resolveReference(scope,evidence);
    check(match?.unique===false,'Explicit unmatched or ambiguous evidence result required');
    const current=await this.scope(actor,property,['operator','finance']);check(sameScope(scope,current),'Access or register changed; review again');
    return this.repository.verifyUnallocated({property,evidenceId,reviewer:actor,at:this.today(),reason});
  }
  async confirm(actor,property,evidenceId,tenancy,purpose='rent'){
    const scope=await this.scope(actor,property,['operator','finance']);
    const row=this.repository.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);
    check(row,'Evidence unavailable');const evidence=JSON.parse(row.payload);
    const match=await this.resolveReference(scope,evidence);
    check(match?.unique===true&&match.tenancy===tenancy&&match.reference===evidence.reference&&match.account===evidence.account,'Reference is unmatched or ambiguous');
    const current=await this.scope(actor,property,['operator','finance']);check(sameScope(scope,current),'Access or register changed; review again');
    return this.repository.postReceipt({property,evidenceId,tenancy,reviewer:actor,at:this.today(),purpose,approvedReference:match.reference});
  }
  async refund(actor,property,evidenceId,tenancy,kind){
    check(this.resolveRefund,'Refund policy is not configured');
    const scope=await this.scope(actor,property,['operator','finance']);
    const row=this.repository.one('SELECT * FROM continuous_evidence WHERE property=? AND id=?',property,evidenceId);
    check(row,'Refund evidence unavailable');const evidence=JSON.parse(row.payload);
    const decision=await this.resolveRefund(scope,evidence,tenancy,kind);
    check(decision?.approved===true&&decision.tenancy===tenancy&&decision.kind===kind&&decision.account===evidence.account&&decision.externalId===evidence.externalId&&decision.amount===evidence.amount&&typeof decision.beneficiaryProof==='string'&&decision.beneficiaryProof.trim(),'Refund beneficiary or policy review unavailable');
    const current=await this.scope(actor,property,['operator','finance']);check(sameScope(scope,current),'Access or register changed; review again');
    return this.repository.refundHold({property,evidenceId,tenancy,reviewer:actor,at:this.today(),kind,beneficiaryProof:decision.beneficiaryProof});
  }

}
