// Calendar dates are canonical YYYY-MM-DD values, never local browser timestamps.
const DAY = 86400000;
export function calendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return null;
  return ms / DAY;
}
export const dueBuckets = [
  { id: 'future', label: 'More than 7 days left', color: '#8baa83' },
  { id: 'approaching', label: '4–7 days left', color: '#a8ae68' },
  { id: 'soon', label: '1–3 days left', color: '#d4a548' },
  { id: 'today', label: 'Due today', color: '#d18b35' },
  { id: 'late1', label: '1–7 days overdue', color: '#c6754f' },
  { id: 'late2', label: '8–30 days overdue', color: '#b84f43' },
  { id: 'late3', label: '31+ days overdue', color: '#853e43' },
  { id: 'unknown', label: 'Due date unavailable', color: '#aab5ac' },
];
const clamp = n => Math.max(0, Math.min(1, n));
export function dueState({ due, issued, asOf, balance, stale = false }) {
  const d = calendarDay(due), a = calendarDay(asOf), i = calendarDay(issued);
  if (stale || !Number.isSafeInteger(balance) || balance < 0) return { id: 'unknown', days: null, elapsed: null };
  if (balance === 0) return { id: 'settled', days: null, elapsed: null };
  if (d === null || a === null) return { id: 'unknown', days: null, elapsed: null };
  const days = d - a;
  const id = days > 7 ? 'future' : days >= 4 ? 'approaching' : days >= 1 ? 'soon' : days === 0 ? 'today' : days >= -7 ? 'late1' : days >= -30 ? 'late2' : 'late3';
  return { id, days, elapsed: i !== null && d > i ? clamp((a - i) / (d - i)) : null };
}
// No inference from balance: credits and adjustments are not verified payments.
export function paymentProgress(issuedAmount, verifiedApplied) {
  return Number.isSafeInteger(issuedAmount) && issuedAmount > 0 && Number.isSafeInteger(verifiedApplied) ? clamp(verifiedApplied / issuedAmount) : null;
}
export function groupDueRows(rows, asOf) {
  const groups = dueBuckets.map(bucket => ({ ...bucket, amount: 0, count: 0, disputed: 0 }));
  let unavailable = 0;
  for (const row of rows) {
    if (!Number.isSafeInteger(row.amount) || row.amount < 0) { unavailable++; continue; }
    if (!row.amount) continue;
    const id = dueState({ due: row.due, asOf, balance: row.amount }).id;
    const bucket = groups.find(item => item.id === id);
    bucket.amount += row.amount;
    bucket.count++;
    bucket.disputed += Number.isSafeInteger(row.disputed) ? Math.min(row.amount, Math.max(0, row.disputed)) : 0;
  }
  return { groups, unavailable, total: groups.reduce((sum, row) => sum + row.amount, 0), count: groups.reduce((sum, row) => sum + row.count, 0) };
}

export function rowsInDueBucket(rows, asOf, bucketId) {
  if (!dueBuckets.some(bucket => bucket.id === bucketId)) return [];
  return rows.filter(row => Number.isSafeInteger(row.amount) && row.amount > 0 &&
    dueState({ due: row.due, asOf, balance: row.amount }).id === bucketId);
}
