export const meterRoles = ['operator', 'manager', 'finance', 'caretaker'];
export const meterKinds = { water: 'Water (m³)', electricity: 'Electricity (kWh)' };

export function readingFromInput(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(?:\.\d{1,3})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
}
