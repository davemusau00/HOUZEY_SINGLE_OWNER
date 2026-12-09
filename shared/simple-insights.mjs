// All values derive from scoped, published rent rows. No write or financial inference.
export function rentInsight(rows, asOf) {
  const buckets = {paid:0,partial:0,unpaid:0,adjusted:0,unknown:0};
  const deadline = {future:0,approaching:0,soon:0,today:0,late1:0,late2:0,late3:0,unknown:0};
  const valid = x => typeof x==='string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
  for (const row of rows) {
    buckets[Object.hasOwn(buckets,row.state)?row.state:'unknown']++;
    if(!Number.isSafeInteger(row.outstanding)||row.outstanding<=0) continue;
    const days=valid(asOf)&&valid(row.due)?(Date.parse(row.due)-Date.parse(asOf))/86400000:null;
    const id=days===null?'unknown':days>7?'future':days>=4?'approaching':days>=1?'soon':days===0?'today':days>=-7?'late1':days>=-30?'late2':'late3';
    deadline[id]+=row.outstanding;
    if(!Number.isSafeInteger(deadline[id]))throw Error('Reporting amount exceeds supported range');
  }
  return {buckets,deadline};
}
