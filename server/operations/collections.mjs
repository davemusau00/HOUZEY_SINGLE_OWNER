import { covers, moneyRoles, todayInKenya } from '../../shared/operations.mjs';
import { identifier, memo, requireInput, text } from '../books/inputs.mjs';

const fresh = () => ({ accounts: [], channels: [], proposals: [] });

function channelName({ id, label, paybill }) {
  return { id, label, paybill };
}

export function tenantDestination(settings, lease) {
  if (!lease) return null;
  const term = lease.terms.find(term => covers(term, todayInKenya()));
  if (!term) return null;
  const assigned = settings.channels.find(channel => channel.tenancies.includes(lease.id));
  const channel = assigned ?? settings.channels.find(channel => channel.primary);
  if (!channel?.active) return null;
  return { ...channelName(channel), fields: channel.referenceMode === 'lease' ? term.reference : channel.fixedReference };
}

export function collectionView({ data, member }) {
  const settings = data.collection ?? fresh();
  const activeChannels = settings.channels.filter(row => row.active).map(channelName);
  if (moneyRoles.includes(member.role)) return {
    mode: 'manual', accounts: settings.accounts, channels: settings.channels, activeChannels,
    proposals: [...settings.proposals.filter(row => row.status === 'review'),
      ...settings.proposals.filter(row => row.status !== 'review').slice(-20)]
      .map(({ maker, ...row }) => ({ ...row, mine: maker === member.subject })),
  };
  if (member.role === 'tenant') return {
    configured: settings.channels.length > 0, activeChannels,
    destination: tenantDestination(settings, data.tenancies.find(row => row.id === member.scope)),
  };
  return member.role === 'desk' ? { activeChannels } : null;
}

export function reportedChannel(ctx, value) {
  if (!value) return null;
  if (value === 'external') return { id: 'external', label: 'Different or external recipient' };
  if (value === 'bank') return { id: 'bank', label: 'Direct bank payment' };
  const row = ctx.data.collection?.channels.find(channel => channel.id === value && channel.active);
  requireInput(row, 'Choose a currently listed PayBill or report a different recipient.');
  return channelName(row);
}

export function verifiedChannel(ctx, input, receipt) {
  if (!input.verifiedChannel) return null;
  const row = ctx.data.collection?.channels.find(channel => channel.id === input.verifiedChannel);
  requireInput(row && (receipt.sourceAccount ? row.accountId === receipt.sourceAccount : receipt.rail === 'paybill'),
    'Choose a PayBill destination supported by the approved receipt.');
  return { ...channelName(row), source: memo(input.channelEvidence, 'the independent receiving record reference', 180) };
}

function channelDetails(ctx, settings, input, existing) {
  const label = text(input.label, 'a channel label', 55);
  const paybill = identifier(input.paybill, 'the PayBill number', 10);
  requireInput(/^\d{4,10}$/.test(paybill), 'Enter the numeric PayBill number using the confirmed payment instructions.');
  const { referenceMode } = input;
  requireInput(['lease', 'fixed'].includes(referenceMode), 'Choose the confirmed account field format.');
  const fixedReference = referenceMode === 'fixed' ? identifier(input.fixedReference, 'the exact fixed account field', 80) : '';
  const account = settings.accounts.find(row => row.id === input.account);
  requireInput(input.account === 'new' || account, 'Choose an existing receiving account or add a new one.');
  const accountDraft = account ? null : {
    id: crypto.randomUUID(), label: text(input.accountLabel, 'a receiving account label', 65),
    holder: text(input.holder, 'the legal account holder', 90),
    hint: text(input.accountHint, 'a masked account reference', 34),
  };
  if (accountDraft) requireInput(!settings.accounts.some(row => row.label.toLowerCase() === accountDraft.label.toLowerCase()),
    'A receiving account with that label already exists. Select it from the list.');
  const accountId = account?.id ?? accountDraft.id;
  requireInput(!existing || existing.paybill === paybill && existing.accountId === accountId &&
    existing.referenceMode === referenceMode && existing.fixedReference === fixedReference,
  'To change the destination or account field, add a new channel and retire the old one.');
  const tenancies = Array.isArray(input.tenancies) ? [...new Set(input.tenancies)] : [];
  requireInput(tenancies.every(id => ctx.data.tenancies.some(lease => lease.id === id && !lease.movedOut)), 'Choose current or scheduled tenancies on this property.');
  return { id: existing?.id ?? crypto.randomUUID(), label, paybill, accountId, accountDraft, referenceMode,
    fixedReference, tenancies, primary: input.primary === true, active: true };
}

