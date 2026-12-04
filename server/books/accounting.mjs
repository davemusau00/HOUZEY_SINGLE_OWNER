import { reservedPayouts } from '../../shared/finance.mjs';
import { outstandingBalance, tenantDetails } from './rollover.mjs';
import { ledgerRows } from './daily.mjs';
import { receivingProof } from './receiving.mjs';
import { reversalRemainder, takeReversal } from './reversals.mjs';
import { canonicalCollectionReference, effectiveOn } from '../../shared/collection-reference.mjs';

const CASH = { bank: 'bank_cash', paybill: 'paybill_clearing' };
const sum = (items, fn) => items.reduce((total, item) => total + fn(item), 0);
const referenceKey = value => {
  try { return canonicalCollectionReference(value); } catch { return null; }
};

export function posting(date, label, references, debit, credit, amount) {
  return { date, label, references, debit, credit, amount };
}

export function issueBills(config, rentFile, actor, time) {
  const suffix = config.period.slice(2).replace('-', '');
  const prefix = 'BILL-' + config.propertyCode + '-' + suffix + '-';
  const journal = [];
  const bills = rentFile.rows.filter(row => row.status === 'occupied').map((row, index) => {
    const id = prefix + String(index + 1).padStart(3, '0');
    const { code, block, reference, tenancy, rent, water, deposit, due, name, line } = row;
    const sources = [{ id: rentFile.id, line, key: tenancy }];
    journal.push(posting(config.start, 'Rent billed', sources, 'rent_receivable', 'uncollected_rent', rent));
    if (water) journal.push(posting(config.start, 'Utility billed', sources, 'water_receivable', 'uncollected_water', water));
    return { id, code, block, reference, tenancy, rent, water, deposit, due, name, line, issueDate: config.start,
      ...(row.channelId && { collectionChannelId: row.channelId }),
      ...(row.accountId && { collectionAccountId: row.accountId }),
      ...(row.channelLabel && { collectionChannelLabel: row.channelLabel }),
      ...(row.paybill && { collectionPaybill: row.paybill }),
      ...(row.houseNumber && { houseNumber: row.houseNumber }),
      ...(row.buildingCode && { buildingCode: row.buildingCode }),
      ...(row.referenceHistory?.length && { collectionReferenceMappings: row.referenceHistory }),
      ...(row.billingDetail && { billingDetail: row.billingDetail }) };
  });
  return { maker: rentFile.maker, approver: actor, approvedAt: time, bills, journal };
}

function movementDateOrder(a, b) {
  if (a.dailyPart && b.dailyPart) return a.dailyPart.revision - b.dailyPart.revision || a.dailyPart.sequence - b.dailyPart.sequence;
  if (a.dailyPart || b.dailyPart) return a.dailyPart ? -1 : 1;
  return a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || Number(a.type === 'reversal_debit') - Number(b.type === 'reversal_debit') || a.key.localeCompare(b.key) || a.rail.localeCompare(b.rail);
}

export function evidenceFor(file, row) {
  return { id: file.id, key: row.key, line: row.line, reference: row.reference };
}

const unpaid = bill => bill.rent || bill.water;

function paymentAccounts(opening, bills) {
  const accounts = new Map();
  function find(row) {
    if (!accounts.has(row.tenancy)) {
      accounts.set(row.tenancy, { tenant: tenantDetails(row), bills: [], references: new Set(), referenceMappings: [], deposit: 0, credit: 0 });
    }
    const account = accounts.get(row.tenancy);
    if (row.reference) account.references.add(row.reference);
    if (Array.isArray(row.collectionReferenceMappings)) account.referenceMappings.push(...row.collectionReferenceMappings);
    if (row.reference && (row.collectionAccountId || row.collectionChannelId)) account.referenceMappings.push({
      reference: row.reference, channelId: row.collectionChannelId ?? null, accountId: row.collectionAccountId ?? null,
      effectiveFrom: row.issueDate ?? '0000-01-01', effectiveTo: null,
    });
    return account;
  }
  for (const hold of opening?.holds ?? []) {
    Object.assign(find(hold), { deposit: hold.deposit, credit: hold.credit });
  }
  for (const receipt of opening?.reversible ?? []) find(receipt.tenant);
  for (const arrear of opening?.arrears ?? []) {
    find(arrear).bills.push({ ...arrear, rentPaid: 0, waterPaid: 0 });
  }
  for (const bill of bills) {
    const account = find(bill);
    account.tenant = tenantDetails(bill);
    account.current = bill;
    account.bills.push(bill);
  }
  return accounts;
}

