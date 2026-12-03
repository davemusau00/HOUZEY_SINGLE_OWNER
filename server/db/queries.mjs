export const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

// Existing reporting books use the original book ID as their property key.
export const bookPropertyId = "coalesce(b.property_id, json_extract(b.state_json, '$.opening.rootId'), b.id)";

// Explicit book grants take precedence over preparation rights from property finance access.
export const bookAccessJoin = 'left join pilot_member m on m.book_id=b.id and m.subject=? left join erp_operations ops on ops.property_id=' + bookPropertyId;
export const hasBookAccess = "(m.subject is not null or exists (select 1 from json_each(ops.data_json,'$.grants') g where json_extract(g.value,'$.subject')=? and json_extract(g.value,'$.active')=1 and json_extract(g.value,'$.role')='finance'))";
export const bookRole = "coalesce(m.role,'maker')";
