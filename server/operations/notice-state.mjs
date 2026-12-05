import { noticeReadState } from '../../shared/notices.mjs';

export function markNoticeRead(data, notice, subject, at, opened = false) {
  data.noticeReads ??= [];
  let row = data.noticeReads.find(item => item.noticeId === notice.id && item.tenancy === notice.tenancy && item.subject === subject);
  if (!row) {
    row = { noticeId: notice.id, tenancy: notice.tenancy, subject, readAt: at, openedAt: opened ? at : null };
    data.noticeReads.push(row);
  } else {
    row.readAt ??= at;
    if (opened) row.openedAt ??= at;
  }
  for (const alert of data.alerts ?? []) {
    if (alert.subject === subject && alert.view === 'portal' && alert.target === notice.id) alert.read = true;
  }
  return row;
}

export function markAllTenantNoticesRead(data, tenancy, subject, at) {
  let count = 0;
  for (const notice of data.deliveries) {
    if (notice.status !== 'delivered' || notice.tenancy !== tenancy) continue;
    if (!noticeReadState(data, notice.id, subject, tenancy).read) {
      markNoticeRead(data, notice, subject, at);
      count++;
    }
  }
  return count;
}