export function paymentTargets(book) {
  return [...paymentAccounts(book.opening, book.issued.bills).values()].map(({ tenant, references, referenceMappings }) => ({
    ...tenant, references: [...references], referenceMappings,
  }));
}

function applyPayment(account, amount) {
  const allocations = [];
  let rent = 0, water = 0;
  for (const bill of account.bills) {
    if (!amount) break;
    const rentPart = Math.min(bill.rent - bill.rentPaid, amount);
    const waterPart = Math.min(bill.water - bill.waterPaid, amount - rentPart);
    if (rentPart || waterPart) {
      allocations.push({ bill: bill.id, rent: rentPart, water: waterPart });
      bill.rentPaid += rentPart;
      bill.waterPaid += waterPart;
      rent += rentPart;
      water += waterPart;
      amount -= rentPart + waterPart;
    }
  }
  return { rent, water, credit: amount, allocations };
}

function postOpening(journal, opening, date, fund) {
  const { source, cash, arrears, holds } = opening;
  const refs = [{ bookId: source.bookId, key: source.statementId, digest: source.digest }];
  const transfer = 'opening_balance_transfer';
  const balances = [
    ['Opening bank cash', CASH.bank, transfer, cash.bank],
    ['Opening PayBill cash', CASH.paybill, transfer, cash.paybill],
    ['Opening rent arrears', 'rent_receivable', 'uncollected_rent', sum(arrears, bill => bill.rent)],
    ['Opening utility arrears', 'water_receivable', 'uncollected_water', sum(arrears, bill => bill.water)],
    ['Opening deposits held', transfer, 'deposit_held', sum(holds, row => row.deposit)],
    ['Opening tenant credit', transfer, 'tenant_credit_held', sum(holds, row => row.credit)],
    ['Opening utility cash', transfer, 'water_held', opening.waterHeld],
    ['Opening management fees', transfer, 'agency_fee_payable', opening.feeOutstanding],
    ['Opening owner position', transfer, fund, opening.available],
    ['Opening non-rental cash held', transfer, 'non_rental_cash', opening.nonRental],
  ];
  for (const [label, debit, credit, amount] of balances) {
    if (amount) journal.push(posting(date, label, refs, debit, credit, amount));
  }
}

