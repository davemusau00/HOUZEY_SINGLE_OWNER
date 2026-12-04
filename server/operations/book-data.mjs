import { bookPropertyId, all, one } from '../db/queries.mjs';
import { stageOf } from '../books/commands.mjs';
import { publishedProof } from '../books/accounting.mjs';
import { requireInput } from '../books/inputs.mjs';
import { todayInKenya } from '../../shared/operations.mjs';

function unpack(row) {
  const state = JSON.parse(row.state_json);
  return { id: row.id, version: row.version, stage: stageOf(state), state, propertyId: row.propertyId };
}

export async function propertyBooks(db, propertyId) {
  const rows = await all(db, "select b.id, b.version, b.state_json, " + bookPropertyId + " as propertyId from pilot_book b where " + bookPropertyId +
    "=? and json_type(b.state_json,'$.issued')='object' order by json_extract(b.state_json,'$.config.period') desc, b.id", propertyId);
  return rows.map(unpack);
}

export function proofFor(state) {
  return publishedProof(state);
}

export function receiptTenancy(receipt, state, proof) {
  const id = receipt.allocations?.[0]?.bill ?? receipt.bill;
  return receipt.tenancy ?? [...proof.bills, ...(state.opening?.arrears ?? [])].find(bill => bill.id === id)?.tenancy;
}

export function receiptSummary(book, receipt, laterCorrections = []) {
  const { config, close } = book.state;
  const tenant = receipt.tenancy ?? book.state.issued?.bills.find(row => row.id === receipt.bill)?.tenancy;
  const label = receipt.tenant ?? book.state.issued?.bills.find(bill => bill.tenancy === tenant)?.name ??
    book.state.opening?.holds.find(row => row.tenancy === tenant)?.name ?? book.state.opening?.arrears.find(row => row.tenancy === tenant)?.name;
  const reversedAmount = Math.min(receipt.amount, (receipt.reversedAmount ?? (receipt.reversed ? receipt.amount : 0)) +
    laterCorrections.reduce((sum, row) => sum + row.amount, 0));
  const corrections = [...(receipt.corrections ?? []), ...laterCorrections.map(row => ({ id: row.id ?? row.key, date: row.date, amount: row.amount }))];
  return { id: receipt.id, bookId: book.id, date: receipt.date, amount: receipt.amount, key: receipt.externalKey ?? receipt.key,
    unit: [receipt.block, receipt.unit].filter(Boolean).join(' / '), rail: receipt.rail, bill: receipt.bill,
    reversed: reversedAmount === receipt.amount, reversedAmount, corrections,
    deposit: receipt.deposit, rent: receipt.rent, water: receipt.water, credit: receipt.credit,
    tenant: label ?? null, issuer: receipt.issuer ?? config.operator, property: config.property, period: config.period,
    issuedAt: receipt.issuedAt ?? close?.approvedAt, balanceAfter: receipt.balanceAfter ?? null,
    allocations: (receipt.allocations ?? []).map(({ bill, rent, water }) => ({ bill, rent, water })),
    destination: receipt.destination ? { label: receipt.destination.label, paybill: receipt.destination.paybill } : null,
  };
}

export function laterReceiptCorrections(book, receipt, projections) {
  return projections.filter(({ state }) => state.config.period > book.state.config.period)
    .flatMap(({ proof }) => (proof.reversals ?? []).filter(row => row.rail === receipt.rail && row.original === receipt.key &&
      (!row.receiptNumber || row.receiptNumber === receipt.id)));
}

export async function lookupReceipt(db, property, enquiry, bookId, receiptId) {
  const row = await one(db, "select b.id, b.state_json from pilot_book b where b.id=? and " + bookPropertyId + "=? and json_type(b.state_json,'$.issued')='object'", bookId, property);
  requireInput(row, 'Choose an approved receipt from this property.');
  const book = unpack(row);
  const proof = proofFor(book.state);
  const receipt = proof.receipts.find(candidate => candidate.id === receiptId && !candidate.reversed);
  requireInput(receipt && receiptTenancy(receipt, book.state, proof) === enquiry.tenancy &&
    receipt.amount === enquiry.amount && receipt.date === enquiry.date && (receipt.externalKey ?? receipt.key).toUpperCase() === enquiry.reference.toUpperCase(),
  'The receipt must match the tenancy, transaction reference, value date and amount.');
  const later = await one(db, "select 1 as reversed from pilot_book b join json_each(b.state_json,'$.close.snapshot.proof.reversals') r where " +
    bookPropertyId + "=? and b.id<>? and json_extract(r.value,'$.original')=? and json_extract(r.value,'$.rail')=? limit 1",
    property, bookId, receipt.key, receipt.rail);
  requireInput(!later, 'This receipt was corrected in a later approved month. Open its current position before reviewing the claim.');
  return { ...receiptSummary(book, receipt), sourceAccount: receipt.sourceAccount ?? null };
}

