import { rentInsight } from '../../../shared/simple-insights.mjs';
import { kes } from '../../lib/format.mjs';
const states=[['paid','Paid','#39765a'],['partial','Part paid','#b99b48'],['unpaid','No payment','#a7453d'],['adjusted','Adjusted','#758e9a'],['unknown','Unknown','#88938c']];
const dates=[['future','More than 7 days','#39765a'],['approaching','4–7 days','#8c9f62'],['soon','1–3 days','#b99b48'],['today','Due today','#c78838'],['late1','1–7 days overdue','#b85d45'],['late2','8–30 days overdue','#a7453d'],['late3','31+ days overdue','#813942'],['unknown','Unknown date','#88938c']];
export function SimpleInsights({data,asOf,select}){
  if(!data?.complete||data.excludedPropertyCount)return <p className="muted">Collection insights unavailable until this selection has complete issued rent records.</p>;
  const {buckets,deadline}=rentInsight(data.rows,asOf),count=data.rows.length,max=Math.max(1,...Object.values(deadline));
  return <section className="simple-section simple-insights"><h2>Rent at a glance</h2><p className="muted">Status counts are issued charges, not distinct houses.</p>
    {count? <><div className="simple-insight-stack" aria-hidden="true">{states.map(([id,label,color])=>buckets[id]>0&&<span key={id} style={{width:`${buckets[id]/count*100}%`,background:color}}/>)}</div><div className="simple-insight-legend">{states.map(([id,label,color])=><button type="button" key={id} disabled={!select||id==='unknown'} onClick={()=>select?.(label)}><span style={{background:color}}/><strong>{buckets[id]}</strong> {label}</button>)}</div></>:<p>No issued rent charges.</p>}
    <h3>When unpaid rent is due</h3>{dates.map(([id,label,color])=><div className="simple-due-row" key={id}><div><span>{label}</span><strong>{kes(deadline[id])}</strong></div><div className="simple-progress" aria-hidden="true"><span style={{width:`${deadline[id]/max*100}%`,background:color}}/></div></div>)}
    <small className="muted">Original due dates; current report snapshot. Payment review and disputes do not remove outstanding balances.</small></section>;
}
