// Request-compatible adapter for the existing HOUZEY identity/propertyContext contract.
// Explicitly unregistered in production. Call only with an independently frozen isolated restore
// and trusted, server-authenticated identity (identity.id); never derive identity from headers/body.
import { ContinuousReadService } from './read-model.mjs';
import { ContinuousService } from './service.mjs';
import { assertFrozenAuthority } from './legacy-freeze.mjs';
import { receivingPosition } from './receiving-position.mjs';
const check=(v,m,status=422)=>{if(!v)throw Object.assign(Error(m),{status});};
const fail=()=>{throw Object.assign(Error('Rehearsal authority unavailable'),{status:409});};
export function createRehearsalGateway({legacy,repository,operationsDb,propertyContext,now=()=>new Date()}){
 check(legacy&&repository&&operationsDb&&typeof propertyContext==='function','Trusted isolated application context required');
 const guard=property=>{try{return assertFrozenAuthority(legacy,repository,property);}catch{fail();}};
 // Bind the original propertyContext(db,id,subject,false,membershipId) interface. No caller role or tenancy override.
 const scopeLoader=membership=>async(actor,property)=>{
  check(typeof actor==='string'&&actor.length&&actor.length<=180,'Sign in to HOUZEY',401);
  const scope=await propertyContext(operationsDb,property,actor,false,membership);
  check(scope?.id===property&&scope.member?.subject===actor,'Financial access denied',403);
  check(Array.isArray(scope.memberships)&&scope.memberships.length>0,'Membership unavailable',403);
  check(scope.memberships.length===1||membership,'Select an authorised property role and tenancy context',409);
  check(!membership||scope.member.id===membership,'Membership unavailable',403);
  guard(property);return scope;
 };
 const json=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 return {
  // Only safe read operations are routed here. Financial writes still require the trusted service ports.
  async handle(request,identity){
   try{
    const actor=identity?.id;check(typeof actor==='string'&&actor.length&&actor.length<=180,'Sign in to HOUZEY',401);
    const url=new URL(request.url);const route=/^\/api\/rehearsal\/properties\/([a-zA-Z0-9_-]{1,80})\/(rent|history|receiving)$/.exec(url.pathname);
    check(route,'Rehearsal route unavailable',404);check(request.method==='GET','Read only',405);
    const [,property,view]=route;const membership=url.searchParams.get('membership');const loadScope=scopeLoader(membership);
    const read=new ContinuousReadService(repository,{loadScope,now});
    if(view==='receiving'){
     const scope=await loadScope(actor,property);check(['operator','finance'].includes(scope.member.role),'Financial access denied',403);
     check(await read.authorisedScope(actor,property)===null,'Financial access denied',403);
     guard(property);return json(receivingPosition(repository,property));
    }
    const data=view==='rent'?await read.read(actor,property,url.searchParams.get('period')??undefined):await read.history(actor,property);
    guard(property);return json(data);
   }catch(e){const status=[401,403,404,405,409,422].includes(e.status)?e.status:500;return json({error:status===500?'Rehearsal operation unavailable':e.message},status);}
  },
  // Candidate service factory for trusted server jobs/commands. Scope and frozen authority
  // are checked at every service scope read. Does not register writes or start a scheduler.
  service(ports,membership=null){return new ContinuousService(repository,{...ports,now,loadScope:scopeLoader(membership)});},
 };
}