export async function portalFinance(db, ctx, books) {
  const { role, scope } = ctx.member;
  if (!['tenant', 'owner', 'delegate'].includes(role)) return null;
  books ??= await propertyBooks(db, ctx.id);
  if (role !== 'tenant') return {
    statements: books.filter(({ state }) => state.close).map(({ state, id }) => {
      const { close, config, payout } = state;
      const { totals } = close.snapshot.proof;
      return { bookId: id, period: config.period, statementId: close.statementId, approvedAt: close.approvedAt, digest: close.digest,
        billed: totals.billed, collected: totals.rent, due: totals.due, protected: totals.protected, repairs: totals.repairs,
        fee: totals.fee, payable: totals.available, payout: payout ? { date: payout.date, amount: payout.amount } : null };
    }),
  };
  const billIndex = new Map();
  const receipts = [], adjustments = [], opening = [];
  const statements = [];
  const openingIds = new Set();
  const projections = books.map(book => ({ ...book, proof: proofFor(book.state) }));
  let position = null;
  for (const book of projections) {
    const { state, id } = book;
    const { proof } = book;
    const matching = proof.bills.filter(bill => bill.tenancy === scope);
    for (const bill of matching) {
      if (billIndex.has(bill.id)) continue;
      const rent = bill.issuedRent ?? bill.rent, water = bill.issuedWater ?? bill.water;
      billIndex.set(bill.id, { id: bill.id, bookId: id, period: bill.period ?? state.config.period, due: bill.due, issued: bill.issueDate,
        rent, water, amount: rent + water, verifiedApplied: bill.rentPaid + bill.waterPaid,
        balance: bill.balance, billingDetail: bill.billingDetail, reference: bill.reference,
        paybill: bill.collectionPaybill ?? '', channelLabel: bill.collectionChannelLabel ?? '',
        buildingCode: bill.buildingCode ?? '', houseNumber: bill.houseNumber ?? '', block: bill.block ?? '' });
    }
    receipts.push(...proof.receipts.filter(receipt => receiptTenancy(receipt, state, proof) === scope)
      .map(receipt => receiptSummary(book, receipt, laterReceiptCorrections(book, receipt, projections))));
    adjustments.push(...(proof.reversals ?? []).filter(row => row.tenancy === scope).map(row => ({
      id: row.id ?? row.key, kind: 'Payment reversal', date: row.date, amount: row.amount, original: row.receiptNumber ?? row.original,
    })));
    adjustments.push(...(proof.adjustments ?? []).filter(row => row.tenancy === scope).map(row => ({
      id: row.id, kind: row.amount < 0 ? 'Bill credit adjustment' : 'Bill debit adjustment', date: row.date, amount: row.amount, original: row.bill,
    })));
    if (state.opening?.source.kind === 'migration') {
      for (const row of state.opening.arrears.filter(item => item.tenancy === scope)) {
        if (openingIds.has(row.id)) continue;
        openingIds.add(row.id);
        opening.push({ id: row.id, kind: 'Opening arrears', date: state.config.start, amount: row.rent + row.water });
      }
    }
    if (state.close) {
      const periodBills = (state.issued?.bills ?? []).filter(bill => bill.tenancy === scope);
      const periodReceipts = proof.receipts.filter(receipt => receiptTenancy(receipt, state, proof) === scope && receipt.date?.slice(0, 7) === state.config.period);
      const outstanding = (proof.outstandingBills ?? []).filter(bill => bill.tenancy === scope)
        .reduce((sum, bill) => sum + bill.rent + bill.water, 0);
      const held = (proof.tenantHolds ?? []).find(hold => hold.tenancy === scope);
      const openingBalance = (state.opening?.arrears ?? []).filter(row => row.tenancy === scope)
        .reduce((sum, row) => sum + row.rent + row.water, 0);
      statements.push({ period: state.config.period, bookId: id, statementId: state.close.statementId,
        approvedAt: state.close.approvedAt, source: 'closed', openingBalance,
        billed: periodBills.reduce((sum, bill) => sum + bill.rent + bill.water, 0),
        verifiedApplied: periodBills.reduce((sum, bill) => {
          const published = proof.bills.find(row => row.id === bill.id);
          return sum + (published?.rentPaid ?? 0) + (published?.waterPaid ?? 0);
        }, 0),
        received: periodReceipts.reduce((sum, receipt) => sum + receipt.amount, 0),
        due: outstanding, deposit: held?.deposit ?? 0, credit: held?.credit ?? 0 });
    }
    if (!position) {
      const due = (proof.outstandingBills ?? matching.map(bill => ({ ...bill, rent: bill.rent - bill.rentPaid, water: bill.water - bill.waterPaid })))
        .filter(bill => bill.tenancy === scope).reduce((sum, bill) => sum + bill.rent + bill.water, 0);
      const held = (proof.tenantHolds ?? matching.map(bill => ({ ...bill, deposit: bill.depositHeld, credit: bill.creditHeld })))
        .find(hold => hold.tenancy === scope);
      const activity = [state.issued.approvedAt, ...(state.daily ?? []).flatMap(row => row.parts.filter(part => part.tenancy === scope).map(part => part.at)),
        ...(state.dailyReversals ?? []).map(row => row.approvedAt), ...(state.adjustments ?? []).filter(row => row.tenancy === scope).map(row => row.review.at)];
      position = { period: state.config.period, due, deposit: held?.deposit ?? 0, credit: held?.credit ?? 0,
        source: state.close ? 'closed' : 'open', asOf: state.close?.approvedAt ?? activity.sort().at(-1) };
    }
  }
  return { position: position && { ...position, asOf: todayInKenya() }, bills: [...billIndex.values()], receipts, opening, adjustments,
    statements: statements.sort((a, b) => b.period.localeCompare(a.period)) };
}