export function project(book, onBlocker, { verifiedOnly = false } = {}) {
  const { config, issued, statements, assignments, opening, creditApplications = [] } = book;
  if (!issued) return null;
  const agency = config.mode === 'agency_managed';
  const fund = agency ? 'owner_payable' : 'owner_operating_cash';
  const journal = [];
  if (opening) postOpening(journal, opening, config.start, fund);
  journal.push(...issued.journal);
  const bills = issued.bills.map(bill => ({ ...bill, rentPaid: 0, waterPaid: 0, depositHeld: 0, creditHeld: 0 }));
  const accounts = paymentAccounts(opening, bills);
  const blockers = [];
  const block = (code, message) => {
    blockers.push(message);
    onBlocker?.(code);
  };
  const issues = [];
  const receipts = [];
  const transfers = new Map();
  const { rows, unmatched } = ledgerRows(book, verifiedOnly);
  rows.sort(movementDateOrder);
  const during = rows.filter(row => row.date <= config.cutoff);
  const confirmed = new Map((opening?.payouts ?? []).map(row => [row.key, row]));
  const pendingPayouts = [...confirmed.values()].filter(row => row.date > config.cutoff);
  const remittances = [];
  const reportedPayouts = new Set();
  const extras = [], unallocated = [];
  const add = (date, label, references, debit, credit, amount) => {
    if (amount) journal.push(posting(date, label, references, debit, credit, amount));
  };
  let rent = 0, water = 0, feePaid = 0, repairs = 0, bankFees = 0, additionalPayouts = 0;
  let nonRental = opening?.nonRental ?? 0;
  const receiptSources = [];
  const receiptsByKey = new Map();
  const reversals = [];
  const refunds = [];
  let priorRentReversed = 0;
  const remainders = new Map();
  const priorReceipts = new Map((opening?.reversible ?? []).map(row => [row.rail + ':' + row.key, row]));
  const appliedAdjustments = [];
  const changes = (book.adjustments ?? []).map(adjustment => ({ adjustment, dailyPart: { revision: adjustment.revision, sequence: 0 } }));
  const activity = changes.length ? [...during, ...changes].sort(movementDateOrder) : during;
  for (const row of activity) {
    if (row.adjustment) {
      const { id, source, tenancy, bill: number, date, amount, component } = row.adjustment;
      const bill = accounts.get(tenancy)?.bills.find(record => record.id === number);
      if (!bill || bill[component] + amount < bill[component + 'Paid']) {
        block('bill-adjustment', 'Adjustment ' + id + ' exceeds the remaining charge.');
        continue;
      }
      bill[component] += amount;
      const [receivable, outstanding] = component === 'rent' ? ['rent_receivable', 'uncollected_rent'] : ['water_receivable', 'uncollected_water'];
      add(date, amount < 0 ? 'Bill credit adjustment' : 'Bill debit adjustment', [{ id: source, key: id }],
        amount < 0 ? outstanding : receivable, amount < 0 ? receivable : outstanding, Math.abs(amount));
      appliedAdjustments.push({ id, bill: number, tenancy, date, amount, component });
      continue;
    }
    const { type, key, date, evidence, rail, amount } = row;
    const sources = [evidence];
    if (type.startsWith('settlement_') || type.startsWith('transfer_')) {
      const pair = transfers.get(row.transfer) ?? [];
      pair.push(row);
      transfers.set(row.transfer, pair);
      continue;
    }
    if (type === 'owner_payout_debit') {
      const prior = confirmed.get(key);
      reportedPayouts.add(key);
      if (prior && (prior.date !== date || prior.amount !== -amount || prior.evidence.reference !== row.reference)) {
        block('payout-evidence', 'Bank payout ' + key + ' differs from the confirmed date, amount or reference.');
        continue;
      }
      if (prior) sources.push({ ...prior.evidence, bookId: prior.bookId });
      else additionalPayouts -= amount;
      remittances.push({ key, date, amount: -amount, evidence, ...(prior && { confirmedIn: prior.bookId }) });
      add(date, 'External owner remittance', sources, fund, CASH.bank, -amount);
      continue;
    }
    if (type === 'external_credit' || type === 'external_debit') {
      nonRental += amount;
      if (nonRental < 0) block('non-rental-funds', 'A non-rental debit exceeds the verified balance held.');
      add(date, type === 'external_credit' ? 'Non-rental credit held' : 'Non-rental funds returned', sources,
        amount > 0 ? CASH[rail] : 'non_rental_cash', amount > 0 ? 'non_rental_cash' : CASH[rail], Math.abs(amount));
      continue;
    }
    if (type === 'repair_debit' || type === 'agency_fee_debit' || type === 'bank_fee_debit') {
      extras.push(row);
      if (type === 'repair_debit') repairs -= amount;
      else if (type === 'bank_fee_debit') bankFees -= amount;
      else feePaid -= amount;
      continue;
    }
    if (type === 'reversal_debit') {
      const eligible = receipt => receipt.rail === rail && (receipt.key === row.transfer || receipt.groupKey === row.transfer) &&
        (!row.reversalTarget || row.reversalTarget === (receipt.documentNumber ?? receipt.receiptNumber));
      const originals = [...receiptsByKey.values()].filter(eligible).map(receipt => ({ receipt, current: true }));
      const earlier = [...priorReceipts.values()].filter(eligible).map(receipt => ({ receipt, current: false }));
      const targets = [...originals, ...earlier].map(candidate => {
        const identity = rail + ':' + candidate.receipt.key;
        const remaining = remainders.get(identity) ?? reversalRemainder(candidate.receipt);
        return { ...candidate, identity, remaining };
      }).filter(candidate => candidate.remaining.amount > 0);
      const total = sum(targets, target => target.remaining.amount);
      if (!targets.length || -amount > total || targets.length > 1 && -amount !== total) {
        block('payment-reversal', 'Reversal ' + (row.externalKey ?? key) + ' needs a matching verified receipt and an exact amount. Specify the receipt for a partial split reversal.');
        continue;
      }
      const edits = targets.map(candidate => ({
        ...candidate, change: takeReversal(candidate.remaining, targets.length > 1 ? candidate.remaining.amount : -amount),
        account: accounts.get(candidate.receipt.tenancy),
      }));
      const protectedByTenant = new Map();
      for (const { account, change } of edits) if (account && change) {
        const held = protectedByTenant.get(account) ?? { credit: 0, deposit: 0 };
        held.credit += change.result.credit;
        held.deposit += change.result.deposit;
        protectedByTenant.set(account, held);
      }
      if (edits.some(({ account, change }) => !change || !account) ||
          [...protectedByTenant].some(([account, held]) => account.credit < held.credit || account.deposit < held.deposit)) {
        block('payment-reversal', 'Reversal ' + (row.externalKey ?? key) + ' exceeds the available protected balances.');
        continue;
      }
      for (const { receipt, current, account, identity, change } of edits) {
        const { result: returned, remainder } = change;
        const refs = [evidence, receipt.evidence];
        const components = [['Credit', 'tenant_credit_held', returned.credit], ['Deposit', 'deposit_held', returned.deposit]];
        account.credit -= returned.credit;
        account.deposit -= returned.deposit;
        if (account.current) {
          account.current.creditHeld -= returned.credit;
          account.current.depositHeld -= returned.deposit;
        }
        if (current) {
          for (const allocation of returned.allocations) {
            const bill = account.bills.find(item => item.id === allocation.bill);
            bill.rentPaid -= allocation.rent;
            bill.waterPaid -= allocation.water;
          }
          rent -= returned.rent;
          water -= returned.water;
          components.push(['Rent', 'rent_receivable', returned.rent], ['Utility', 'water_receivable', returned.water]);
        } else {
          priorRentReversed += returned.rent;
          components.push(['Prior rent', fund, returned.rent], ['Prior utility', 'water_held', returned.water]);
          for (const allocation of returned.allocations) {
            const part = receipt.reopen.find(item => item.id === allocation.bill);
            let bill = account.bills.find(item => item.id === allocation.bill);
            if (!bill) {
              bill = { ...part, rent: 0, water: 0, rentPaid: 0, waterPaid: 0 };
              account.bills.push(bill);
            }
            bill.rent += allocation.rent;
            bill.water += allocation.water;
            add(date, 'Reopen prior rent receivable', refs, 'rent_receivable', 'uncollected_rent', allocation.rent);
            add(date, 'Reopen prior utility receivable', refs, 'water_receivable', 'uncollected_water', allocation.water);
          }
          account.bills.sort((a, b) => a.due.localeCompare(b.due));
        }
        for (const [label, debit, value] of components) add(date, 'Payment reversal · ' + label, refs, debit, CASH[rail], value);
        const correction = { id: row.reversalId ?? (row.externalKey ?? key), key, original: receipt.key,
          receiptNumber: receipt.documentNumber ?? receipt.receiptNumber, amount: returned.amount, date, rail,
          tenancy: receipt.tenancy, evidence, remaining: remainder.amount };
        reversals.push(correction);
        remainders.set(identity, remainder);
        if (current) {
          receipt.reversedAmount = receipt.amount - remainder.amount;
          (receipt.corrections ??= []).push({ id: correction.id, date, amount: returned.amount });
          if (remainder.amount === 0) receipt.reversed = { date, key, evidence };
        }
      }
      continue;
    }
    if (row.dailyPart && !row.dailyPart.tenancy) {
      add(date, 'Verified funds awaiting allocation', sources, CASH[rail], 'unallocated_cash', amount);
      unallocated.push({ id: row.dailyPart.id, key: row.externalKey, groupKey: row.groupKey, rail, date, amount, destination: row.destination });
      continue;
    }
    const assignment = assignments[rail + ':' + key];
    const incomingReference = referenceKey(row.reference);
    const mappedCandidates = incomingReference ? [...accounts.values()].filter(candidate => {
      const matchingHistory = candidate.referenceMappings.filter(mapping => referenceKey(mapping.reference) === incomingReference);
      if (matchingHistory.some(mapping => effectiveOn(mapping, date))) return true;
      if (candidate.referenceMappings.some(mapping => effectiveOn(mapping, date))) return false;
      return [...candidate.references].some(value => referenceKey(value) === incomingReference);
    }) : [];
    const autoAccount = mappedCandidates.length === 1 ? mappedCandidates[0] : null;
    const account = row.dailyPart ? accounts.get(row.dailyPart.tenancy) : assignment?.tenancy ? accounts.get(assignment.tenancy) : autoAccount;
    if (!account) {
      issues.push({ key, rail, amount, reference: row.reference, type, date, evidence });
      continue;
    }
    const document = row.dailyPart ? { documentNumber: row.dailyPart.documentNumber, snapshot: row.dailyPart.snapshot,
      externalKey: row.externalKey, groupKey: row.groupKey, postedAt: row.postedAt, sourceAccount: row.sourceAccount ?? null } : {};
    const bill = account.current ?? account.bills[0];
    const { code: unit, block: building } = account.tenant;
    if (type === 'deposit_refund_debit') {
      if (account.deposit < -amount) {
        block('deposit-refund', 'Refund ' + key + ' exceeds the verified deposit held for this tenancy.');
        continue;
      }
      account.deposit += amount;
      add(date, 'External deposit refund', sources, 'deposit_held', CASH[rail], -amount);
      refunds.push({ key, amount: -amount, date, tenancy: account.tenant.tenancy, unit, block: building, evidence });
      continue;
    }
    if (type === 'deposit_credit') {
      account.deposit += amount;
      if (account.current) account.current.depositHeld += amount;
      add(date, 'Deposit received', sources, CASH[rail], 'deposit_held', amount);
      receipts.push({ ...document, key, rail, date, bill: bill?.id ?? null, unit, block: building, tenancy: account.tenant.tenancy, amount, deposit: amount, rent: 0, water: 0, credit: 0, evidence, allocations: [] });
      receiptsByKey.set(rail + ':' + key, receipts.at(-1));
      continue;
    }
    const { rent: allocatedRent, water: allocatedWater, credit, allocations } = applyPayment(account, amount);
    account.credit += credit;
    if (account.current) account.current.creditHeld += credit;
    rent += allocatedRent;
    water += allocatedWater;
    receiptSources.push(evidence);
    add(date, 'Rent payment received', sources, CASH[rail], 'tenant_credit_held', amount);
    add(date, 'Apply to rent', sources, 'tenant_credit_held', 'rent_receivable', allocatedRent);
    add(date, 'Apply to fixed utility', sources, 'tenant_credit_held', 'water_receivable', allocatedWater);
    receipts.push({ ...document, key, rail, date, bill: allocations[0]?.bill ?? bill?.id ?? null, unit, block: building, amount, rent: allocatedRent,
      water: allocatedWater, credit, deposit: 0, tenancy: account.tenant.tenancy, evidence, assignment: assignment ?? null, allocations });
    receiptsByKey.set(rail + ':' + key, receipts.at(-1));
  }
  const appliedCredit = [];
  for (const application of verifiedOnly ? [] : creditApplications) {
    const account = accounts.get(application.tenancy);
    const due = account ? sum(account.bills, bill => bill.rent - bill.rentPaid + bill.water - bill.waterPaid) : 0;
    if (!account || account.credit < application.amount || due < application.amount) {
      block('credit-application', 'Review the credit application for ' + application.tenancy + ' after the statement changes.');
      continue;
    }
    const allocated = applyPayment(account, application.amount);
    account.credit -= application.amount;
    rent += allocated.rent;
    water += allocated.water;
    const sources = [{ id: application.id, key: application.tenancy }];
    receiptSources.push(...sources);
    add(config.cutoff, 'Apply held credit to rent', sources, 'tenant_credit_held', 'rent_receivable', allocated.rent);
    add(config.cutoff, 'Apply held credit to utility', sources, 'tenant_credit_held', 'water_receivable', allocated.water);
    appliedCredit.push({ ...application, allocations: allocated.allocations });
  }
  if (statements.bank) {
    for (const payout of confirmed.values()) {
      if (payout.date <= config.cutoff && !reportedPayouts.has(payout.key)) {
        block('payout-evidence', 'Include the confirmed bank payout ' + payout.key + ' dated ' + payout.date + ' in this month’s statement.');
      }
    }
  }
  if (additionalPayouts > (opening?.available ?? 0) - reservedPayouts([...confirmed.values()])) {
    block('payout-approval', 'Recorded payouts exceed the available owner payable approved in the opening balances.');
  }
  for (const [transfer, sides] of transfers) {
    const from = sides.find(row => ['settlement_debit', 'transfer_debit'].includes(row.type));
    const to = sides.find(row => ['settlement_credit', 'transfer_credit'].includes(row.type));
    if (sides.length !== 2 || !from || !to || from.type.split('_')[0] !== to.type.split('_')[0] ||
        from.sourceAccount && from.sourceAccount === to.sourceAccount || -from.amount !== to.amount || to.date < from.date) {
      block('settlement-mismatch', 'Settlement or transfer ' + transfer + ' needs two equal sides in date order.');
      continue;
    }
    add(from.date, from.type === 'settlement_debit' ? 'PayBill settlement out' : 'Receiving account transfer out', [from.evidence, to.evidence], 'in_transit', CASH[from.rail], -from.amount);
    add(to.date, to.type === 'settlement_credit' ? 'Bank settlement in' : 'Receiving account transfer in', [to.evidence, from.evidence], CASH[to.rail], 'in_transit', to.amount);
  }
  if (issues.length) block('tenancy-reference', issues.length + ' movement' + (issues.length === 1 ? ' needs' : 's need') + ' a verified tenancy reference.');
  if (!verifiedOnly && book.reversalRequests?.some(row => row.status === 'review')) block('reversal-review', 'Complete the independent reversal review before closing.');
  if (!verifiedOnly && (book.accountPlan || book.daily?.length) && during.some(row => row.type === 'reversal_debit' && !row.reversalId)) {
    block('reversal-review', 'Approve each externally evidenced debit in the reversal review before closing.');
  }
  if (!verifiedOnly && unmatched.length) block('verified-movement-missing', 'Include the published movements in the statement before closing: ' + unmatched.slice(0, 6).join(', ') + '.');
  if (!verifiedOnly && unallocated.length) block('unallocated-cash', 'Resolve verified unallocated funds before closing this book.');
  for (const account of ['paybill', 'bank']) {
    let dailyBalance = opening?.cash[account] ?? 0;
    const byDay = new Map();
    for (const row of during.filter(row => row.rail === account)) byDay.set(row.date, (byDay.get(row.date) ?? 0) + row.amount);
    for (const [date, amount] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
      dailyBalance += amount;
      if (dailyBalance < 0) {
        block('negative-cash', (account === 'bank' ? 'Bank' : 'PayBill') + ' cash goes below zero on ' + date + '. Review the statement and opening balance.');
        break;
      }
    }
  }
  const fee = Number((BigInt(rent) * BigInt(config.feeBps) + 5_000n) / 10_000n);
  if (feePaid > fee + (opening?.feeOutstanding ?? 0)) {
    block('fee-exceeds-mandate', 'The bank statement shows fees above the accrued management fee balance.');
  }
  if (rent + (opening?.available ?? 0) < fee + repairs + bankFees + priorRentReversed + sum(remittances, row => row.amount) + reservedPayouts(pendingPayouts)) {
    block('cost-exceeds-rent', 'Paid repairs, accrued fees and owner remittances exceed available rental funds.');
  }
  add(config.cutoff, 'Recognise cleared rent', receiptSources, 'uncollected_rent', fund, rent);
  add(config.cutoff, 'Earmark utility collections', receiptSources, 'uncollected_water', 'water_held', water);
  add(config.cutoff, 'Accrue agency fee', [{ key: config.mandate }], fund, 'agency_fee_payable', fee);
  for (const row of extras) {
    const isRepair = row.type === 'repair_debit';
    const isBankFee = row.type === 'bank_fee_debit';
    add(row.date, isRepair ? 'Repair expense paid' : isBankFee ? 'Bank charge paid' : 'Agency fee paid', [row.evidence],
      isRepair || isBankFee ? fund : 'agency_fee_payable', CASH[row.rail], -row.amount);
  }
  const balances = new Map();
  const adjust = (account, value) => balances.set(account, (balances.get(account) ?? 0) + value);
  for (const row of journal) {
    adjust(row.debit, row.amount);
    adjust(row.credit, -row.amount);
  }
  const amountAt = account => balances.get(account) ?? 0;
  const deposit = -amountAt('deposit_held');
  const credit = -amountAt('tenant_credit_held');
  const waterHeld = -amountAt('water_held');
  const protectedCash = deposit + credit + waterHeld;
  if (waterHeld < 0) block('utility-coverage', 'A reversal exceeds utility cash held for the property.');
  const available = -amountAt(fund);
  const feeOutstanding = -amountAt('agency_fee_payable');
  const cash = ['bank', 'paybill'].map(rail => {
    const file = statements[rail];
    const ledger = amountAt(CASH[rail]);
    if (!file) {
      block('missing-statement', 'Add the ' + (rail === 'bank' ? 'bank' : 'PayBill') + ' statement and external balances.');
      return { rail, ledger, external: null, difference: null };
    }
    const difference = ledger - file.closing;
    if (difference) block('closing-difference', 'The ' + (rail === 'bank' ? 'bank' : 'PayBill') + ' ledger does not tie to the external closing balance.');
    return { rail, ledger, external: file.closing, opening: file.opening, difference, evidence: file.id };
  });
  const bank = amountAt(CASH.bank);
  if (!book.accountStatements && statements.paybill && amountAt(CASH.paybill) !== 0) block('paybill-not-cleared', 'Clear all PayBill collections to the bank before this book can close.');
  const externalCash = bank + (book.accountStatements ? amountAt(CASH.paybill) : 0);
  if (amountAt('in_transit') !== 0 || amountAt('opening_balance_transfer') !== 0 || externalCash !== available + protectedCash + feeOutstanding + nonRental - amountAt('unallocated_cash')) {
    block('protected-cash-tie', 'Verified cash cannot be tied to the protected balances and owner account.');
  }
  const due = amountAt('rent_receivable') + amountAt('water_receivable');
  if (!Number.isSafeInteger(due)) block('balance-limit', 'The outstanding bill balance exceeds the supported reporting amount.');
  const suffix = config.period.slice(2).replace('-', '');
  const receivingAccounts = receivingProof(book, during, block, verifiedOnly);
  return {
    bills: bills.map((bill, i) => ({ ...bill, balance: bill.rent + bill.water - bill.rentPaid - bill.waterPaid,
      ...(bill.rent !== issued.bills[i].rent || bill.water !== issued.bills[i].water ? { issuedRent: issued.bills[i].rent, issuedWater: issued.bills[i].water } : {}) })),
    receipts: receipts.map(({ documentNumber, snapshot, ...receipt }, i) => ({
      ...receipt, ...snapshot, ...(receipt.reversed && { reversed: receipt.reversed }),
      id: documentNumber ?? 'RCT-' + config.propertyCode + '-' + suffix + '-' + String(i + 1).padStart(3, '0'),
    })),
    cash, issues, blockers, refunds, reversals, appliedCredit, journal: journal.sort((a, b) => a.date.localeCompare(b.date)),
    totals: { billed: sum(issued.bills, bill => bill.rent + bill.water), due,
      received: sum(receipts, receipt => receipt.amount - (receipt.reversedAmount ?? 0)), rent, water, deposit, credit, protected: protectedCash, bank,
      paybill: amountAt(CASH.paybill), fee, feePaid, feeOutstanding, repairs, available,
      ...(bankFees && { bankFees }), ...(nonRental && { nonRental }),
      ...(unallocated.length && { unallocated: -amountAt('unallocated_cash') }), ...(opening && { waterHeld }) },
    ...(receivingAccounts && { receivingAccounts }),
    ...(appliedAdjustments.length && { adjustments: appliedAdjustments, netAdjustments: sum(appliedAdjustments, row => row.amount) }),
    ...(remainders.size && { reversalRemainders: [...remainders].map(([identity, row]) => ({ identity, ...row })) }),
    ...(unallocated.length && { unallocated }),
    outstandingBills: [...accounts.values()].flatMap(account => account.bills.map(outstandingBalance).filter(unpaid)),
    tenantHolds: [...accounts.values()].filter(account => account.deposit || account.credit).map(account => ({
      ...account.tenant, deposit: account.deposit, credit: account.credit,
    })),
    ...(opening && { remittances, pendingPayouts }),
  };
}

export function publishedProof(state) {
  if (state.close) return state.close.snapshot.proof;
  return project(state, undefined, { verifiedOnly: true });
}
