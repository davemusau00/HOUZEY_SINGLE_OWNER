import { all, one } from '../db/queries.mjs';
import { digest } from '../books/commands.mjs';
import { memo, requireInput } from '../books/inputs.mjs';
import { covers, todayInKenya } from '../../shared/operations.mjs';
import { proofFor, propertyBooks } from './book-data.mjs';
import { operationWrite } from './write.mjs';
import { tenantDestination } from './collections.mjs';
import { noticeCategory } from '../../shared/notices.mjs';

const campaignRoles = ['operator', 'manager'];
// A confirmed campaign expands to two guarded writes per tenancy plus audit, push and snapshot writes.
// Keep the bounded unit below the hosted SQLite batch ceiling until a persistent worker is introduced.
const maxRecipients = 40;
const maxCampaigns = 100;
const allowedVariables = new Set(['tenant_name', 'property', 'property_name', 'unit', 'bill_reference', 'eligible_balance',
  'building_code', 'house_number', 'paybill', 'collection_reference', 'outstanding_balance', 'due_date']);
const uuid = () => crypto.randomUUID();

const messageTemplates = {
  announcement: {
    en: ['Property announcement', 'Hello {{tenant_name}}, {{property}} has an update for residents of {{unit}}. Please check your HOUZEY portal for details.'],
    sw: ['Tangazo la mali', 'Habari {{tenant_name}}, {{property}} ina taarifa kwa wakazi wa {{unit}}. Tafadhali angalia akaunti yako ya HOUZEY.'],
  },
  rent_reminder: {
    en: ['Rent reminder', 'Hello {{tenant_name}}, your rent balance is {{outstanding_balance}}. To pay, use M-PESA PayBill {{paybill}}, account {{collection_reference}}. Review your current bill in HOUZEY.'],
    sw: ['Kumbusho la kodi', 'Habari {{tenant_name}}, salio lako la kodi ni {{outstanding_balance}}. Kulipa, tumia PayBill {{paybill}}, akaunti {{collection_reference}}. Kagua bili yako ya sasa kwenye HOUZEY.'],
  },
  payment_deadline: {
    en: ['Upcoming payment deadline', 'Hello {{tenant_name}}, bill {{bill_reference}} for {{unit}} has a verified balance of {{eligible_balance}} due on {{due_date}}. Check the current bill in your HOUZEY portal.'],
    sw: ['Tarehe ya malipo inakaribia', 'Habari {{tenant_name}}, bili {{bill_reference}} ya {{unit}} ina salio lililothibitishwa la {{eligible_balance}}, tarehe ya malipo ni {{due_date}}. Angalia bili yako kwenye akaunti ya HOUZEY.'],
  },
  overdue_balance: {
    en: ['Overdue balance', 'Hello {{tenant_name}}, bill {{bill_reference}} for {{unit}} has an undisputed verified balance of {{eligible_balance}}, due {{due_date}}. Please review your current account or contact the property team if you have already paid.'],
    sw: ['Salio la bili iliyochelewa', 'Habari {{tenant_name}}, bili {{bill_reference}} ya {{unit}} ina salio lililothibitishwa lisilo na mgogoro la {{eligible_balance}}, tarehe yake ilikuwa {{due_date}}. Tafadhali kagua akaunti yako au wasiliana na timu ikiwa tayari umelipa.'],
  },
  inspection_notice: {
    en: ['Inspection notice', 'Hello {{tenant_name}}, please contact the property team to confirm an inspection for {{unit}} at {{property}}.'],
    sw: ['Taarifa ya ukaguzi', 'Habari {{tenant_name}}, tafadhali wasiliana na timu ya mali kuthibitisha ukaguzi wa {{unit}} katika {{property}}.'],
  },
  water_interruption: {
    en: ['Water interruption', 'Hello {{tenant_name}}, the property team will share water service updates for {{property}} in your HOUZEY portal.'],
    sw: ['Kukatika kwa maji', 'Habari {{tenant_name}}, timu ya mali itashiriki taarifa za huduma ya maji ya {{property}} kwenye akaunti yako ya HOUZEY.'],
  },
  maintenance_notice: {
    en: ['Maintenance notice', 'Hello {{tenant_name}}, please check your HOUZEY portal for the maintenance update concerning {{unit}} at {{property}}.'],
    sw: ['Taarifa ya matengenezo', 'Habari {{tenant_name}}, tafadhali angalia akaunti yako ya HOUZEY kwa taarifa ya matengenezo ya {{unit}} katika {{property}}.'],
  },
  lease_renewal: {
    en: ['Lease renewal', 'Hello {{tenant_name}}, please contact the property team about the lease for {{unit}} at {{property}}.'],
    sw: ['Kusasisha mkataba', 'Habari {{tenant_name}}, tafadhali wasiliana na timu ya mali kuhusu mkataba wa {{unit}} katika {{property}}.'],
  },
};

