import { staffRoles, unitName } from '../../shared/operations.mjs';
import { accessibleProperties, canReadThread, visibleRepair } from './access.mjs';

export async function searchOperations(db, subject, query, cap) {
  const context = await accessibleProperties(db, subject);
  const needle = query.toLowerCase();
  const records = [];
  for (const ctx of context) {
    const { data, member, config, id } = ctx;
    const add = (row, kind, view, title, detail = '') => {
      if ((title + ' ' + detail + ' ' + config.property).toLowerCase().includes(needle)) records.push({
        id: row.id, title, detail, kind, view, property: config.property, propertyId: id,
      });
    };
    if (staffRoles.includes(member.role)) {
      for (const unit of data.units) add(unit, 'unit', 'units', unitName(unit), unit.type);
      for (const lease of data.tenancies) add(lease, 'tenancy', 'tenants', lease.name, lease.terms.at(-1).reference);
    }
    for (const repair of data.repairs.filter(row => visibleRepair(ctx, row))) add(repair, 'repair',
      staffRoles.includes(member.role) ? 'repairs' : 'portal', repair.title);
    for (const thread of data.threads.filter(row => canReadThread(ctx, row))) add(thread, 'thread',
      member.role === 'caretaker' ? 'portal' : 'messages', thread.title);
    if (['operator', 'desk', 'finance'].includes(member.role)) {
      for (const row of data.enquiries) add(row, 'enquiry', 'payments', row.reference, row.status);
    }
  }
  return records.slice(0, cap);
}
