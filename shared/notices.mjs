const categoryTemplates = Object.freeze({
  announcement: 'general',
  rent_reminder: 'payments',
  payment_deadline: 'payments',
  overdue_balance: 'payments',
  inspection_notice: 'inspections',
  water_interruption: 'operations',
  maintenance_notice: 'maintenance',
  lease_renewal: 'tenancy',
});

export const noticeCategories = Object.freeze(['general', 'payments', 'inspections', 'maintenance', 'operations', 'tenancy']);

export function noticeCategory(value, template) {
  if (noticeCategories.includes(value)) return value;
  return categoryTemplates[template] ?? 'general';
}

export function noticeDeliveryTime(notice) {
  const deliveredAttempt = (Array.isArray(notice.attempts) ? notice.attempts : [])
    .filter(attempt => attempt?.result === 'delivered' && typeof attempt.at === 'string')
    .at(-1);
  const value = notice.deliveredAt ?? deliveredAttempt?.at ?? null;
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
}

export function noticeReadState(data, noticeId, subject, tenancy = null) {
  const row = (data.noticeReads ?? []).find(item => item.noticeId === noticeId && item.subject === subject &&
    (!tenancy || item.tenancy === tenancy));
  return { read: Boolean(row?.readAt), readAt: row?.readAt ?? null, openedAt: row?.openedAt ?? null };
}