function validateTemplate(value, label) {
  const raw = memo(value, label, 1000);
  const names = [...raw.matchAll(/{{\s*([^{}]+?)\s*}}/g)].map(match => match[1]);
  requireInput(!/[{}]/.test(raw.replace(/{{\s*[^{}]+?\s*}}/g, '')), 'Use complete {{variable}} names in the message.');
  requireInput(names.every(name => allowedVariables.has(name)), 'The message contains an unsupported personalisation field.');
  return raw;
}

function unpackTemplates(row) {
  if (row.template === 'custom') return { en: [row.title_template, row.body_template], sw: null };
  try { return JSON.parse(row.title_template); } catch { return {}; }
}

function activeLeases(ctx, today) {
  return ctx.data.tenancies.filter(lease => !lease.movedOut && lease.terms?.some(term => covers(term, today)));
}

function leaseUnit(ctx, lease) {
  return ctx.data.units.find(unit => unit.id === lease.unit);
}

const unitLabel = unit => [unit?.block, unit?.floor, unit?.code].filter(Boolean).join(' / ');
const disputeByBill = (disputes, billId) => disputes.filter(row => row.bill === billId && row.status === 'open')
  .reduce((total, row) => total + row.amount, 0);

function validateAudience(raw, ctx) {
  requireInput(raw && typeof raw === 'object' && !Array.isArray(raw), 'Choose a broadcast audience.');
  const mode = raw.mode ?? 'all';
  requireInput(['all', 'selected'].includes(mode), 'Choose all matching tenants or selected tenants.');
  const tenancyIds = Array.isArray(raw.tenancyIds) ? [...new Set(raw.tenancyIds)] : [];
  requireInput(mode !== 'selected' || tenancyIds.length > 0, 'Select at least one tenancy.');
  requireInput(tenancyIds.length <= maxRecipients, 'Select no more than 40 tenancies per campaign.', 413);
  if (mode === 'selected') requireInput(tenancyIds.every(id => ctx.data.tenancies.some(lease => lease.id === id)),
    'A selected tenancy is not part of this property.', 404);
  const due = raw.due ?? 'all';
  requireInput(['all', 'due_soon', 'due_today', 'overdue', 'lease_expiry', 'maintenance'].includes(due), 'Choose a supported audience filter.');
  const block = typeof raw.block === 'string' ? raw.block.slice(0, 80) : '';
  const floor = typeof raw.floor === 'string' ? raw.floor.slice(0, 80) : '';
  const unit = typeof raw.unit === 'string' ? raw.unit.slice(0, 80) : '';
  return { mode, tenancyIds: mode === 'selected' ? tenancyIds : [], due, block, floor, unit };
}

function audienceMatches(filter, lease, unit, today, relevantBills, repairs) {
  if (filter.block && unit?.block !== filter.block) return false;
  if (filter.floor && unit?.floor !== filter.floor) return false;
  if (filter.unit && unit?.id !== filter.unit) return false;
  if (filter.due === 'all') return true;
  if (filter.due === 'maintenance') return repairs.some(row => row.tenancy === lease.id && row.status !== 'closed');
  if (filter.due === 'lease_expiry') {
    const end = lease.terms.find(term => covers(term, today))?.end;
    return !!end && end > today && end <= new Date(Date.parse(today + 'T00:00:00Z') + 60 * 86_400_000).toISOString().slice(0, 10);
  }
  return relevantBills.some(bill => filter.due === 'due_soon' ? bill.due >= today && bill.due <= addDays(today, 7)
    : filter.due === 'due_today' ? bill.due === today : bill.due < today);
}

function addDays(day, amount) {
  return new Date(Date.parse(day + 'T00:00:00Z') + amount * 86_400_000).toISOString().slice(0, 10);
}

function render(template, values) {
  return template.replace(/{{\s*([^{}]+?)\s*}}/g, (_, name) => {
    requireInput(allowedVariables.has(name), 'The message contains an unsupported personalisation field.');
    requireInput(typeof values[name] === 'string' && values[name].length > 0, 'Missing personalisation value: ' + name + '.');
    return values[name];
  });
}

