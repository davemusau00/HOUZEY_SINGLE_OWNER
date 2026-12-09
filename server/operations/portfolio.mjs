import { readFileStats, scopedReportBooks } from './report-source.mjs';
import { accessibleProperties, propertyContext, propertyMemberships } from './access.mjs';
import { covers, moneyRoles, staffRoles, todayInKenya, unitName, unitOccupancy } from '../../shared/operations.mjs';
import { periodDates } from '../books/inputs.mjs';
import { propertyBooks, proofFor, receiptSummary } from './book-data.mjs';
import { project } from '../books/accounting.mjs';
import { checklistView } from './checklists.mjs';
import { meterView } from './meters.mjs';
import { dueState } from '../../shared/due-intelligence.mjs';
import { simpleRentProjection } from '../../shared/simple-rent.mjs';
import { applicableTerms, billingReadings, calcBill } from './billing-policy.mjs';
import { expectedRentOutlook } from '../../shared/simple-outlook.mjs';

function previousMonths(period, count) {
  const [year, month] = period.split('-').map(Number);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - count + index, 1));
    return date.toISOString().slice(0, 7);
  });
}

async function reportingContexts(db, subject, contexts) {
  const priority = ['operator', 'manager', 'finance', 'desk'];
  const result = [];
  for (const context of contexts) {
    const membership = propertyMemberships(context)
      .filter(item => staffRoles.includes(item.role))
      .sort((a, b) => priority.indexOf(a.role) - priority.indexOf(b.role))[0];
    if (membership) result.push(await propertyContext(db, context.id, subject, false, membership.id));
  }
  return result;
}

