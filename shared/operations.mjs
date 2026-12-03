export const roles = {
  operator: 'Property operator',
  manager: 'Property manager',
  finance: 'Finance',
  desk: 'Front desk',
  caretaker: 'Caretaker',
  tenant: 'Tenant',
  owner: 'Owner',
  delegate: 'Delegated owner',
};

export const staffRoles = ['operator', 'manager', 'finance', 'desk'];
export const teamRoles = [...staffRoles, 'caretaker'];
export const portalRoles = ['tenant', 'owner', 'delegate', 'caretaker'];
export const walkRoles = ['operator', 'manager', 'desk'];
export const moneyRoles = ['operator', 'finance'];
export const censusReviewRoles = ['operator', 'manager'];
export const unitName = ({ block, floor, code }) => [block, floor, code].filter(Boolean).join(' / ');
export const checkOccupancy = { unknown: 'Still to check', occupied: 'Occupied', vacant: 'Vacant' };
export const unitConditions = { unknown: 'Not checked', ready: 'Ready to use', needs_repair: 'Needs repair', under_repair: 'Under repair', inactive: 'Out of use' };
export const checkRecords = { unknown: 'Still to check', checked: 'Checked against a record', follow_up: 'Needs follow-up', none: 'No records for this vacant unit' };

export function unitOccupancy(unit, hasLease, asOf = todayInKenya()) {
  if (hasLease) return 'occupied';
  if (!unit.census) return 'vacant';
  return unit.census.occupancy === 'vacant' && unit.census.observedOn <= asOf ? 'vacant' : 'unknown';
}

export function covers(term, date) {
  return term.start <= date && (!term.end || date < term.end);
}

export function overlaps(term, start, end) {
  return (!term.end || start < term.end) && (!end || term.start < end);
}

export function todayInKenya() {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function minorFromInput(value) {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [major, cents = ''] = value.split('.');
  const minor = Number(major) * 100 + Number(cents.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

export const csvCell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
