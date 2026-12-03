const money = new Intl.NumberFormat('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' });

export const kes = amount => amount == null ? 'Pending' : 'KSh ' + money.format(amount / 100);
export const dayLabel = value => value ? day.format(new Date(value.length === 10 ? value + 'T12:00:00+03:00' : value)) : '—';
export const periodLabel = value => month.format(new Date(value + '-01T12:00:00+03:00'));
export const operatorName = mode => mode === 'agency_managed' ? 'Agency-managed' : 'Owner-operated';
export const stageName = { setup: 'Setup', rent_review: 'Rent roll to review', issued: 'Reconciliation open', review: 'Close awaiting approval', closed: 'Closed' };
