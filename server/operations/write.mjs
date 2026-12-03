// These statements run after the audit insert and before the revision advances.
// The guard makes a stale request a no-op across the entire database batch.
export function operationWrite(db, ctx, sql, args, suffix = '') {
  const guard = 'exists (select 1 from erp_operations where property_id=? and version=?)';
  return db.prepare(sql + guard + suffix).bind(...args, ctx.id, ctx.version);
}