async function resolveAudience(db, ctx, campaign) {
  const today = todayInKenya();
  const filter = validateAudience(JSON.parse(campaign.audience_json), ctx);
  const currentLeases = new Set(activeLeases(ctx, today).map(row => row.id));
  const leases = filter.mode === 'selected' ? ctx.data.tenancies.filter(lease => filter.tenancyIds.includes(lease.id)) :
    ctx.data.tenancies.filter(lease => currentLeases.has(lease.id));
  const books = (await propertyBooks(db, ctx.id)).filter(book => book.state.config.period <= today.slice(0, 7));
  const book = books.sort((a, b) => b.state.config.period.localeCompare(a.state.config.period))[0];
  const outstanding = book ? proofFor(book.state).outstandingBills ?? [] : [];
  const accountStates = new Map((await all(db, 'select subject,status from erp_login_account')).map(row => [row.subject, row.status]));
  const templates = unpackTemplates(campaign);
  const allTemplateText = Object.values(templates).flat().join(' ');
  const usesBalance = campaign.template === 'rent_reminder' || campaign.template === 'payment_deadline' || campaign.template === 'overdue_balance' ||
    /{{\s*(eligible_balance|outstanding_balance|bill_reference|due_date|paybill|collection_reference|building_code|house_number)\s*}}/.test(allTemplateText);
  const requiresDestination = /{{\s*(paybill|collection_reference)\s*}}/.test(allTemplateText);
  const requested = filter.mode === 'selected' ? new Set(filter.tenancyIds) : null;
  const candidates = leases.filter(lease => !requested || requested.has(lease.id)).map(lease => {
    const unit = leaseUnit(ctx, lease);
    const bills = outstanding.filter(row => row.tenancy === lease.id).map(row => {
      const disputed = disputeByBill(ctx.data.disputes ?? [], row.id);
      return { ...row, eligible: Math.max(0, row.rent + row.water - disputed), disputed };
    }).filter(row => row.rent + row.water > 0).sort((a, b) => a.due.localeCompare(b.due));
    return { lease, unit, bills };
  }).filter(({ lease, unit, bills }) => filter.mode === 'selected' && !currentLeases.has(lease.id) ||
    audienceMatches(filter, lease, unit, today, bills, ctx.data.repairs));
  requireInput(candidates.length <= maxRecipients, 'This audience is larger than the 40-recipient transaction limit. Narrow the audience first.', 413);
  const rows = [];
  for (const { lease, unit, bills } of candidates) {
    const destination = tenantDestination(ctx.data.collection, lease, unit, ctx.config.property, today);
    const accounts = ctx.data.grants.filter(row => row.active && row.role === 'tenant' && row.scope === lease.id &&
      (!accountStates.has(row.subject) || accountStates.get(row.subject) === 'active'));
    const relevant = campaign.template === 'payment_deadline' ? bills.filter(row => row.due >= today && row.due <= addDays(today, 7))
      : campaign.template === 'overdue_balance' ? bills.filter(row => row.due < today) : bills;
    const notReminded = relevant.filter(row => !ctx.data.reminders?.some(item => item.day === today && item.bill === row.id));
    const messageBills = usesBalance && notReminded.length ? notReminded : relevant;
    const balance = messageBills.reduce((sum, row) => sum + row.eligible, 0);
    let reason = !currentLeases.has(lease.id) ? 'Tenancy is no longer active'
      : !accounts.length ? 'No active tenant portal access'
      : usesBalance && ctx.data.enquiries.some(row => row.tenancy === lease.id && row.status === 'new') ? 'Payment evidence is awaiting review'
        : usesBalance && balance <= 0 ? 'No eligible undisputed verified balance'
          : requiresDestination && !destination ? 'No approved current payment destination' : null;
    if (!reason && usesBalance) {
      if (notReminded.length) {
        // Do not remove successfully settled or disputed amounts; the rendered balance is recomputed from current issued evidence.
      } else reason = 'All matching bills were already reminded today';
    }
    const locale = campaign.locale === 'tenant' ? (lease.locale === 'sw' ? 'sw' : 'en') : campaign.locale;
    const [titleTemplate, bodyTemplate] = templates[locale] ?? [];
    const firstBill = messageBills.find(row => row.eligible > 0) ?? bills.find(row => row.eligible > 0);
    const values = {
      tenant_name: lease.name,
      property: ctx.config.property,
      property_name: ctx.config.property,
      unit: unitLabel(unit),
      bill_reference: firstBill?.id,
      eligible_balance: balance > 0 ? new Intl.NumberFormat(locale === 'sw' ? 'sw-KE' : 'en-KE', { style: 'currency', currency: 'KES' }).format(balance / 100) : undefined,
      outstanding_balance: balance > 0 ? new Intl.NumberFormat(locale === 'sw' ? 'sw-KE' : 'en-KE', { style: 'currency', currency: 'KES' }).format(balance / 100) : undefined,
      building_code: destination?.buildingCode || undefined,
      house_number: destination?.houseNumber || unit?.houseNumber || undefined,
      paybill: destination?.paybill,
      collection_reference: destination?.fields,
      due_date: firstBill?.due,
    };
    let title = '', body = '';
    if (!reason) {
      try {
        title = render(validateTemplate(titleTemplate, 'a title'), values);
        body = render(validateTemplate(bodyTemplate, 'a message'), values);
      } catch (error) { reason = error.message.startsWith('Missing personalisation') ? error.message : 'Message template is invalid'; }
    }
    rows.push({ tenancyId: lease.id, name: lease.name, unit: unitLabel(unit), status: reason ? 'excluded' : 'eligible', reason,
      accountCount: accounts.length, accountSubjects: accounts.map(row => row.subject).sort(), title, body, locale,
      billVersion: book ? book.id + ':' + book.version : null });
  }
  rows.sort((a, b) => a.tenancyId.localeCompare(b.tenancyId));
  const hash = await digest(JSON.stringify({
    bookVersion: book ? book.id + ':' + book.version : null,
    rows: rows.map(({ tenancyId, status, reason, accountSubjects, title, body, locale }) =>
      ({ tenancyId, status, reason, accountSubjects, title, body, locale })),
  }));
  return { rows, hash, filter, bookVersion: book ? { id: book.id, revision: book.version, period: book.state.config.period } : null };
}