export async function portfolio(db, subject, params) {
  const [properties, books] = await Promise.all([accessibleProperties(db, subject), scopedReportBooks(db, subject)]);
  const today = todayInKenya();
  const operational = await reportingContexts(db, subject, properties);
  const deskProperties = await Promise.all(properties.flatMap(row => {
    const membership = propertyMemberships(row).find(item => item.role === 'desk');
    return membership ? [propertyContext(db, row.id, subject, false, membership.id)] : [];
  }));
  const deskBooks = (await Promise.all(deskProperties.map(row => propertyBooks(db, row.id)))).flat();
  const filedPeriods = [...new Set([...books, ...deskBooks].map(row => row.state.config.period))].sort().reverse();
  const periods = [...new Set([today.slice(0, 7), ...filedPeriods])].sort().reverse();
  const propertyId = params.get('property') || null;
  const legalOwner = params.get('owner') || null;
  const period = params.get('period') || filedPeriods[0] || periods[0];
  const { start, cutoff, next } = periodDates(period);
  const asOf = cutoff < today ? cutoff : today;
  const scope = row => (!propertyId || (row.propertyId ?? row.id) === propertyId) &&
    (!legalOwner || (row.state?.config ?? row.config).owner === legalOwner);
  const visible = books.filter(scope);
  const selected = visible.filter(row => row.state.config.period === period);
  const totals = { billed: 0, received: 0, collected: 0, due: 0, protected: 0, available: 0, repairs: 0,
    rent: 0, water: 0, deposits: 0, credit: 0, agencyFee: 0, overdue: 0, notOverdue: 0, bankFees: 0, nonRental: 0, unallocated: 0, disputed: 0, adjustments: 0 };
  const simpleProofs = new Map();
  const receipts = [];
  const arrears = [];
  const occupancy = new Map();
  const statements = [];
  const months = new Map();
  const bookMonths = new Map();
  const propertyBreakdown = new Map();
  const documents = [], accounts = [], channels = new Map(), unallocated = [], outstanding = [];
  const corrections = [], adjustments = [];
  const disputeByProperty = new Map(properties.map(ctx => [ctx.id, ctx.data.disputes ?? []]));
  for (const row of visible) {
    const { state, id, propertyId: scope, stage } = row;
    const config = state.config;
    const count = readFileStats(state.rentFile);
    const record = { property: config.property, owner: config.owner, propertyId: scope, bookId: id, period: config.period, stage };
    bookMonths.set(config.period, (bookMonths.get(config.period) ?? 0) + 1);
    const proof = proofFor(state);
    simpleProofs.set(state, proof);
    if (proof) {
      const periodValue = months.get(config.period) ?? { period: config.period, billed: 0, received: 0, collected: 0, approved: 0 };
      periodValue.bookCount = bookMonths.get(config.period) ?? 0;
      periodValue.proofBooks = (periodValue.proofBooks ?? 0) + 1;
      periodValue.billed += proof.totals.billed;
      periodValue.approved += Number(!!state.close);
      periodValue.received += proof.totals.received + (proof.totals.unallocated ?? 0);
      periodValue.collected += proof.totals.rent;
      months.set(config.period, periodValue);
    }
    if (config.period !== period) continue;
    if (count.total) occupancy.set(scope, { ...record, ...count });
    if (!proof) continue;
    const breakdown = propertyBreakdown.get(scope) ?? { property: config.property, propertyId: scope,
      rentIssued: 0, rentApplied: 0, rentDue: 0, utilityIssued: 0, utilityApplied: 0, utilityDue: 0, maintenancePaid: 0 };
    const issuedBills = state.issued?.bills ?? [];
    const currentBillIds = new Set(issuedBills.map(bill => bill.id));
    const currentProofBills = proof.bills.filter(bill => currentBillIds.has(bill.id));
    const outstandingBills = proof.outstandingBills ?? [];
    breakdown.rentIssued += issuedBills.reduce((sum, bill) => sum + bill.rent, 0);
    breakdown.utilityIssued += issuedBills.reduce((sum, bill) => sum + bill.water, 0);
    breakdown.rentApplied += currentProofBills.reduce((sum, bill) => sum + bill.rentPaid, 0);
    breakdown.utilityApplied += currentProofBills.reduce((sum, bill) => sum + bill.waterPaid, 0);
    breakdown.rentDue += outstandingBills.reduce((sum, bill) => sum + bill.rent, 0);
    breakdown.utilityDue += outstandingBills.reduce((sum, bill) => sum + bill.water, 0);
    breakdown.maintenancePaid += Math.abs(proof.totals.repairs ?? 0);
    propertyBreakdown.set(scope, breakdown);
    totals.billed += proof.totals.billed;
    for (const bill of proof.bills) documents.push({ ...record, id: bill.id, kind: 'Bill', date: bill.issueDate,
      amount: (bill.issuedRent ?? bill.rent) + (bill.issuedWater ?? bill.water) });
    const { totals: value } = proof;
    totals.received += value.received + (value.unallocated ?? 0);
    totals.collected += value.rent;
    totals.due += value.due;
    totals.protected += value.protected;
    totals.available += value.available;
    totals.repairs += value.repairs;
    totals.rent += value.rent;
    totals.water += value.water;
    totals.deposits += value.deposit;
    totals.credit += value.credit;
    totals.agencyFee += value.fee;
    totals.bankFees += value.bankFees ?? 0;
    totals.nonRental += value.nonRental ?? 0;
    totals.unallocated += value.unallocated ?? 0;
    totals.adjustments += proof.netAdjustments ?? 0;
    corrections.push(...(proof.reversals ?? []).map(({ id, key, original, receiptNumber, amount, date }) => ({ ...record, id, key, original, receiptNumber, amount, date })));
    adjustments.push(...(proof.adjustments ?? []).map(({ tenancy, ...adjustment }) => ({ ...record, ...adjustment })));
    const reconciliation = state.close?.snapshot.proof ?? state.candidate?.snapshot.proof ?? project(state);
    if (proof.receivingAccounts) {
      const verified = new Map(proof.receivingAccounts.map(account => [account.id, account.ledger]));
      accounts.push(...reconciliation.receivingAccounts.map(account => ({ ...record, ...account, verified: verified.get(account.id) })));
    } else {
      const verified = new Map(proof.cash.map(account => [account.rail, account.ledger]));
      accounts.push(...reconciliation.cash.map(account => ({ ...record, id: account.rail, label: account.rail === 'bank' ? config.bankAlias : config.paybillAlias,
        holder: config.owner, rail: account.rail, ledger: account.ledger, closing: account.external, verified: verified.get(account.rail),
        difference: account.difference, opening: state.opening?.cash[account.rail] ?? 0 })));
    }
    unallocated.push(...(proof.unallocated ?? []).map(item => ({ ...record, ...item })));
    for (const receipt of proof.receipts) {
      const summary = { ...record, ...receiptSummary(row, receipt), kind: 'Receipt' };
      documents.push(summary);
      receipts.push({ ...summary, net: receipt.amount - (receipt.reversedAmount ?? (receipt.reversed ? receipt.amount : 0)) });
      const destination = receipt.destination;
      const channel = destination?.channelId ?? receipt.rail;
      const group = channels.get(channel) ?? { id: channel, label: destination ? destination.label + ' · ' + destination.paybill :
        receipt.rail === 'bank' ? 'Bank (channel unspecified)' : 'PayBill (channel unspecified)', amount: 0, count: 0 };
      group.amount += receipt.amount - (receipt.reversedAmount ?? (receipt.reversed ? receipt.amount : 0));
      group.count += Number(!receipt.reversed);
      channels.set(channel, group);
    }
    const open = proof.outstandingBills ?? proof.bills.map(bill => ({ ...bill, rent: bill.rent - bill.rentPaid, water: bill.water - bill.waterPaid }));
    for (const bill of open.filter(bill => bill.rent || bill.water)) {
      const days = Math.round((Date.parse(asOf) - Date.parse(bill.due)) / 86_400_000);
      const amount = bill.rent + bill.water;
      const disputed = Math.min(amount, (disputeByProperty.get(scope) ?? []).filter(dispute => dispute.status === 'open' && dispute.bill === bill.id)
        .reduce((sum, dispute) => sum + dispute.amount, 0));
      const entry = { ...record, id: bill.id, unit: [bill.block, bill.code].filter(Boolean).join(' / '), due: bill.due, days, amount, disputed };
      outstanding.push(entry);
      totals.disputed += disputed;
      if (days > 0) {
        totals.overdue += entry.amount;
        arrears.push(entry);
      } else totals.notOverdue += entry.amount;
    }
    if (!state.close) continue;
    const statement = { ...record, id: state.close.statementId, kind: 'Statement', date: state.close.approvedAt.slice(0, 10),
      amount: value.available, repairs: value.repairs, fee: value.fee, protected: value.protected };
    statements.push(statement);
    documents.push(statement);
  }
  for (const ctx of operational.filter(scope)) {
    if (occupancy.has(ctx.id) || !ctx.data.units.length) continue;
    const date = cutoff < today ? cutoff : today;
    const leased = new Set(ctx.data.tenancies.filter(lease => lease.terms.some(term => covers(term, date))).map(lease => lease.unit));
    const unconfirmed = ctx.data.units.filter(unit => unitOccupancy(unit, leased.has(unit.id), date) === 'unknown').length;
    occupancy.set(ctx.id, { property: ctx.config.property, propertyId: ctx.id, total: ctx.data.units.length, occupied: leased.size, unconfirmed, period });
  }
  const unitHeatmap = [];
  const expiryLimit = new Date(Date.parse(today + 'T00:00:00Z') + 60 * 86_400_000).toISOString().slice(0, 10);
  for (const ctx of operational.filter(scope)) {
    const activeLeases = new Set(ctx.data.tenancies.filter(lease => lease.terms.some(term => covers(term, today))).map(lease => lease.unit));
    const trackLeaseExpiry = ['operator', 'manager'].includes(ctx.member.role);
    const leaseExpiryByUnit = new Map();
    if (trackLeaseExpiry) for (const lease of ctx.data.tenancies) {
      const term = lease.terms.find(item => covers(item, today));
      if (!term?.end || term.end < today || term.end > expiryLimit) continue;
      const days = Math.round((Date.parse(term.end + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
      leaseExpiryByUnit.set(lease.unit, days);
    }
    const repairs = Map.groupBy(ctx.data.repairs.filter(row => row.status !== 'closed'), row => row.unit);
    const [checklists, readings] = await Promise.all([checklistView(db, ctx), meterView(db, ctx)]);
    const templates = new Map((checklists?.templates ?? []).map(row => [row.id, row]));
    const checklistCounts = new Map();
    for (const run of checklists?.runs ?? []) {
      if (run.due > today || run.status === 'approved') continue;
      const unit = templates.get(run.template)?.unit;
      if (unit) checklistCounts.set(unit, (checklistCounts.get(unit) ?? 0) + 1);
    }
    const readingCounts = new Map();
    for (const reading of readings ?? []) {
      if (!['review', 'returned'].includes(reading.status)) continue;
      readingCounts.set(reading.unit_id, (readingCounts.get(reading.unit_id) ?? 0) + 1);
    }
    const paymentByUnit = new Map();
    if (moneyRoles.includes(ctx.member.role)) {
      const tenancies = new Map(ctx.data.tenancies.map(lease => [lease.id, lease.unit]));
      for (const book of selected.filter(row => row.propertyId === ctx.id)) {
        const proof = proofFor(book.state);
        for (const bill of proof?.bills ?? []) {
          if ((bill.period ?? book.state.config.period) !== period) continue;
          const unitId = tenancies.get(bill.tenancy);
          if (!unitId) continue;
          const total = paymentByUnit.get(unitId) ?? { issued: 0, amount: 0, applied: 0, review: false, dueBills: [] };
          const issued = (bill.issuedRent ?? bill.rent) + (bill.issuedWater ?? bill.water);
          total.issued += issued;
          total.amount += bill.rent + bill.water;
          total.applied += bill.rentPaid + bill.waterPaid;
          total.dueBills.push({ due: bill.due, issued: bill.issueDate, balance: bill.balance });
          total.review ||= (ctx.data.disputes ?? []).some(row => row.status === 'open' && row.bill === bill.id) ||
            ctx.data.enquiries.some(row => row.status === 'new' && row.tenancy === bill.tenancy);
          paymentByUnit.set(unitId, total);
        }
      }
    }
    for (const unit of ctx.data.units) {
      const openRepairs = repairs.get(unit.id) ?? [];
      const checks = checklistCounts.get(unit.id) ?? 0;
      const pendingReadings = readingCounts.get(unit.id) ?? 0;
      const occupancyState = unitOccupancy(unit, activeLeases.has(unit.id), today);
      const payment = paymentByUnit.get(unit.id);
      const paymentStatus = !moneyRoles.includes(ctx.member.role) ? undefined : !payment ? 'not_issued' : payment.review ? 'review' :
        payment.applied >= payment.issued && payment.issued > 0 ? 'paid' : payment.applied > 0 ? 'partial' :
          payment.amount < payment.issued ? 'adjusted' : 'due';
      const oldestDue = payment?.dueBills.filter(bill => Number.isSafeInteger(bill.balance) && bill.balance > 0)
        .sort((a, b) => (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31'))[0];
      const dueStatus = !payment ? 'not_issued' : oldestDue
        ? dueState({ ...oldestDue, asOf, balance: oldestDue.balance }).id : 'none';
      unitHeatmap.push({ propertyId: ctx.id, property: ctx.config.property, id: unit.id,
        code: unit.code, block: unit.block, floor: unit.floor, type: unit.type,
        condition: unit.census?.condition ?? 'unknown',
        occupancy: occupancyState, repairs: openRepairs.length,
        urgentRepairs: openRepairs.filter(row => row.priority === 'urgent').length,
        checklists: checks, readings: pendingReadings,
        ...(trackLeaseExpiry && { leaseExpiryDays: leaseExpiryByUnit.get(unit.id) ?? null }),
        ...(paymentStatus && { paymentStatus }),
        ...(moneyRoles.includes(ctx.member.role) && { dueStatus }),
        status: openRepairs.some(row => row.priority === 'urgent') || checks || pendingReadings ? 'attention' :
          openRepairs.length ? 'active' : occupancyState,
      });
    }
  }
  for (const ctx of deskProperties.filter(scope)) {
    const filed = deskBooks.filter(row => row.propertyId === ctx.id && row.state.config.period === period && !selected.some(book => book.id === row.id));
    for (const { state, id } of filed) {
      const record = { property: ctx.config.property, propertyId: ctx.id, bookId: id, period };
      for (const bill of state.issued.bills) {
        documents.push({ ...record, id: bill.id, kind: 'Bill', date: bill.issueDate, amount: bill.rent + bill.water,
          print: { title: 'Rent bill', rows: [['Unit', [bill.block, bill.code].filter(Boolean).join(' / ')], ['Tenant', bill.name],
            ['Collection reference', bill.reference], ['Due date', bill.due], ['Rent', bill.rent], ['Utilities', bill.water],
            ...(bill.billingDetail ? [['Calculation', bill.billingDetail]] : []), ['Amount', bill.rent + bill.water]] } });
      }
      for (const receipt of proofFor(state)?.receipts ?? []) {
        documents.push({ ...record, ...receiptSummary({ id, state }, receipt), kind: 'Receipt',
          print: { title: 'Payment receipt', rows: [['Unit', [receipt.block, receipt.unit].filter(Boolean).join(' / ')], ['Transaction', receipt.key],
            ['Amount', receipt.amount], ...(receipt.reversed ? [['Status', 'Reversed']] : [])] } });
      }
    }
  }
  const rentIssued = selected.reduce((sum, book) => sum + (book.state.issued?.bills ?? []).reduce((amount, bill) => amount + bill.rent, 0), 0);
  const rentApplied = selected.reduce((sum, book) => {
    const proof = proofFor(book.state);
    const currentBills = new Set((book.state.issued?.bills ?? []).map(bill => bill.id));
    return sum + (proof?.bills ?? []).filter(bill => currentBills.has(bill.id)).reduce((amount, bill) => amount + bill.rentPaid, 0);
  }, 0);
  const proofBooks = selected.filter(book => proofFor(book.state)).length;
  const rentCollection = { issued: rentIssued, applied: rentApplied, proofBooks, bookCount: selected.length,
    available: selected.length > 0 && proofBooks === selected.length && rentIssued > 0 };
  const leaseExpiries = operational.filter(ctx => ['operator', 'manager'].includes(ctx.member.role) && scope(ctx)).flatMap(ctx => {
    const units = new Map(ctx.data.units.map(unit => [unit.id, unit]));
    return ctx.data.tenancies.flatMap(lease => {
      const term = lease.terms.find(item => covers(item, today));
      if (!term?.end || term.end < today || term.end > expiryLimit) return [];
      const days = Math.round((Date.parse(term.end + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
      const unit = units.get(lease.unit);
      return [{ propertyId: ctx.id, tenancyId: lease.id, property: ctx.config.property,
        unit: unit ? unitName(unit) : 'Unit', end: term.end, days }];
    });
  }).sort((a, b) => a.end.localeCompare(b.end));
  const choices = new Map(operational.map(ctx => [ctx.id, ctx.config.property]));
  for (const row of books) choices.set(row.propertyId, row.state.config.property);
  const owners = [...new Set([...operational.map(ctx => ctx.config.owner), ...books.map(row => row.state.config.owner)])].sort();
  // Existing scoped book access is the authority. Do not publish new bill detail for properties outside the money-role projection.
  const simplePropertyIds = [...new Set(operational.filter(ctx => scope(ctx) && moneyRoles.includes(ctx.member.role)).map(ctx => ctx.id))];
  const simpleRent = simpleRentProjection({ period, selected, propertyIds: simplePropertyIds, proofFor: state => simpleProofs.get(state),
    reviewFor: (id, bill) => {
      const context = operational.find(ctx => ctx.id === id);
      return (context?.data.disputes ?? []).some(row => row.status === 'open' && row.bill === bill.id) ||
        (context?.data.enquiries ?? []).some(row => row.status === 'new' && row.tenancy === bill.tenancy);
    } });
  // A property with only non-financial access is not part of the financial summary. Mark mixed access explicitly.
  simpleRent.excludedPropertyCount = new Set([...operational.filter(scope).map(ctx => ctx.id), ...visible.map(row => row.propertyId)]
    .filter(id => !simplePropertyIds.includes(id))).size;
  // Lease-based planning is deliberately separate from issued charges and verified payments.
  // Use the existing approved billing calculation (including proration and approved meter readings).
  const simpleOutlook = await expectedRentOutlook(operational.filter(ctx => scope(ctx) && moneyRoles.includes(ctx.member.role)), {
    start, next, applicableTerms, calculate: calcBill,
    readingsFor: (ctx, policy) => billingReadings(db, ctx.id, start, policy),
  });
  simpleOutlook.excludedPropertyCount = simpleRent.excludedPropertyCount;
  return { period, periods, asOf, owners, selectedOwner: legalOwner, selectedProperty: propertyId, simpleRent, simpleOutlook,
    properties: [...choices].map(([id, name]) => ({ id, name })), totals, receipts, arrears, outstanding,
    accounts, unallocated, corrections, adjustments, channels: [...channels.values()].sort((a, b) => b.amount - a.amount),
    occupancy: [...occupancy.values()], rentCollection, leaseExpiries, propertyBreakdown: [...propertyBreakdown.values()],
    unitHeatmap, statements, documents, books: selected.map(({ id, stage, state, propertyId }) =>
      ({ id, stage, propertyId, property: state.config.property, period, approved: !!state.close, proof: state.issued ? readFileStats(state.rentFile) : null })),
    trend: previousMonths(period, 12).map(month => {
      const row = months.get(month);
      const bookCount = bookMonths.get(month) ?? 0;
      const proofBooks = row?.proofBooks ?? 0;
      return row ? { ...row, bookCount, proofBooks, available: proofBooks > 0, partial: proofBooks < bookCount } :
        { period: month, bookCount, proofBooks, available: false, partial: false };
    }),
    approved: selected.filter(row => row.state.close).length,
  };
}
