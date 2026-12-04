export const STRUCTURED_REFERENCE_TEMPLATE = '{account_prefix}#{building_code}{house_number}';

const templateTokenPattern = /\{([a-z_]+)\}/g;
const referencePattern = /^[A-Za-z0-9][A-Za-z0-9# ._/-]*$/;
const buildingCodePattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,15}$/;
const houseNumberPattern = /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,31}$/;
const accountPrefixPattern = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$/;

export class CollectionReferenceError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CollectionReferenceError';
  }
}

export function validateCollectionReference(value, label = 'collection reference', limit = 80) {
  if (typeof value !== 'string' || !value || value.length > limit || value !== value.trim() ||
      /[\u0000-\u001f\u007f]/.test(value) || !referencePattern.test(value)) {
    throw new CollectionReferenceError('Enter ' + label + ' using only letters, numbers, #, spaces and . / _ - (up to ' + limit + ' characters).');
  }
  return value;
}

export function canonicalCollectionReference(value) {
  return validateCollectionReference(value).toUpperCase();
}

export function validateBuildingCode(value) {
  if (typeof value !== 'string' || value !== value.trim() || !buildingCodePattern.test(value)) {
    throw new CollectionReferenceError('Enter an explicit building code using letters, numbers, hyphens or underscores.');
  }
  return value.toUpperCase();
}

export function validateHouseNumber(value) {
  if (typeof value !== 'string' || value !== value.trim() || !houseNumberPattern.test(value)) {
    throw new CollectionReferenceError('Enter the registered house number as text. Keep leading zeroes and approved separators.');
  }
  return value;
}

export function validateAccountPrefix(value) {
  if (typeof value !== 'string' || value !== value.trim() || !accountPrefixPattern.test(value)) {
    throw new CollectionReferenceError('Enter the approved account prefix using letters, numbers, dots, slashes or hyphens.');
  }
  return value;
}

export function validateStructuredReferenceTemplate(value) {
  if (value !== STRUCTURED_REFERENCE_TEMPLATE) {
    throw new CollectionReferenceError('Use the approved format {account_prefix}#{building_code}{house_number}.');
  }
  return value;
}

export function renderStructuredCollectionReference({ accountPrefix, buildingCode, houseNumber, template = STRUCTURED_REFERENCE_TEMPLATE }) {
  const source = validateStructuredReferenceTemplate(template);
  const values = {
    account_prefix: validateAccountPrefix(accountPrefix),
    building_code: validateBuildingCode(buildingCode),
    house_number: validateHouseNumber(houseNumber),
  };
  const rendered = source.replace(templateTokenPattern, (_match, token) => values[token]);
  return validateCollectionReference(rendered);
}

export function buildingCodeForUnit(channel, unit) {
  if (!channel || !unit || !Array.isArray(channel.buildingCodes)) return null;
  const mapping = channel.buildingCodes.find(row => row.block === (unit.block ?? ''));
  return mapping ? validateBuildingCode(mapping.code) : null;
}

export function structuredReferenceForUnit(channel, unit) {
  const buildingCode = buildingCodeForUnit(channel, unit);
  if (!buildingCode || typeof unit?.houseNumber !== 'string' || !unit.houseNumber) return null;
  return {
    reference: renderStructuredCollectionReference({ accountPrefix: channel.accountPrefix, buildingCode,
      houseNumber: unit.houseNumber, template: channel.template }),
    buildingCode,
    houseNumber: validateHouseNumber(unit.houseNumber),
  };
}

export function collectionReferenceScope(channel) {
  if (!channel || typeof channel.accountId !== 'string' || typeof channel.paybill !== 'string') {
    throw new CollectionReferenceError('A receiving account and PayBill are required to scope a collection reference.');
  }
  return channel.accountId + '\u0000' + channel.paybill;
}

export function effectiveOn(mapping, day) {
  return typeof mapping?.effectiveFrom === 'string' && mapping.effectiveFrom <= day &&
    (!mapping.effectiveTo || day < mapping.effectiveTo);
}

export function referencesConflict(candidate, existing) {
  if (!candidate || !existing || candidate.tenancy === existing.tenancy ||
      collectionReferenceScope(candidate.channel ?? candidate) !== collectionReferenceScope(existing.channel ?? existing) ||
      canonicalCollectionReference(candidate.reference) !== canonicalCollectionReference(existing.reference)) return false;
  const from = candidate.effectiveFrom ?? '0000-01-01';
  const to = candidate.effectiveTo ?? '9999-12-31';
  const otherFrom = existing.effectiveFrom ?? '0000-01-01';
  const otherTo = existing.effectiveTo ?? '9999-12-31';
  return from < otherTo && otherFrom < to;
}