function campaignRow(db, ctx, id) {
  return one(db, 'select * from erp_message_campaign where property_id=? and id=?', ctx.id, id);
}

function recipientWrites(db, ctx, campaignId, rows) {
  return [
    operationWrite(db, ctx, 'delete from erp_message_campaign_recipient where campaign_id=? and ', [campaignId]),
    ...rows.map(row => operationWrite(db, ctx, `insert into erp_message_campaign_recipient(campaign_id,tenancy_id,status,reason,account_count,rendered_title,rendered_body)
      select ?,?,?,?,?,?,? where `, [campaignId, row.tenancyId, row.status, row.reason, row.accountCount, row.title, row.body])),
  ];
}

export async function applyCampaignAction(db, ctx, action, input, at, emit) {
  requireInput(campaignRoles.includes(ctx.member.role), 'Only the property operator or manager can manage broadcasts.', 403);
  const writes = [];
  if (action === 'campaign-draft') {
    const existing = await one(db, 'select count(*) as count from erp_message_campaign where property_id=?', ctx.id);
    requireInput((existing?.count ?? 0) < maxCampaigns, 'This property has reached the 100-campaign storage limit.', 409);
    const template = input.template;
    requireInput(template === 'custom' || Object.hasOwn(messageTemplates, template), 'Choose a supported message template.');
    const locale = input.locale ?? 'tenant';
    requireInput((template === 'custom' && ['en', 'sw'].includes(locale)) || (template !== 'custom' && ['en', 'sw', 'tenant'].includes(locale)),
      'Choose English, Kiswahili, or tenant language for a built-in template.');
    const audience = validateAudience(input.audience, ctx);
    const id = uuid();
    const titleTemplate = template === 'custom' ? validateTemplate(input.title, 'a message subject') : JSON.stringify(messageTemplates[template]);
    const bodyTemplate = template === 'custom' ? validateTemplate(input.body, 'a message') : '';
    const account = ctx.data.grants.filter(row => row.active && row.role === 'tenant').length;
    requireInput(account > 0, 'No tenant access is configured for this property.', 409);
    writes.push(operationWrite(db, ctx, `insert into erp_message_campaign(id,property_id,actor,template,locale,title_template,body_template,audience_json,status,created_at,updated_at)
      select ?,?,?,?,?,?,?,?,'draft',?,? where `, [id, ctx.id, ctx.member.subject, template, locale, titleTemplate, bodyTemplate, JSON.stringify(audience), at, at]));
    return { summary: 'Broadcast draft saved', target: id, writes };
  }

  const campaign = await campaignRow(db, ctx, input.id);
  requireInput(campaign, 'This broadcast is unavailable in this property.', 404);
  if (action === 'campaign-preview') {
    requireInput(['draft', 'preview'].includes(campaign.status), 'This broadcast can no longer be previewed.', 409);
    const resolved = await resolveAudience(db, ctx, campaign);
    const eligibleCount = resolved.rows.filter(row => row.status === 'eligible').length;
    const excludedCount = resolved.rows.length - eligibleCount;
    writes.push(...recipientWrites(db, ctx, campaign.id, resolved.rows));
    writes.push(operationWrite(db, ctx, `update erp_message_campaign set status='preview',snapshot_hash=?,intended_count=?,eligible_count=?,excluded_count=?,updated_at=? where property_id=? and id=? and `,
      [resolved.hash, resolved.rows.length, eligibleCount, excludedCount, at, ctx.id, campaign.id]));
    return { summary: `Preview ready: ${eligibleCount} eligible, ${excludedCount} excluded`, target: campaign.id, writes,
      ...(resolved.bookVersion && { bookVersion: resolved.bookVersion }) };
  }
  if (action === 'campaign-confirm') {
    requireInput(campaign.status === 'preview', 'Review a current audience preview before confirming.', 409);
    const resolved = await resolveAudience(db, ctx, campaign);
    if (resolved.hash !== campaign.snapshot_hash) {
      const eligibleCount = resolved.rows.filter(row => row.status === 'eligible').length;
      writes.push(...recipientWrites(db, ctx, campaign.id, resolved.rows));
      writes.push(operationWrite(db, ctx, `update erp_message_campaign set status='preview',snapshot_hash=?,intended_count=?,eligible_count=?,excluded_count=?,updated_at=? where property_id=? and id=? and `,
        [resolved.hash, resolved.rows.length, eligibleCount, resolved.rows.length - eligibleCount, at, ctx.id, campaign.id]));
      return { summary: 'Audience or verified balances changed. Review the refreshed preview before confirming.', target: campaign.id, writes,
        ...(resolved.bookVersion && { bookVersion: resolved.bookVersion }) };
    }
    const eligible = resolved.rows.filter(row => row.status === 'eligible');
    requireInput(eligible.length > 0, 'This broadcast has no eligible recipients.', 409);
    requireInput(ctx.data.deliveries.length + eligible.length <= 1000, 'The property notice history is at capacity.', 409);
    for (const row of eligible) {
      const id = uuid();
      ctx.data.deliveries.push({ id, tenancy: row.tenancyId, title: row.title, body: row.body, locale: row.locale, at,
        deliveredAt: at, sender: ctx.member.name, category: noticeCategory(null, campaign.template),
        status: 'delivered', attempts: [{ at, result: 'delivered' }], campaignId: campaign.id });
      emit(row.accountSubjects, row.title, 'portal', id, { campaignId: campaign.id, recipientId: row.tenancyId });
      writes.push(operationWrite(db, ctx, `update erp_message_campaign_recipient set status='delivered',notice_id=? where campaign_id=? and tenancy_id=? and status='eligible' and `,
        [id, campaign.id, row.tenancyId]));
      writes.push(operationWrite(db, ctx, `insert into erp_message_campaign_attempt(id,campaign_id,tenancy_id,channel,attempt_no,result,at)
        select ?,?,?, 'portal',1,'delivered',? where `, [uuid(), campaign.id, row.tenancyId, at]));
    }
    writes.push(operationWrite(db, ctx, `update erp_message_campaign set status='delivered',confirmed_at=?,updated_at=? where property_id=? and id=? and status='preview' and `,
      [at, at, ctx.id, campaign.id]));
    return { summary: `Broadcast delivered to ${eligible.length} tenancies in the portal`, target: campaign.id, writes,
      ...(resolved.bookVersion && { bookVersion: resolved.bookVersion }) };
  }
  if (action === 'campaign-cancel') {
    requireInput(['draft', 'preview'].includes(campaign.status), 'Only an unsent draft or preview can be cancelled.', 409);
    writes.push(operationWrite(db, ctx, `update erp_message_campaign set status='cancelled',updated_at=? where property_id=? and id=? and status in ('draft','preview') and `,
      [at, ctx.id, campaign.id]));
    writes.push(operationWrite(db, ctx, `update erp_message_campaign_recipient set status='cancelled' where campaign_id=? and status='eligible' and `, [campaign.id]));
    return { summary: 'Unsent broadcast cancelled', target: campaign.id, writes };
  }
  requireInput(false, 'This broadcast action is unavailable.', 404);
}

