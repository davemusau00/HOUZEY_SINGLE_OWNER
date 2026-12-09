// Compare opening obligations and held balances using stable identities, not just grand totals.
// Read-only. A successful audit is necessary but not sufficient for a production authority switch.
const valid = v => Number.isSafeInteger(v) && v>=0;
const key = (type,row) => JSON.stringify(type==='bill'?[row.property,row.tenancy,row.id]:[row.property,row.tenancy]);
export function auditCutover(source,target) {
  const issues=[];
  for(const [type,fields] of [['bill',['rent','water']],['hold',['deposit','credit']]]){
    const name=type==='bill'?'bills':'holds';
    const index=(data,label)=>{
      const map=new Map();
      if(!Array.isArray(data?.[name])){issues.push(`${label}: missing ${name}`);return map;}
      for(const r of data[name]){
        if(!r.property||!r.tenancy||(type==='bill'&&(!r.id||!r.due||!r.issueDate))||fields.some(f=>!valid(r[f]))){issues.push(`${label}: invalid ${type}`);continue;}
        const id=key(type,r);if(map.has(id))issues.push(`${label}: duplicate ${id}`);else map.set(id,r);
      }return map;
    };
    const a=index(source,'source'),b=index(target,'target');
    for(const [id,r] of a){const t=b.get(id);if(!t){issues.push(`Missing ${id}`);continue;}for(const f of [...fields,...(type==='bill'?['due','issueDate','reference']:[])])if(r[f]!==t[f])issues.push(`Mismatch ${id} ${f}`);}
    for(const id of b.keys())if(!a.has(id))issues.push(`Unexpected ${id}`);
  }
  return {passed:issues.length===0,issues};
}