function checkProposed(settings, channel) {
  requireInput(!settings.channels.some(row => row.id !== channel.id && row.active && row.paybill === channel.paybill &&
    row.referenceMode === channel.referenceMode && row.fixedReference === channel.fixedReference),
  'This PayBill and account instruction already belong to another active channel.', 409);
}

export function applyCollection(ctx, action, input, at, notify) {
  const { member, data, owner } = ctx;
  requireInput(moneyRoles.includes(member.role), 'Only the property operator and finance can manage PayBill instructions.', 403);
  const settings = data.collection ??= fresh();
  if (action === 'collection-propose') {
    requireInput(settings.proposals.length < 160, 'This property has reached its collection review limit.', 409);
    const existing = input.id ? settings.channels.find(row => row.id === input.id && row.active) : null;
    requireInput(!input.id || existing, 'This active PayBill channel is unavailable.', 404);
    requireInput(input.change === 'retire' ? existing : input.change === 'publish', 'Choose a destination change.');
    requireInput(!existing || !settings.proposals.some(row => row.channel.id === existing.id && row.status === 'review'),
      'That channel already has a change awaiting review.', 409);
    if (!existing) requireInput(settings.channels.filter(row => row.active).length < 10, 'Retire an unused channel before adding another.', 409);
    const channel = input.change === 'retire' ? { ...existing, active: false } : channelDetails(ctx, settings, input, existing);
    if (channel.active) checkProposed(settings, channel);
    const proposal = { id: crypto.randomUUID(), change: input.change, channel, status: 'review', maker: member.subject,
      by: member.name, at, reason: memo(input.reason, 'the reason for this change', 350) };
    settings.proposals.push(proposal);
    const reviewers = [owner.subject, ...data.grants.filter(row => row.active && row.role === 'finance').map(row => row.subject)];
    notify(reviewers, 'PayBill instructions awaiting review', 'settings', proposal.id);
    return { summary: 'PayBill change submitted for review', target: proposal.id };
  }

  const proposal = settings.proposals.find(row => row.id === input.id);
  requireInput(proposal?.status === 'review', 'This PayBill change is no longer awaiting review.', 409);
  requireInput(proposal.maker !== member.subject, 'A separate finance user or operator must review this change.', 403);
  requireInput(['approved', 'rejected'].includes(input.decision), 'Choose approve or decline.');
  proposal.result = { by: member.name, at, note: memo(input.note, 'a review note and evidence reference', 450) };
  proposal.status = input.decision;
  if (input.decision === 'approved') {
    const { accountDraft, ...channel } = proposal.channel;
    if (channel.active) checkProposed(settings, channel);
    if (channel.active && !settings.channels.some(row => row.id === channel.id)) {
      requireInput(settings.channels.filter(row => row.active).length < 10, 'Retire an unused channel before adding another.', 409);
    }
    if (accountDraft) {
      requireInput(!settings.accounts.some(row => row.label.toLowerCase() === accountDraft.label.toLowerCase()),
        'A receiving account with that label was added. Decline and resubmit using the existing account.', 409);
      settings.accounts.push(accountDraft);
    }
    const before = new Map(data.tenancies.map(lease => [lease.id, JSON.stringify(tenantDestination(settings, lease))]));
    if (channel.active) {
      for (const other of settings.channels) {
        if (other.id === channel.id) continue;
        if (channel.primary) other.primary = false;
        other.tenancies = other.tenancies.filter(lease => !channel.tenancies.includes(lease));
      }
    }
    const current = settings.channels.find(row => row.id === channel.id);
    const next = { ...channel, changedAt: at };
    if (current) Object.assign(current, next);
    else settings.channels.push(next);
    const changed = data.tenancies.filter(lease => before.get(lease.id) !== JSON.stringify(tenantDestination(settings, lease))).map(lease => lease.id);
    notify(data.grants.filter(row => row.active && row.role === 'tenant' && changed.includes(row.scope)).map(row => row.subject),
      'Your payment instructions were updated', 'portal', null);
  }
  notify([proposal.maker], 'PayBill review completed', 'settings', proposal.id);
  return { summary: input.decision === 'approved' ? 'PayBill instructions updated' : 'PayBill change declined', target: proposal.id };
}