function statsFor(campaign, recipients, data, pushRows) {
  const delivered = recipients.filter(row => row.status === 'delivered');
  const opened = delivered.filter(row => row.notice_id && (data.noticeReads ?? [])
    .some(read => read.noticeId === row.notice_id && Boolean(read.openedAt))).length;
  const pushes = Object.fromEntries(pushRows.map(row => [row.status, row.count]));
  return { intended: campaign.intended_count, eligible: campaign.eligible_count, excluded: campaign.excluded_count,
    delivered: delivered.length, opened, notOpened: delivered.length - opened,
    pushQueued: (pushes.queued ?? 0) + (pushes.processing ?? 0), pushAccepted: pushes.accepted ?? 0,
    pushFailed: (pushes.failed ?? 0) + (pushes.expired ?? 0) };
}

function canReadCampaigns(ctx) {
  requireInput(campaignRoles.includes(ctx.member.role), 'This broadcast is unavailable for this property role.', 404);
}

export async function campaignsRead(db, ctx, campaignId, cursor = '') {
  canReadCampaigns(ctx);
  if (!campaignId) {
    const [beforeAt = '', beforeId = ''] = cursor.split('|');
    const rows = await all(db, `select * from erp_message_campaign where property_id=? and (?='' or created_at<? or (created_at=? and id<?))
      order by created_at desc,id desc limit 26`, ctx.id, beforeAt, beforeAt, beforeAt, beforeId);
    const more = rows.length > 25;
    const page = rows.slice(0, 25);
    const result = [];
    for (const row of page) {
      const recipients = await all(db, 'select tenancy_id,status,notice_id from erp_message_campaign_recipient where campaign_id=?', row.id);
      const pushes = await all(db, 'select status,count(*) as count from erp_push_delivery where campaign_id=? group by status', row.id);
      result.push({ id: row.id, template: row.template, title: row.template === 'custom' ? row.title_template : row.template.replaceAll('_', ' '),
        locale: row.locale, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
        ...statsFor(row, recipients, ctx.data, pushes) });
    }
    const last = page.at(-1);
    return { campaigns: result, nextCursor: more && last ? last.created_at + '|' + last.id : null, smsAvailable: false, schedulingAvailable: false };
  }
  const campaign = await one(db, 'select * from erp_message_campaign where property_id=? and id=?', ctx.id, campaignId);
  requireInput(campaign, 'This broadcast is unavailable in this property.', 404);
  const recipients = await all(db, `select * from erp_message_campaign_recipient where campaign_id=? and tenancy_id>? order by tenancy_id limit 51`, campaignId, cursor);
  const more = recipients.length > 50;
  const page = recipients.slice(0, 50);
  const pushRows = await all(db, 'select status,count(*) as count from erp_push_delivery where campaign_id=? group by status', campaignId);
  const allRecipients = await all(db, 'select tenancy_id,status,notice_id from erp_message_campaign_recipient where campaign_id=?', campaignId);
  const stats = statsFor(campaign, allRecipients, ctx.data, pushRows);
  const leases = new Map(ctx.data.tenancies.map(lease => [lease.id, lease]));
  const units = new Map(ctx.data.units.map(unit => [unit.id, unit]));
  const rows = page.map(row => {
    const lease = leases.get(row.tenancy_id), unit = lease && units.get(lease.unit);
    const opened = row.notice_id && (ctx.data.noticeReads ?? []).some(read => read.noticeId === row.notice_id && Boolean(read.openedAt));
    return { tenancy: row.tenancy_id, tenant: lease?.name ?? 'Tenancy no longer available', unit: unitLabel(unit),
      status: row.status, reason: row.reason, noticeId: row.notice_id, opened: Boolean(opened),
      title: row.rendered_title, body: row.rendered_body, accountCount: row.account_count };
  });
  return { campaign: { id: campaign.id, template: campaign.template, locale: campaign.locale, status: campaign.status,
      createdAt: campaign.created_at, updatedAt: campaign.updated_at, confirmedAt: campaign.confirmed_at,
      audience: JSON.parse(campaign.audience_json), ...stats }, recipients: rows, nextCursor: more ? page.at(-1)?.tenancy_id ?? null : null,
    smsAvailable: false, schedulingAvailable: false };
}
