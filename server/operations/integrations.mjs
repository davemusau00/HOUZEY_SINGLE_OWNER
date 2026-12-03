import { requireInput } from '../books/inputs.mjs';

/**
 * Provider adapters are installed in code after their contracts are approved.
 * An SMS driver submits messages and reconciles provider delivery evidence.
 * A receiving driver authenticates notifications and independently verifies transactions.
 * Keep provider messages and bank evidence separate from payment posting.
 */
export const integrationProviders = Object.freeze({
  sms: Object.freeze([]),
  receiving: Object.freeze([Object.freeze({ id: 'kcb-buni', label: 'KCB BUNI', driver: null })]),
});

export const kcbOnboardingAction = 'kcb-onboarding';
const onboardingModes = ['manual', 'pending'];
const approvedChannels = data => (data.collection?.channels ?? []).filter(channel => channel.active);

export function integrationView({ data }) {
  const buni = integrationProviders.receiving.find(item => item.id === 'kcb-buni');
  return {
    sms: { status: 'disabled', providers: integrationProviders.sms.map(({ id, label }) => ({ id, label })) },
    kcb: {
      label: buni.label,
      channels: approvedChannels(data).map(({ id, label, paybill }) => ({
        id, label, paybill,
        mode: data.integrations?.kcb?.[id]?.mode ?? 'manual',
        updatedAt: data.integrations?.kcb?.[id]?.updatedAt ?? null,
      })),
    },
  };
}

export function applyKcbOnboarding({ data, owner, member }, { channelId, mode }, at) {
  requireInput(member.subject === owner.subject, 'Only the workspace owner can change integration settings.', 403);
  requireInput(onboardingModes.includes(mode), 'Choose manual statements or BUNI onboarding pending.');
  const channel = approvedChannels(data).find(row => row.id === channelId);
  requireInput(channel, 'Choose an approved PayBill channel for this property.', 404);
  const integrations = data.integrations ??= {};
  const kcb = integrations.kcb ??= {};
  requireInput((kcb[channel.id]?.mode ?? 'manual') !== mode, 'This channel already uses that setting.', 409);
  kcb[channel.id] = { mode, updatedAt: at };
  return { summary: mode === 'pending' ? 'BUNI onboarding marked pending for ' + channel.label :
    'Manual statements selected for ' + channel.label, target: channel.id };
}
