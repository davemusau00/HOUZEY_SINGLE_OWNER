export function safeCSV(rows){
 const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[\s\uFEFF]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
export function currentStatementCSV(data){
 if(data?.positionBasis!=='current-not-historical'||!data.property||!Array.isArray(data.charges))throw Error('Current position unavailable');
 return safeCSV([['Position basis','As of','Billing period','Charge ID','Kind','Original due date','Issued (KES minor)','Outstanding (KES minor)','Opening obligation'],...data.charges.map(c=>[data.positionBasis,data.asOf,c.period,c.id,c.kind,c.due,c.amount,c.outstanding,c.opening?'yes':'no'])]);
}
