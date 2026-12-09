// Read-only projection from the existing published financial proof. Never posts a payment.
const minor = value => Number.isSafeInteger(value) && value >= 0;
const sum = (rows, key) => {
  const result = rows.reduce((total, row) => total + row[key], 0);
  return minor(result) ? result : null;
};
export function simpleRentProjection({ period, selected, propertyIds, proofFor, reviewFor = () => false }) {
  const rows = [], covered = new Set(), incomplete = new Set();
  const wanted = new Set(propertyIds);
  for (const book of selected) {
    if (!wanted.has(book.propertyId)) continue;
    const issued = book.state.issued?.bills;
    const proof = proofFor(book.state);
    if (!Array.isArray(issued) || !Array.isArray(proof?.bills)) { incomplete.add(book.propertyId); continue; }
    const byId = new Map(proof.bills.map(b => [b.id, b]));
    const seen = new Set();
    let valid = true;
    for (const original of issued) {
      if ((original.period ?? book.state.config.period) !== period) continue;
      const b = byId.get(original.id);
      if (!b || seen.has(original.id) || !minor(original.rent) || !minor(b.rent) || !minor(b.rentPaid) || b.rentPaid > b.rent) { valid = false; continue; }
      seen.add(original.id);
      if (!original.rent && !b.rent) continue;
      const outstanding = b.rent - b.rentPaid;
      const state = outstanding === 0 ? (b.rent === 0 ? 'adjusted' : 'paid') : b.rentPaid > 0 ? 'partial' : 'unpaid';
      rows.push({ id: original.id, bookId: book.id, propertyId: book.propertyId, property: book.state.config.property, tenancyId: original.tenancy,
        unit: [original.block, original.code].filter(Boolean).join(' / ') || 'House not labelled',
        due: original.due, issued: original.rent, charged: b.rent, applied: b.rentPaid, outstanding, state,
        review: Boolean(reviewFor(book.propertyId, original)), });
    }
    if (valid) covered.add(book.propertyId); else incomplete.add(book.propertyId);
  }
  // Scope coverage must include properties without a selected book; do not present partial portfolio as complete.
  const missing = [...wanted].filter(id => !covered.has(id) || incomplete.has(id));
  const issued = sum(rows, 'issued'), charged = sum(rows, 'charged'), applied = sum(rows, 'applied'), outstanding = sum(rows, 'outstanding');
  const complete = wanted.size > 0 && missing.length === 0 && [issued, charged, applied, outstanding].every(minor);
  return { period, rows, missingPropertyIds: missing, complete, issued, charged, applied, outstanding };
}

export function rentStatus(row, asOf) {
  // Due date and payment state are independent. A pending review never erases a balance.
  const date = /^\d{4}-\d{2}-\d{2}$/;
  const valid = value => typeof value === 'string' && date.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return { ...row, overdue: row.outstanding > 0 && valid(row.due) && valid(asOf) && row.due < asOf };
}
export const rentFilters = ['All', 'Paid', 'Part paid', 'Unpaid', 'No payment', 'Overdue', 'Needs review', 'Adjusted'];
export function filterRentRows(rows, filter, query, asOf) {
  const q = String(query ?? '').trim().toLowerCase();
  return rows.map(row => rentStatus(row, asOf)).filter(row => (!q || [row.unit, row.property, row.id].some(v => String(v).toLowerCase().includes(q))) &&
    (filter === 'All' || filter === 'Paid' && row.state === 'paid' || filter === 'Part paid' && row.state === 'partial' ||
      filter === 'Unpaid' && row.outstanding > 0 || filter === 'No payment' && row.state === 'unpaid' || filter === 'Overdue' && row.overdue || filter === 'Needs review' && row.review || filter === 'Adjusted' && row.state === 'adjusted'));
}
