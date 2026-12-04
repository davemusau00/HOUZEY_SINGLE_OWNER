import { all } from '../db/queries.mjs';
import { requireInput } from '../books/inputs.mjs';

const activeRecipient = (member, property, recipient, tenancy) =>
  `exists (select 1 from erp_operations o, json_each(o.data_json,'$.grants') ${member}
    where o.property_id=${property} and json_extract(${member}.value,'$.subject')=${recipient}
      and json_extract(${member}.value,'$.scope')=${tenancy} and json_extract(${member}.value,'$.role')='tenant'
      and json_extract(${member}.value,'$.active')=1)`;

export function financeAlertWrite(db, property, event, kind, documents, at) {
  return db.prepare(`insert into erp_finance_alert(id,event_id,property_id,tenancy_id,recipient,document_number,kind,created_at)
    select distinct lower(hex(randomblob(16))), ?, o.property_id, json_extract(d.value,'$.tenancy'),
      json_extract(g.value,'$.subject'), json_extract(d.value,'$.id'), ?, ?
    from erp_operations o, json_each(o.data_json,'$.grants') g, json_each(?) d
    where o.property_id=? and json_extract(g.value,'$.active')=1 and json_extract(g.value,'$.role')='tenant'
      and json_extract(g.value,'$.scope')=json_extract(d.value,'$.tenancy')
      and exists (select 1 from pilot_event where id=?)
    on conflict(event_id,recipient,document_number,kind) do nothing`)
    .bind(event, kind, at, JSON.stringify(documents.map(({ id, tenancy }) => ({ id, tenancy }))), property, event);
}

const titles = { bill: 'New rent bill', receipt: 'Verified payment receipt', correction: 'Payment correction recorded', adjustment: 'Bill adjustment approved' };

export async function financeAlerts(db, subject) {
  const rows = await all(db, `select a.id, a.property_id, a.tenancy_id,
    (select json_extract(g.value,'$.id') from erp_operations o, json_each(o.data_json,'$.grants') g
      where o.property_id=a.property_id and json_extract(g.value,'$.subject')=a.recipient
        and json_extract(g.value,'$.scope')=a.tenancy_id and json_extract(g.value,'$.role')='tenant'
        and json_extract(g.value,'$.active')=1 limit 1) as membership,
    a.document_number, a.kind, a.created_at, a.read_at
    from erp_finance_alert a where a.recipient=? and ${activeRecipient('g', 'a.property_id', 'a.recipient', 'a.tenancy_id')}
    order by a.created_at desc, a.id limit 100`, subject);
  return rows.map(row => ({ id: row.id, propertyId: row.property_id, title: titles[row.kind], view: 'portal',
    tab: row.kind === 'bill' ? 'Balance' : row.kind === 'receipt' ? 'History' : 'Statements',
    target: 'finance-' + row.document_number, at: row.created_at, read: !!row.read_at, finance: true,
    ...(row.membership && { membership: row.membership }) }));
}

export async function markFinanceAlert(db, subject, id) {
  const result = await db.prepare(`update erp_finance_alert as a set read_at=coalesce(read_at, ?)
    where id=? and recipient=? and ${activeRecipient('g', 'a.property_id', 'a.recipient', 'a.tenancy_id')}`)
    .bind(new Date().toISOString(), id, subject).run();
  requireInput(result.meta.changes === 1, 'This notification is unavailable.', 404);
  return { read: true };
}
