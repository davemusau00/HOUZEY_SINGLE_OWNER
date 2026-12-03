import { csvCell } from '../../shared/operations.mjs';
import { filePayload, integer, requireInput, statement, statementHeaders } from './inputs.mjs';
import { preserveVerifiedMovements } from './daily.mjs';

export function receivingChoices(ctx, config) {
  return [
    { id: 'bank', alias: config.bankAlias, label: config.bankAlias, holder: config.owner, defaultRail: 'bank' },
    { id: 'paybill', alias: config.paybillAlias, label: config.paybillAlias, holder: config.owner, defaultRail: 'paybill' },
    ...(ctx?.data.collection?.accounts ?? []).map(row => ({ id: row.id, alias: 'RA-' + row.id, label: row.label, holder: row.holder, defaultRail: 'bank' })),
  ];
}

export function approvedDestinations(ctx) {
  return (ctx?.data.collection?.channels ?? []).map(({ id, label, paybill, accountId, active }) => ({ id, label, paybill, accountId, active }));
}

export function configureAccounts(state, input, choices) {
  requireInput(state.config.mode === 'owner_managed', 'Per-account statements are available for owner-operated books.');
  requireInput(Array.isArray(input.accounts) && input.accounts.length > 0 && input.accounts.length <= 12, 'Choose between one and twelve receiving accounts.');
  requireInput(!Object.keys(state.statements).length && !state.daily?.length && !state.accountPlan,
    'Receiving accounts are fixed after the first plan or statement is saved.', 409);
  const seen = new Set();
  const plan = input.accounts.map(row => {
    const account = choices.find(item => item.id === row?.id);
    requireInput(account && !seen.has(account.id), 'Choose each actual receiving account once.');
    seen.add(account.id);
    const rail = account.id === 'bank' || account.id === 'paybill' ? account.defaultRail : row.rail;
    requireInput(['bank', 'paybill'].includes(rail), 'Choose bank or PayBill clearing for each account.');
    return { ...account, rail, opening: integer(row.opening, 'an account opening balance') };
  });
  for (const rail of ['bank', 'paybill']) {
    const total = plan.filter(row => row.rail === rail).reduce((sum, row) => sum + row.opening, 0);
    requireInput(total === (state.opening?.cash[rail] ?? 0), 'Account openings for ' + rail + ' must equal the approved rail total.');
  }
  state.accountPlan = plan;
  state.accountStatements = {};
}

export function syncStatements(state) {
  const statements = {};
  for (const rail of ['bank', 'paybill']) {
    const accounts = state.accountPlan.filter(row => row.rail === rail);
    const files = accounts.map(row => state.accountStatements[row.id]).filter(Boolean);
    if (!files.length && accounts.length) continue;
    statements[rail] = {
      id: files.length === 1 ? files[0].id : null,
      name: files.length === 1 ? files[0].name : rail + ' receiving statements',
      source: files.length === 1 ? files[0].source : 'Account-level originals',
      hash: files.length === 1 ? files[0].hash : null,
      opening: accounts.reduce((sum, row) => sum + row.opening, 0),
      closing: files.reduce((sum, row) => sum + row.closing, 0),
      rows: files.flatMap(file => file.rows), duplicates: files.flatMap(file => file.duplicates),
    };
  }
  const credits = new Map();
  for (const row of Object.values(statements).flatMap(file => file.rows)) {
    if (!['credit', 'deposit_credit', 'external_credit'].includes(row.type)) continue;
    const code = [row.externalKey.toUpperCase(), row.date, row.amount, row.reference.toUpperCase()].join('|');
    requireInput(!credits.has(code) || credits.get(code) === row.sourceAccount,
      'Transaction ' + row.externalKey + ' repeats on different receiving accounts. Keep the actual credit and classify transfers separately.', 409);
    credits.set(code, row.sourceAccount);
  }
  state.statements = statements;
  preserveVerifiedMovements(state);
}

export function accountStatement(state, input, context, metadata, digest, single) {
  const account = state.accountPlan?.find(row => row.id === input.account);
  requireInput(account, 'Choose an account from this month’s receiving plan.');
  const previous = state.accountStatements[account.id];
  const opening = account.opening;
  const closing = integer(input.closing, 'the actual account closing balance');
  let incoming = input;
  if (single) {
    requireInput(input.confirm === true, 'Confirm the original receiving evidence before staging.');
    const raw = (previous?.rows ?? []).map(({ externalKey, externalTransfer, date, reference, type, amount, time }) =>
      [account.alias, date, externalKey, reference, type, 'KES', amount, externalTransfer, time]);
    requireInput(!raw.some(row => row[2] === input.key), 'That transaction key is already filed for this receiving account.', 409);
    raw.push([account.alias, input.date, input.key, input.reference, input.type, 'KES', input.amount, input.original ?? '', input.time ?? '']);
    incoming = { ...input, name: 'account-transcription.csv', csv: [[...statementHeaders, 'occurred_at_eat'].join(','), ...raw.map(row => row.map(csvCell).join(','))].join('\n') + '\n' };
  }
  const file = filePayload(incoming);
  const config = { ...state.config, [account.rail === 'bank' ? 'bankAlias' : 'paybillAlias']: account.alias };
  const checked = statement(file.contents, config, account.rail, { accountLevel: true });
  return digest(file.contents).then(hash => {
    const source = metadata(file, context.id, hash, context.subject, context.at);
    const prior = new Map((previous?.rows ?? []).map(row => [row.externalKey, row]));
    const rows = checked.rows.map(row => {
      const original = single && prior.get(row.key);
      const sourceEvidence = original?.sourceEvidence ?? { id: source.id, key: row.key, line: row.line, reference: row.reference };
      return { ...row, sourceAccount: account.id, sourceEvidence, externalKey: row.key, key: account.id + '/' + row.key,
        externalTransfer: row.transfer, transfer: row.type === 'reversal_debit' ? account.id + '/' + row.transfer : row.transfer };
    });
    state.accountStatements[account.id] = { ...source, opening, closing, rows, duplicates: checked.duplicates };
    syncStatements(state);
    return { state, file, summary: (single ? 'Movement staged for ' : 'Statement staged for ') + account.label,
      event: { account: account.id, opening, closing, hash, rows: rows.length } };
  });
}

export function receivingProof(book, ledgerRows, block, verifiedOnly) {
  if (!book.accountPlan) return null;
  const movements = new Map();
  for (const row of ledgerRows) {
    if (row.sourceAccount) {
      const values = movements.get(row.sourceAccount) ?? [];
      values.push(row);
      movements.set(row.sourceAccount, values);
    }
  }
  return book.accountPlan.map(({ id, label, holder, rail, opening }) => {
    const file = book.accountStatements[id];
    let derived = opening;
    if (!file && !verifiedOnly) block('missing-account-statement', 'Add the statement for ' + label + '.');
    const daily = new Map();
    for (const row of movements.get(id) ?? []) daily.set(row.date, (daily.get(row.date) ?? 0) + row.amount);
    for (const [, amount] of [...daily].sort((a, b) => a[0].localeCompare(b[0]))) {
      derived += amount;
      if (derived < 0 && !verifiedOnly) block('negative-account-cash', 'Verify the opening and movements for ' + label + '. Its balance goes below zero.');
    }
    const difference = file && !verifiedOnly ? derived - file.closing : null;
    if (difference) block('account-closing-difference', 'The statement does not tie for ' + label + '.');
    return { id, label, holder, rail, opening, ledger: derived, closing: file && !verifiedOnly ? file.closing : null, difference, evidence: file?.id ?? null };
  });
}
