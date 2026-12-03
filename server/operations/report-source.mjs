import { bookAccessJoin, bookPropertyId, hasBookAccess, all } from '../db/queries.mjs';
import { stageOf } from '../books/commands.mjs';

export function readFileStats(file) {
  return { total: new Set(file?.rows.map(row => row.id)).size, occupied: new Set(file?.rows.filter(row => row.status === 'occupied').map(row => row.id)).size };
}

export async function scopedReportBooks(db, subject) {
  const rows = await all(db, 'select b.id,b.state_json,' + bookPropertyId +
    ' as propertyId from pilot_book b ' + bookAccessJoin + ' where ' + hasBookAccess +
    " order by json_extract(b.state_json,'$.config.period') desc", subject, subject);
  return rows.map(row => {
    const state = JSON.parse(row.state_json);
    return { id: row.id, propertyId: row.propertyId, state, stage: stageOf(state) };
  });
}
