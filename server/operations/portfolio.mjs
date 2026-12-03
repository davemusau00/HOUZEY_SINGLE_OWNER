import { readFileStats, scopedReportBooks } from './report-source.mjs';
import { accessibleProperties } from './access.mjs';
import { covers, staffRoles, todayInKenya, unitOccupancy } from '../../shared/operations.mjs';
import { periodDates } from '../books/inputs.mjs';
import { propertyBooks, proofFor, receiptSummary } from './book-data.mjs';
import { project } from '../books/accounting.mjs';

export async function portfolio(db, subject, params) {
  const [properties, books] = await Promise.all([accessibleProperties(db, subject), scopedReportBooks(db, subject)]);
  const today = todayInKenya();
  const deskProperties = properties.filter(row => row.member.role === 'desk');
  const deskBooks = (await Promise.all(deskProperties.map(row => propertyBooks(db, row.id)))).flat();
  const filedPeriods = [...new Set([...books, ...deskBooks].map(row => row.state.config.period))].sort().reverse();
  const periods = [...new Set([today.slice(0, 7), ...filedPeriods])].sort().reverse();
  const propertyId = params.get('property') || null;
  const legalOwner = params.get('owner') || null;
  const period = params.get('period') || filedPeriods[0] || periods[0];
  const { cutoff } = periodDates(period);
  const asOf = cutoff < today ? cutoff : today;
  const scope = row => (!propertyId || (row.propertyId ?? row.id) === propertyId) &&
    (!legalOwner || (row.state?.config ?? row.config).owner === legalOwner);
  const visible = books.filter(scope);
  const selected = visible.filter(row => row.state.config.period === period);
  const operational = properties.filter(row => staffRoles.includes(row.member.role));
  const totals = { billed: 0, received: 0, collected: 0, due: 0, protected: 0, available: 0, repairs: 0,
    rent: 0, water: 0, deposits: 0, credit: 0, agencyFee: 0, overdue: 0, notOverdue: 0, bankFees: 0, nonRental: 0, unallocated: 0, disputed: 0, adjustments: 0 };
  const receipts = [];
  const arrears = [];
  const occupancy = new Map();
  const statements = [];
  const months = new Map();
  const documents = [], accounts = [], channels = new Map(), unallocated = [], outstanding = [];
  const corrections = [], adjustments = [];
  const disputeByProperty = new Map(properties.map(ctx => [ctx.id, ctx.data.disputes ?? []]));
  for (const row of visible) {
    const { state, id, propertyId: scope, stage } = row;
    const config = state.config;
    const count = readFileStats(state.rentFile);
    const record = { property: config.property, owner: config.owner, propertyId: scope, bookId: id, period: config.period, stage };
    const proof = proofFor(state);
    if (proof) {
      const periodValue = months.get(config.period) ?? { period: config.period, billed: 0, received: 0, collected: 0, approved: 0 };
      periodValue.billed += proof.totals.billed;
      periodValue.approved += Number(!!state.close);
      periodValue.received += proof.totals.received + (proof.totals.unallocated ?? 0);
      periodValue.collected += proof.totals.rent;
      months.set(config.period, periodValue);
    }
    if (config.period !== period) continue;
    if (count.total) occupancy.set(scope, { ...record, ...count });
    if (!proof) continue;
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
  for (const ctx of operational.filter(row => row.member.role === 'desk' && scope(row))) {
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
  const choices = new Map(operational.map(ctx => [ctx.id, ctx.config.property]));
  for (const row of books) choices.set(row.propertyId, row.state.config.property);
  const owners = [...new Set([...operational.map(ctx => ctx.config.owner), ...books.map(row => row.state.config.owner)])].sort();
  return { period, periods, asOf, owners, selectedOwner: legalOwner, selectedProperty: propertyId,
    properties: [...choices].map(([id, name]) => ({ id, name })), totals, receipts, arrears, outstanding,
    accounts, unallocated, corrections, adjustments, channels: [...channels.values()].sort((a, b) => b.amount - a.amount),
    occupancy: [...occupancy.values()], statements, documents, books: selected.map(({ id, stage, state, propertyId }) =>
      ({ id, stage, propertyId, property: state.config.property, period, approved: !!state.close, proof: state.issued ? readFileStats(state.rentFile) : null })),
    trend: [...months.values()].sort((a, b) => a.period.localeCompare(b.period)).slice(-12),
    approved: selected.filter(row => row.state.close).length,
  };
}
