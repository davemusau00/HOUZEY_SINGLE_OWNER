// Derived receiving-account position, not a bank statement or reconciled balance.
// Opening cash comes only from a reviewed receiving snapshot; posted evidence counts once.
const require=(v,m)=>{if(!v)throw Error(m);};
const add=(a,b)=>{const n=a+b;require(Number.isSafeInteger(n),'Receiving amount overflow');return n;};
export function receivingPosition(repo,property){
 return repo.tx(()=>{
  const source=JSON.parse(repo.authority(property).payload).source;
  const snap=source.receivingSnapshot;
  if(!Array.isArray(snap)||snap.length!==source.accounts.length||new Set(snap.map(a=>a.id)).size!==snap.length||!source.accounts.every(id=>snap.some(a=>a.id===id&&Number.isSafeInteger(a.closing)&&a.difference===0)))return {property,basis:'unavailable',reconciled:false,accounts:[]};
  const accounts=new Map(snap.map(a=>[a.id,{account:a.id,opening:a.closing,verifiedCredits:0,verifiedDebits:0,pendingCredits:0,pendingDebits:0}]));
  for(const row of repo.all('SELECT account,status,payload FROM continuous_evidence WHERE property=?',property)){
   const e=JSON.parse(row.payload),a=accounts.get(row.account);require(a&&e.account===row.account&&Number.isSafeInteger(e.amount)&&e.amount>0&&['credit','debit'].includes(e.direction)&&['posted','pending'].includes(row.status),'Invalid receiving evidence');
   const k=(row.status==='posted'?'verified':'pending')+(e.direction==='credit'?'Credits':'Debits');a[k]=add(a[k],e.amount);
  }
  const otherAccounts=new Set(repo.all('SELECT payload FROM continuous_authority WHERE property<>?',property).flatMap(r=>JSON.parse(r.payload).source.accounts));
  return {property,basis:'reviewed-opening-plus-posted-movements',reconciled:false,accounts:[...accounts.values()].map(a=>otherAccounts.has(a.account)?{...a,derived:null,sharedAccount:true,reason:'Shared receiving account requires combined reconciliation'}:{...a,derived:add(add(a.opening,a.verifiedCredits),-a.verifiedDebits)})};
 });
}
