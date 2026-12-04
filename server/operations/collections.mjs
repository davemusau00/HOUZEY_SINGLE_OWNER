import { covers, moneyRoles, todayInKenya } from '../../shared/operations.mjs';
import { isDay, identifier, memo, requireInput, text } from '../books/inputs.mjs';
import { all } from '../db/queries.mjs';
import {
  buildingCodeForUnit, canonicalCollectionReference, collectionReferenceScope, effectiveOn,
  referencesConflict, structuredReferenceForUnit, validateAccountPrefix, validateBuildingCode,
  validateCollectionReference, validateHouseNumber, validateStructuredReferenceTemplate,
  STRUCTURED_REFERENCE_TEMPLATE,
} from '../../shared/collection-reference.mjs';

const fresh = () => ({ accounts: [], channels: [], proposals: [] });
const channelName = ({ id, label, paybill }) => ({ id, label, paybill });
const stable = value => JSON.stringify(value ?? null);
async function sharedAccountScope(account) {
  if (account?.scopeKey) return account.scopeKey;
  const holder = String(account?.holder ?? '').trim().normalize('NFKC').toUpperCase();
  const hint = String(account?.hint ?? '').trim().replace(/\s+/g, '').toUpperCase();
  if (!holder || !hint) return null;
  const bytes = new TextEncoder().encode(holder + '\u0000' + hint);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function leaseTerm(lease, day) {
  return lease?.terms?.find(term => covers(term, day)) ?? null;
}

function channelAvailable(channel, day) {
  return !!channel && (!channel.effectiveFrom || channel.effectiveFrom <= day) &&
    (!channel.effectiveTo || day < channel.effectiveTo) && (channel.active || !!channel.effectiveTo && day < channel.effectiveTo);
}

function assignedAt(channel, tenancy, day) {
  const change = (channel.tenancyHistory ?? []).filter(row => row.tenancy === tenancy && effectiveOn(row, day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  return change ? change.assigned : (channel.tenancies ?? []).includes(tenancy);
}

function primaryAt(channel, day) {
  const change = (channel.primaryHistory ?? []).filter(row => effectiveOn(row, day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  return change ? change.primary : channel.primary;
}

function channelForLease(settings, lease, day = todayInKenya()) {
  const eligible = settings.channels.filter(channel => channelAvailable(channel, day))
    .sort((a, b) => (b.effectiveFrom ?? '').localeCompare(a.effectiveFrom ?? '') || (b.changedAt ?? '').localeCompare(a.changedAt ?? ''));
  const assigned = eligible.find(channel => assignedAt(channel, lease.id, day));
  if (assigned) return assigned;
  // A tenancy that was explicitly assigned to a channel must be re-routed deliberately
  // if that channel becomes unavailable; do not silently fall back to a different PayBill.
  if (settings.channels.some(channel => assignedAt(channel, lease.id, day))) return null;
  return eligible.find(channel => primaryAt(channel, day)) ?? null;
}

export function onboardingCollection(settings, unit, input, lease, term, propertyName) {
  const channels = settings?.channels ?? [];
  const requestedChannel = input.channel ? channels.find(row => row.id === input.channel && row.active) : null;
  requireInput(!input.channel || requestedChannel, 'Choose an approved active PayBill channel.', 409);
  const channel = requestedChannel ?? channels.find(row => row.active && row.primary) ?? null;
  if (!channel) return { reference: input.reference, channel: null, destination: null };
  let reference = input.reference;
  requireInput(!channel.effectiveFrom || channel.effectiveFrom <= term.start, 'This channel is approved for a later effective date.');
  if (channel.referenceMode === 'structured') {
    const generated = structuredReferenceForUnit(channelForDate(channel, term.start), unit);
    requireInput(generated, 'This approved channel needs a building code and registered house number before it can issue instructions.', 422);
    reference = generated.reference;
  } else if (channel.referenceMode === 'fixed') reference = channel.fixedReference;
  validateCollectionReference(reference, 'the tenancy collection reference');
  const destination = channelDestination(channel, lease, unit, { ...term, reference }, propertyName, term.start);
  return { reference, channel, destination };
}

export function initialCollectionMapping(lease, channel, destination, term, at) {
  if (!channel || !destination) return;
  lease.collectionReferences = [{ tenancy: lease.id, channelId: channel.id,
    effectiveFrom: term.start, effectiveTo: term.end ?? null, status: 'approved', source: 'generated',
    reference: destination.fields, destination, approvedAt: at }];
}

function channelForDate(channel, day) {
  const codeHistory = (channel?.buildingCodeHistory ?? []).filter(row => effectiveOn(row, day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  return codeHistory ? { ...channel, buildingCodes: codeHistory.buildingCodes } : channel;
}

function channelDestination(channel, lease, unit, term, propertyName, day = term?.start ?? todayInKenya()) {
  if (!channelAvailable(channel, day) || !term) return null;
  let fields, buildingCode = null, houseNumber = null;
  if (channel.referenceMode === 'lease') fields = term.reference;
  else if (channel.referenceMode === 'fixed') fields = channel.fixedReference;
  else if (channel.referenceMode === 'structured') {
    const generated = structuredReferenceForUnit(channelForDate(channel, day), unit);
    if (!generated) return null;
    ({ reference: fields, buildingCode, houseNumber } = generated);
  } else return null;
  return { id: channel.id, label: channel.label, paybill: channel.paybill, fields, referenceMode: channel.referenceMode,
    accountId: channel.accountId, buildingName: unit?.block || propertyName || '', buildingCode,
    houseNumber: houseNumber ?? unit?.houseNumber ?? '', effectiveFrom: channel.effectiveFrom ?? term.start };
}

function historicalDestination(lease, day) {
  return (lease?.collectionReferences ?? []).filter(row => ['approved', 'historical'].includes(row.status) && effectiveOn(row, day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]?.destination ?? null;
}

export function tenantDestination(settings, lease, unit = null, propertyName = '', day = todayInKenya()) {
  if (!lease || !leaseTerm(lease, day)) return null;
  settings ??= fresh();
  const historical = historicalDestination(lease, day);
  if (historical) return historical;
  return channelDestination(channelForLease(settings, lease, day), lease, unit, leaseTerm(lease, day), propertyName, day);
}

export function destinationForDate(settings, lease, unit, propertyName, day) {
  return tenantDestination(settings, lease, unit, propertyName, day);
}

export function collectionView(ctx) {
  const { data, member, config } = ctx;
  const settings = data.collection ?? fresh();
  const activeChannels = settings.channels.filter(row => channelAvailable(row, todayInKenya())).map(channelName);
  if (moneyRoles.includes(member.role)) return {
    mode: 'manual', accounts: settings.accounts, channels: settings.channels, activeChannels,
    proposals: [...settings.proposals.filter(row => row.status === 'review'),
      ...settings.proposals.filter(row => row.status !== 'review').slice(-20)]
      .map(({ maker, ...row }) => ({ ...row, mine: maker === member.subject })),
  };
  if (member.role === 'tenant') {
    const lease = data.tenancies.find(row => row.id === member.scope);
    const unit = data.units.find(row => row.id === lease?.unit);
    const destination = tenantDestination(settings, lease, unit, config?.property);
    if (destination) {
      const { accountId, referenceMode, effectiveFrom, ...privateInstructions } = destination;
      return { configured: true, activeChannels: [{ id: destination.id, label: destination.label, paybill: destination.paybill }], destination: privateInstructions };
    }
    return { configured: settings.channels.length > 0, activeChannels: [], destination: null };
  }
  return member.role === 'desk' ? { activeChannels } : null;
}

export function reportedChannel(ctx, value) {
  if (!value) return null;
  if (value === 'external') return { id: 'external', label: 'Different or external recipient' };
  if (value === 'bank') return { id: 'bank', label: 'Direct bank payment' };
  const row = ctx.data.collection?.channels.find(channel => channel.id === value && channelAvailable(channel, todayInKenya()));
  requireInput(row, 'Choose a currently listed PayBill or report a different recipient.');
  return channelName(row);
}

export function verifiedChannel(ctx, input, receipt) {
  if (!input.verifiedChannel) return null;
  const row = ctx.data.collection?.channels.find(channel => channel.id === input.verifiedChannel && channelAvailable(channel, todayInKenya()));
  requireInput(row && (receipt.sourceAccount ? row.accountId === receipt.sourceAccount : receipt.rail === 'paybill'),
    'Choose a PayBill destination supported by the approved receipt.');
  return { ...channelName(row), source: memo(input.channelEvidence, 'the independent receiving record reference', 180) };
}

function referenceDate(value) {
  const day = value || todayInKenya();
  requireInput(isDay(day) && day >= todayInKenya(), 'Choose an effective date of today or later.');
  return day;
}

function digestPreview(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function buildMigrationPreview(ctx, input) {
  const { data, member, config } = ctx;
  requireInput(moneyRoles.includes(member.role), 'Only the property operator or finance can preview collection-reference migrations.', 403);
  const settings = data.collection ?? fresh();
  const channel = settings.channels.find(row => row.id === input.channel && row.active && row.referenceMode === 'structured');
  requireInput(channel, 'Choose an approved active structured PayBill channel.', 409);
  const block = typeof input.block === 'string' ? input.block : '';
  requireInput(data.units.some(unit => (unit.block ?? '') === block), 'Choose an existing block in this property.');
  const effectiveFrom = referenceDate(input.effectiveFrom);
  const buildingCode = validateBuildingCode(input.buildingCode ?? channel.buildingCodes.find(row => row.block === block)?.code);
  const currentCodes = channelForDate(channel, effectiveFrom).buildingCodes ?? [];
  const proposedChannel = { ...channel, buildingCodes: [...currentCodes.filter(row => row.block !== block), { block, code: buildingCode }] };
  const eligible = data.tenancies.filter(lease => !lease.movedOut && lease.unit &&
    (data.units.find(unit => unit.id === lease.unit)?.block ?? '') === block && leaseTerm(lease, effectiveFrom));
  const selected = input.tenancies == null ? eligible.map(lease => lease.id) : [...new Set(input.tenancies)];
  requireInput(selected.length > 0 && selected.every(id => eligible.some(lease => lease.id === id &&
    (data.units.find(unit => unit.id === lease.unit)?.block ?? '') === block)), 'Select current tenancies from the chosen block.');
  const selectedSet = new Set(selected);
  const rows = [];
  for (const unit of data.units.filter(row => (row.block ?? '') === block)) {
    const lease = data.tenancies.find(row => row.unit === unit.id && eligible.some(candidate => candidate.id === row.id));
    if (!lease) {
      rows.push({ unit: unit.id, unitLabel: unit.code, block, houseNumber: unit.houseNumber ?? '', tenancy: null,
        currentReference: '', proposedReference: '', status: unit.houseNumber ? 'vacant' : 'missing-house-number', included: false });
      continue;
    }
    const term = leaseTerm(lease, effectiveFrom);
    const current = tenantDestination(settings, lease, unit, config.property, effectiveFrom);
    let generated = null;
    try { generated = structuredReferenceForUnit(proposedChannel, unit); } catch { generated = null; }
    const candidate = generated && { tenancy: lease.id, channel: proposedChannel, reference: generated.reference, effectiveFrom };
    let status = !unit.houseNumber ? 'missing-house-number' : !generated ? 'missing-building-code'
      : current?.id === channel.id && canonicalCollectionReference(current.fields) === canonicalCollectionReference(generated.reference)
        ? 'already-current' : 'ready';
    if (candidate) {
      const duplicate = rows.some(row => row.tenancy && row.status === 'ready' && canonicalCollectionReference(row.proposedReference) === canonicalCollectionReference(candidate.reference));
      const historicalConflict = data.tenancies.some(other => other.id !== lease.id && (other.collectionReferences ?? []).some(mapping =>
        mapping.status === 'approved' && referencesConflict(candidate, { tenancy: other.id, channel: mapping.destination,
          reference: mapping.reference ?? mapping.destination?.fields, effectiveFrom: mapping.effectiveFrom, effectiveTo: mapping.effectiveTo })));
      if (duplicate || historicalConflict) status = 'conflict';
    }
    rows.push({ unit: unit.id, unitLabel: unit.code, block, houseNumber: unit.houseNumber ?? '', tenancy: lease.id,
      tenantName: lease.name, currentReference: current?.fields ?? term.reference,
      proposedReference: generated?.reference ?? '', status, included: status === 'ready' && selectedSet.has(lease.id) });
  }
  const hash = digestPreview(JSON.stringify({ channel: channel.id, accountId: channel.accountId, paybill: channel.paybill,
    block, buildingCode, effectiveFrom, selected, rows }));
  return { channel: channel.id, channelLabel: channel.label, paybill: channel.paybill, accountId: channel.accountId,
    block, buildingCode, effectiveFrom, eligibleTenancies: eligible.map(row => row.id), selectedTenancies: selected, rows, hash };
}

export async function previewCollectionMigration(db, ctx, input) {
  const preview = buildMigrationPreview(ctx, input);
  const selectedRows = preview.rows.filter(row => row.included && row.tenancy);
  if (selectedRows.length) {
    const siblings = await all(db, 'select p.id,p.settings_json,o.data_json from erp_property p left join erp_operations o on o.property_id=p.id where p.owner_subject=? and p.id<>?',
      ctx.owner.subject, ctx.id);
    const channel = { accountId: await sharedAccountScope((ctx.data.collection ?? fresh()).accounts.find(row => row.id === preview.accountId)) ?? preview.accountId,
      paybill: preview.paybill };
    for (const row of selectedRows) {
      const candidate = { tenancy: ctx.id + ':' + row.tenancy, channel, reference: row.proposedReference, effectiveFrom: preview.effectiveFrom };
      for (const sibling of siblings) {
        const config = JSON.parse(sibling.settings_json);
        const data = JSON.parse(sibling.data_json ?? '{}');
        const collection = data.collection ?? fresh();
        const scope = async accountId => await sharedAccountScope(collection.accounts.find(item => item.id === accountId)) ?? accountId;
        for (const lease of data.tenancies ?? []) {
          const unit = data.units?.find(item => item.id === lease.unit);
          const mappings = (lease.collectionReferences ?? []).filter(mapping => ['approved', 'historical'].includes(mapping.status) &&
            effectiveOn(mapping, preview.effectiveFrom) && mapping.destination?.accountId && mapping.destination?.paybill);
          const records = [];
          for (const mapping of mappings) records.push({ tenancy: sibling.id + ':' + lease.id,
            channel: { accountId: await scope(mapping.destination.accountId), paybill: mapping.destination.paybill },
            reference: mapping.reference ?? mapping.destination.fields, effectiveFrom: mapping.effectiveFrom,
            effectiveTo: mapping.effectiveTo });
          const current = tenantDestination(collection, lease, unit, config.property, preview.effectiveFrom);
          if (current?.accountId && current.paybill && current.fields) records.push({ tenancy: sibling.id + ':' + lease.id,
            channel: { accountId: await scope(current.accountId), paybill: current.paybill }, reference: current.fields,
            effectiveFrom: preview.effectiveFrom, effectiveTo: lease.terms?.find(term => covers(term, preview.effectiveFrom))?.end });
          if (records.some(existing => referencesConflict(candidate, existing))) {
            row.status = 'conflict';
            row.included = false;
            break;
          }
        }
        if (row.status === 'conflict') break;
      }
    }
    preview.hash = digestPreview(JSON.stringify({ channel: preview.channel, accountId: preview.accountId, paybill: preview.paybill,
      block: preview.block, buildingCode: preview.buildingCode, effectiveFrom: preview.effectiveFrom,
      selected: preview.selectedTenancies, rows: preview.rows }));
  }
  return preview;
}

function buildingCodes(ctx, input, existing) {
  const rows = Array.isArray(input.buildingCodes) ? input.buildingCodes : existing?.buildingCodes ?? [];
  const knownBlocks = new Set(ctx.data.units.map(unit => unit.block ?? ''));
  const seen = new Set();
  return rows.map(row => {
    const block = typeof row?.block === 'string' ? row.block : '';
    requireInput(knownBlocks.has(block), 'Choose an existing block from the property register before assigning its payment code.');
    const key = block.toUpperCase();
    requireInput(!seen.has(key), 'A building code can be configured only once for each existing block.');
    seen.add(key);
    return { block, code: validateBuildingCode(row.code) };
  });
}

async function channelDetails(ctx, settings, input, existing) {
  const label = text(input.label ?? existing?.label, 'a channel label', 55);
  const paybill = identifier(input.paybill ?? existing?.paybill, 'the PayBill number', 10);
  requireInput(/^\d{4,10}$/.test(paybill), 'Enter the numeric PayBill number using the confirmed payment instructions.');
  const referenceMode = input.referenceMode ?? existing?.referenceMode;
  requireInput(['lease', 'fixed', 'structured'].includes(referenceMode), 'Choose the confirmed account field format.');
  const fixedReference = referenceMode === 'fixed'
    ? validateCollectionReference(input.fixedReference ?? existing?.fixedReference, 'the exact fixed account reference') : '';
  const account = settings.accounts.find(row => row.id === (input.account ?? existing?.accountId));
  requireInput(account || !existing && input.account === 'new', 'Choose an existing receiving account or add a new one.');
  const accountDraft = !account ? {
    id: crypto.randomUUID(), label: text(input.accountLabel, 'a receiving account label', 65),
    holder: text(input.holder, 'the legal account holder', 90),
    hint: text(input.accountHint, 'a masked account reference', 34),
  } : null;
  if (accountDraft) {
    const explicitScope = input.accountScopeKey ? identifier(input.accountScopeKey, 'a workspace receiving-account key', 48).toUpperCase() : '';
    const identity = explicitScope ? 'owner-key\u0000' + explicitScope
      : accountDraft.holder.normalize('NFKC').trim().toUpperCase() + '\u0000' + accountDraft.hint.trim().replace(/\s+/g, '').toUpperCase();
    const bytes = new TextEncoder().encode(identity);
    accountDraft.scopeKey = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  if (accountDraft) requireInput(!settings.accounts.some(row => row.label.toLowerCase() === accountDraft.label.toLowerCase()),
    'A receiving account with that label already exists. Select it from the list.');
  const accountId = account?.id ?? accountDraft.id;
  requireInput(!existing || existing.paybill === paybill && existing.accountId === accountId,
    'To change the PayBill or receiving account, add a new channel and retire the old one.');
  requireInput(!existing || existing.referenceMode === referenceMode &&
    (referenceMode !== 'fixed' || existing.fixedReference === fixedReference),
  'To change an active channel reference format, add a reviewed replacement channel and migrate its tenancies.');
  const tenancies = Array.isArray(input.tenancies) ? [...new Set(input.tenancies)] : existing?.tenancies ?? [];
  requireInput(tenancies.every(id => ctx.data.tenancies.some(lease => lease.id === id && !lease.movedOut)),
    'Choose current or scheduled tenancies on this property.');
  const effectiveFrom = referenceDate(input.effectiveFrom ?? existing?.effectiveFrom);
  const structured = referenceMode === 'structured' ? {
    accountPrefix: validateAccountPrefix(input.accountPrefix ?? existing?.accountPrefix),
    template: validateStructuredReferenceTemplate(input.template ?? existing?.template ?? STRUCTURED_REFERENCE_TEMPLATE),
    buildingCodeSource: input.buildingCodeSource ?? existing?.buildingCodeSource ?? 'unit.block',
    houseNumberSource: input.houseNumberSource ?? existing?.houseNumberSource ?? 'unit.houseNumber',
    buildingCodes: buildingCodes(ctx, input, existing),
  } : {};
  requireInput(referenceMode !== 'structured' || structured.buildingCodeSource === 'unit.block' &&
    structured.houseNumberSource === 'unit.houseNumber', 'Use explicit property blocks and registered unit house numbers as the reference sources.');
  if (referenceMode === 'structured') {
    if (!existing) requireInput(!input.primary && !tenancies.length,
      'Keep a new structured channel unassigned. Use the previewed bulk reference migration to move existing tenancies safely.');
    else requireInput(existing.referenceMode === 'structured' && stable([...(existing.tenancies ?? [])].sort()) === stable([...tenancies].sort()) &&
      input.primary === existing.primary && stable(existing.buildingCodes) === stable(structured.buildingCodes) &&
      existing.accountPrefix === structured.accountPrefix && existing.template === structured.template &&
      existing.buildingCodeSource === structured.buildingCodeSource && existing.houseNumberSource === structured.houseNumberSource,
    'Use the previewed bulk reference migration to change structured references or tenancy assignments.');
  }
  return { id: existing?.id ?? crypto.randomUUID(), label, paybill, accountId, accountDraft, referenceMode,
    fixedReference, tenancies, primary: input.primary === true, active: true, effectiveFrom: existing?.effectiveFrom ?? effectiveFrom, ...structured };
}

function checkProposed(settings, channel, data) {
  requireInput(!settings.channels.some(row => row.id !== channel.id && row.active && row.paybill === channel.paybill &&
    row.accountId === channel.accountId && row.referenceMode === channel.referenceMode && row.fixedReference === channel.fixedReference),
  'This PayBill and account instruction already belong to another active channel.', 409);
  if (channel.referenceMode !== 'structured') return;
  const candidates = [];
  for (const lease of data.tenancies) {
    if (lease.movedOut || !channel.tenancies.includes(lease.id) && !channel.primary) continue;
    const unit = data.units.find(row => row.id === lease.unit);
    for (const term of lease.terms) {
      const generated = structuredReferenceForUnit(channel, unit);
      if (!generated) continue;
      const candidate = { tenancy: lease.id, channel, reference: generated.reference, effectiveFrom: channel.effectiveFrom };
      requireInput(!candidates.some(row => referencesConflict(candidate, row)),
        'Two active tenancies would receive the same account number for this PayBill and receiving account.', 409);
      for (const existing of data.tenancies.flatMap(row => row.collectionReferences ?? [])) {
        if (!['approved', 'historical'].includes(existing.status)) continue;
        requireInput(!referencesConflict(candidate, { tenancy: existing.tenancy, channel: existing.destination,
          reference: existing.reference ?? existing.destination?.fields, effectiveFrom: existing.effectiveFrom, effectiveTo: existing.effectiveTo }),
        'This account number is already held by another approved or historical tenancy mapping.', 409);
      }
      candidates.push(candidate);
    }
  }
}

function currentMapping(lease, day) {
  return (lease.collectionReferences ?? []).filter(row => ['approved', 'historical'].includes(row.status) && effectiveOn(row, day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null;
}

function transitionMapping(lease, destination, effectiveFrom, previous, metadata) {
  lease.collectionReferences ??= [];
  const current = currentMapping(lease, effectiveFrom);
  if (current) {
    requireInput(current.effectiveFrom <= effectiveFrom, 'An approved account reference already starts after this effective date.', 409);
    current.effectiveTo = effectiveFrom;
    current.status = 'historical';
  } else if (previous) {
    const start = leaseTerm(lease, todayInKenya())?.start ?? todayInKenya();
    if (start < effectiveFrom) lease.collectionReferences.push({ ...metadata, effectiveFrom: start, effectiveTo: effectiveFrom,
      status: 'approved', reference: previous.fields, destination: previous });
  }
  if (destination) lease.collectionReferences.push({ ...metadata, effectiveFrom, effectiveTo: null, status: 'approved',
    reference: destination.fields, destination });
}

function proposedDestination(settings, lease, data, propertyName, day) {
  const unit = data.units.find(row => row.id === lease.unit);
  return channelDestination(channelForLease(settings, lease, day), lease, unit, leaseTerm(lease, day), propertyName, day);
}

function checkMappingConflict(lease, destination, effectiveFrom, data) {
  if (!destination) return;
  const candidate = { tenancy: lease.id, channel: destination, reference: destination.fields, effectiveFrom };
  for (const other of data.tenancies) {
    for (const mapping of other.collectionReferences ?? []) {
      if (!['approved', 'historical'].includes(mapping.status)) continue;
      requireInput(!referencesConflict(candidate, { tenancy: other.id, channel: mapping.destination,
        reference: mapping.reference ?? mapping.destination?.fields, effectiveFrom: mapping.effectiveFrom, effectiveTo: mapping.effectiveTo }),
      'This collection reference conflicts with another approved historical mapping in the same receiving-account and PayBill scope.', 409);
    }
  }
}

function reviewerSubjects(owner, data) {
  return [owner.subject, ...data.grants.filter(row => row.active && row.role === 'finance').map(row => row.subject)];
}

function scheduleChannelRouting(settings, draft, current, leases, effectiveFrom) {
  const target = current ?? draft;
  const today = todayInKenya();
  const immediate = effectiveFrom <= today;
  target.tenancyHistory ??= [];
  target.primaryHistory ??= [];
  const desiredTenancies = new Set(draft.tenancies ?? []);
  const existingTenancies = new Set(leases.filter(lease => current && assignedAt(current, lease.id, effectiveFrom)).map(lease => lease.id));
  for (const lease of leases) {
    const had = existingTenancies.has(lease.id);
    const wants = desiredTenancies.has(lease.id);
    if (had !== wants) {
      requireInput(!target.tenancyHistory.some(row => row.tenancy === lease.id && row.effectiveFrom === effectiveFrom),
        'A tenancy assignment already has a change on this effective date.', 409);
      target.tenancyHistory.push({ tenancy: lease.id, assigned: wants, effectiveFrom });
      if (immediate) {
        target.tenancies = wants ? [...new Set([...(target.tenancies ?? []), lease.id])]
          : (target.tenancies ?? []).filter(id => id !== lease.id);
      }
    }
    if (!wants) continue;
    for (const other of settings.channels) {
      if (other.id === draft.id || !assignedAt(other, lease.id, effectiveFrom)) continue;
      other.tenancyHistory ??= [];
      requireInput(!other.tenancyHistory.some(row => row.tenancy === lease.id && row.effectiveFrom === effectiveFrom),
        'The tenancy already has another channel assignment change on this effective date.', 409);
      other.tenancyHistory.push({ tenancy: lease.id, assigned: false, effectiveFrom });
      if (immediate) other.tenancies = (other.tenancies ?? []).filter(id => id !== lease.id);
    }
  }
  const oldPrimary = !!(current && primaryAt(current, effectiveFrom));
  const newPrimary = draft.primary === true;
  if (oldPrimary !== newPrimary) {
    requireInput(!target.primaryHistory.some(row => row.effectiveFrom === effectiveFrom),
      'A default channel change is already recorded for this effective date.', 409);
    target.primaryHistory.push({ primary: newPrimary, effectiveFrom });
    if (immediate) target.primary = newPrimary;
  }
  if (newPrimary) for (const other of settings.channels) {
    if (other.id === draft.id || !primaryAt(other, effectiveFrom)) continue;
    other.primaryHistory ??= [];
    requireInput(!other.primaryHistory.some(row => row.effectiveFrom === effectiveFrom),
      'A default channel change is already recorded for this effective date.', 409);
    other.primaryHistory.push({ primary: false, effectiveFrom });
    if (immediate) other.primary = false;
  }
  if (immediate) target.tenancies = [...desiredTenancies];
  return target;
}

export async function assertWorkspaceCollectionReferenceUniqueness(db, ctx) {
  const siblings = await all(db, 'select p.id,p.settings_json,o.data_json from erp_property p left join erp_operations o on o.property_id=p.id where p.owner_subject=?',
    ctx.owner.subject);
  const records = [];
  for (const sibling of siblings) {
    const config = JSON.parse(sibling.settings_json);
    const data = sibling.id === ctx.id ? ctx.data : JSON.parse(sibling.data_json ?? '{}');
    const collection = data.collection ?? fresh();
    const scopedAccount = async accountId => await sharedAccountScope(collection.accounts.find(row => row.id === accountId)) ?? accountId;
    for (const lease of data.tenancies ?? []) {
      const unit = (data.units ?? []).find(row => row.id === lease.unit);
      for (const mapping of lease.collectionReferences ?? []) {
        if (!['approved', 'historical'].includes(mapping.status)) continue;
        const destination = mapping.destination;
        if (!destination?.accountId || !destination.paybill || !mapping.reference) continue;
        records.push({ property: sibling.id, tenancy: lease.id, accountId: await scopedAccount(destination.accountId), paybill: destination.paybill,
          reference: canonicalCollectionReference(mapping.reference), from: mapping.effectiveFrom ?? '0000-01-01',
          to: mapping.effectiveTo ?? '9999-12-31' });
      }
      for (const term of lease.terms ?? []) {
        const day = term.start > todayInKenya() ? term.start : todayInKenya();
        const destination = tenantDestination(collection, lease, unit, config.property, day);
        if (!destination?.accountId || !destination.paybill || !destination.fields) continue;
        records.push({ property: sibling.id, tenancy: lease.id, accountId: await scopedAccount(destination.accountId), paybill: destination.paybill,
          reference: canonicalCollectionReference(destination.fields), from: day > term.start ? day : term.start,
          to: term.end ?? '9999-12-31' });
      }
    }
  }
  const unique = new Map();
  for (const record of records) {
    const key = [record.property, record.tenancy, record.accountId, record.paybill, record.reference, record.from, record.to].join('\u0000');
    unique.set(key, record);
  }
  const rows = [...unique.values()];
  for (let index = 0; index < rows.length; index++) for (let other = index + 1; other < rows.length; other++) {
    const a = rows[index], b = rows[other];
    if (a.property === b.property && a.tenancy === b.tenancy || a.accountId !== b.accountId || a.paybill !== b.paybill ||
        a.reference !== b.reference || a.from >= b.to || b.from >= a.to) continue;
    requireInput(false, 'This collection reference is already assigned within the same receiving-account and PayBill scope. Check the other property before approving.', 409);
  }
}

export async function applyCollection(db, ctx, action, input, at, notify) {
  const { member, data, owner, config } = ctx;
  requireInput(moneyRoles.includes(member.role), 'Only the property operator and finance can manage PayBill instructions.', 403);
  const settings = data.collection ??= fresh();
  if (action === 'collection-migration-propose') {
    requireInput(settings.proposals.length < 160, 'This property has reached its collection review limit.', 409);
    const preview = await previewCollectionMigration(db, ctx, input);
    requireInput(preview.hash === input.previewHash, 'The property changed after preview. Generate a fresh preview.', 409);
    const selectedRows = preview.rows.filter(row => row.included);
    requireInput(selectedRows.length > 0 && selectedRows.every(row => row.status === 'ready'),
      'Select only complete, conflict-free tenancy references for review.');
    const proposal = { id: crypto.randomUUID(), kind: 'migration', change: 'building-reference-migration',
      channel: preview.channel, channelLabel: preview.channelLabel, paybill: preview.paybill, accountId: preview.accountId,
      block: preview.block, buildingCode: preview.buildingCode, effectiveFrom: preview.effectiveFrom,
      tenancies: selectedRows.map(row => row.tenancy), previewHash: preview.hash, previewRows: preview.rows,
      status: 'review', maker: member.subject, by: member.name, at,
      reason: memo(input.reason, 'the reason for this migration', 350) };
    settings.proposals.push(proposal);
    notify(reviewerSubjects(owner, data), 'Building payment-reference migration awaiting review', 'settings', proposal.id);
    return { summary: 'Reference migration submitted for independent review', target: proposal.id };
  }
  if (action === 'collection-reference-propose') {
    requireInput(settings.proposals.length < 160, 'This property has reached its collection review limit.', 409);
    const lease = data.tenancies.find(row => row.id === input.tenancy && !row.movedOut);
    requireInput(lease, 'Choose a current tenancy in this property.', 404);
    const effectiveFrom = referenceDate(input.effectiveFrom);
    const channel = settings.channels.find(row => row.id === input.channel && channelAvailable(row, effectiveFrom));
    requireInput(channel, 'Choose an approved active PayBill channel.', 409);
    const reference = validateCollectionReference(input.reference, 'the authorised account reference');
    const destination = { ...channelName(channel), accountId: channel.accountId, referenceMode: 'override', fields: reference,
      buildingName: data.units.find(row => row.id === lease.unit)?.block || config.property,
      buildingCode: null, houseNumber: data.units.find(row => row.id === lease.unit)?.houseNumber ?? '', effectiveFrom };
    checkMappingConflict(lease, destination, effectiveFrom, data);
    const proposal = { id: crypto.randomUUID(), kind: 'reference', change: 'override', tenancy: lease.id,
      tenantName: lease.name, destination, effectiveFrom, status: 'review', maker: member.subject, by: member.name, at,
      reason: memo(input.reason, 'the reason and supporting evidence for this reference override', 350) };
    settings.proposals.push(proposal);
    notify(reviewerSubjects(owner, data), 'Collection reference override awaiting review', 'settings', proposal.id);
    return { summary: 'Collection reference override submitted for review', target: proposal.id };
  }
  if (action === 'collection-propose') {
    requireInput(settings.proposals.length < 160, 'This property has reached its collection review limit.', 409);
    const existing = input.id ? settings.channels.find(row => row.id === input.id && row.active) : null;
    requireInput(!input.id || existing, 'This active PayBill channel is unavailable.', 404);
    requireInput(input.change === 'retire' ? existing : input.change === 'publish', 'Choose a destination change.');
    requireInput(!existing || !settings.proposals.some(row => row.channel?.id === existing.id && row.status === 'review'),
      'That channel already has a change awaiting review.', 409);
    if (!existing) requireInput(settings.channels.filter(row => row.active).length < 10, 'Retire an unused channel before adding another.', 409);
    const channel = input.change === 'retire' ? { ...existing, active: false, effectiveTo: referenceDate(input.effectiveFrom) }
      : await channelDetails(ctx, settings, input, existing);
    if (channel.active) checkProposed(settings, channel, data);
    const proposal = { id: crypto.randomUUID(), kind: 'channel', change: input.change, channel,
      effectiveFrom: input.change === 'retire' ? channel.effectiveTo : referenceDate(input.effectiveFrom ?? channel.effectiveFrom),
      status: 'review', maker: member.subject,
      by: member.name, at, reason: memo(input.reason, 'the reason for this change', 350) };
    settings.proposals.push(proposal);
    notify(reviewerSubjects(owner, data), 'PayBill instructions awaiting review', 'settings', proposal.id);
    return { summary: 'PayBill change submitted for review', target: proposal.id };
  }

  const proposal = settings.proposals.find(row => row.id === input.id);
  requireInput(proposal?.status === 'review', 'This PayBill change is no longer awaiting review.', 409);
  requireInput(proposal.maker !== member.subject, 'A separate finance user or operator must review this change.', 403);
  requireInput(['approved', 'rejected'].includes(input.decision), 'Choose approve or decline.');
  proposal.result = { by: member.name, at, note: memo(input.note, 'a review note and evidence reference', 450) };
  proposal.status = input.decision;
  if (input.decision === 'approved' && proposal.kind === 'migration') {
    const preview = await previewCollectionMigration(db, ctx, { channel: proposal.channel, block: proposal.block,
      buildingCode: proposal.buildingCode, effectiveFrom: proposal.effectiveFrom, tenancies: proposal.tenancies });
    requireInput(preview.hash === proposal.previewHash, 'The property changed after the migration was submitted. Decline and submit a fresh preview.', 409);
    const selectedRows = preview.rows.filter(row => proposal.tenancies.includes(row.tenancy));
    requireInput(selectedRows.length === proposal.tenancies.length && selectedRows.every(row => row.status === 'ready'),
      'A selected tenancy is no longer ready for this migration. Decline and review an updated preview.', 409);
    const channel = settings.channels.find(row => row.id === proposal.channel && row.active && row.referenceMode === 'structured');
    requireInput(channel, 'The structured PayBill channel is no longer active.', 409);
    const codes = channelForDate(channel, proposal.effectiveFrom).buildingCodes ?? [];
    const nextCodes = [...codes.filter(row => row.block !== proposal.block), { block: proposal.block, code: proposal.buildingCode }];
    channel.buildingCodeHistory ??= [];
    requireInput(!channel.buildingCodeHistory.some(row => row.effectiveFrom === proposal.effectiveFrom),
      'A building code change is already recorded for this effective date.', 409);
    channel.buildingCodeHistory.push({ effectiveFrom: proposal.effectiveFrom, buildingCodes: nextCodes,
      maker: proposal.by, reviewer: member.name, approvedAt: at, reason: proposal.reason });
    if (proposal.effectiveFrom <= todayInKenya()) channel.buildingCodes = nextCodes;
    const changed = [];
    for (const row of selectedRows) {
      const lease = data.tenancies.find(item => item.id === row.tenancy);
      const unit = data.units.find(item => item.id === lease.unit);
      const term = leaseTerm(lease, proposal.effectiveFrom);
      const previous = tenantDestination(settings, lease, unit, config.property, proposal.effectiveFrom);
      const destination = channelDestination(channelForDate(channel, proposal.effectiveFrom), lease, unit, term, config.property, proposal.effectiveFrom);
      requireInput(destination, 'A selected tenancy no longer has a complete payment reference.', 409);
      checkMappingConflict(lease, destination, proposal.effectiveFrom, data);
      transitionMapping(lease, destination, proposal.effectiveFrom, previous,
        { tenancy: lease.id, channelId: channel.id, source: 'bulk-generated', reason: proposal.reason,
          maker: proposal.by, reviewer: member.name, approvedAt: at });
      if (proposal.effectiveFrom === todayInKenya()) changed.push(lease.id);
    }
    const assignedTenancies = [...new Set([...(channel.tenancies ?? []), ...selectedRows.map(row => row.tenancy)])];
    scheduleChannelRouting(settings, { ...channel, tenancies: assignedTenancies, primary: channel.primary }, channel,
      data.tenancies, proposal.effectiveFrom);
    notify(data.grants.filter(row => row.active && row.role === 'tenant' && changed.includes(row.scope)).map(row => row.subject),
      'Your payment instructions were updated', 'portal', null);
  } else if (input.decision === 'approved' && proposal.kind === 'reference') {
    const lease = data.tenancies.find(row => row.id === proposal.tenancy && !row.movedOut);
    requireInput(lease, 'The tenancy was closed or moved out; decline this proposal and review the current record.', 409);
    checkMappingConflict(lease, proposal.destination, proposal.effectiveFrom, data);
    const previous = tenantDestination(settings, lease, data.units.find(row => row.id === lease.unit), config.property, proposal.effectiveFrom);
    transitionMapping(lease, proposal.destination, proposal.effectiveFrom, previous,
      { tenancy: lease.id, channelId: proposal.destination.id, source: 'override', reason: proposal.reason,
        maker: proposal.by, reviewer: member.name, approvedAt: at });
    if (proposal.effectiveFrom === todayInKenya()) notify(data.grants.filter(row => row.active && row.role === 'tenant' && row.scope === lease.id).map(row => row.subject),
      'Your payment instructions were updated', 'portal', null);
  } else if (input.decision === 'approved') {
    const { accountDraft, ...channel } = proposal.channel;
    if (channel.active) checkProposed(settings, channel, data);
    if (channel.active && !settings.channels.some(row => row.id === channel.id)) {
      requireInput(settings.channels.filter(row => row.active).length < 10, 'Retire an unused channel before adding another.', 409);
    }
    if (accountDraft) {
      requireInput(!settings.accounts.some(row => row.label.toLowerCase() === accountDraft.label.toLowerCase()),
        'A receiving account with that label was added. Decline and resubmit using the existing account.', 409);
      settings.accounts.push(accountDraft);
    }
    const current = settings.channels.find(row => row.id === channel.id);
    const effectiveFrom = proposal.change === 'retire' ? channel.effectiveTo : proposal.effectiveFrom ?? channel.effectiveFrom ?? todayInKenya();
    const before = new Map(data.tenancies.map(lease => [lease.id,
      tenantDestination(settings, lease, data.units.find(row => row.id === lease.unit), config.property, effectiveFrom)]));
    const routed = channel.active ? scheduleChannelRouting(settings, channel, current, data.tenancies, effectiveFrom) : channel;
    const next = { ...channel, tenancies: routed.tenancies ?? [], primary: routed.primary ?? false,
      tenancyHistory: routed.tenancyHistory ?? [], primaryHistory: routed.primaryHistory ?? [], changedAt: at };
    if (current) Object.assign(current, next);
    else settings.channels.push(next);
    const changed = [];
    for (const lease of data.tenancies) {
      const previous = before.get(lease.id);
      let priorMapping = null;
      if (!channel.active && previous?.id === channel.id) {
        priorMapping = currentMapping(lease, effectiveFrom);
        if (priorMapping) { priorMapping.effectiveTo = effectiveFrom; priorMapping.status = 'historical'; }
      }
      const destination = proposedDestination(settings, lease, data, config.property, effectiveFrom);
      if (stable(previous) === stable(destination) && !priorMapping) continue;
      if (destination?.referenceMode === 'structured') checkMappingConflict(lease, destination, effectiveFrom, data);
      transitionMapping(lease, destination, effectiveFrom, priorMapping ? null : previous,
        { tenancy: lease.id, channelId: destination?.id ?? previous?.id ?? channel.id,
          source: destination?.referenceMode === 'structured' ? 'generated' : 'channel', maker: proposal.by,
          reviewer: member.name, approvedAt: at });
      if (effectiveFrom === todayInKenya()) changed.push(lease.id);
    }
    notify(data.grants.filter(row => row.active && row.role === 'tenant' && changed.includes(row.scope)).map(row => row.subject),
      'Your payment instructions were updated', 'portal', null);
  }
  notify([proposal.maker], 'PayBill review completed', 'settings', proposal.id);
  return { summary: input.decision === 'approved' ? 'PayBill instructions updated' : 'PayBill change declined', target: proposal.id };
}
