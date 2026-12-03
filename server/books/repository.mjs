import { bookView, changeBook, digest, newBook, stageOf } from './commands.mjs';
import { nextPeriod } from './rollover.mjs';
import { PilotError, propertySettings, requireInput, settings, text } from './inputs.mjs';
import { all, bookAccessJoin, bookPropertyId, bookRole, hasBookAccess, one } from '../db/queries.mjs';
import { propertyContext } from '../operations/access.mjs';
import { generateRoll } from '../operations/register.mjs';
import { financeAlertWrite } from '../operations/finance-alerts.mjs';
import { openingRegister } from './opening.mjs';
import { approvedDestinations, receivingChoices } from './receiving.mjs';
import { stagedRows } from './daily.mjs';

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
  return value;
}

export function clientKey(value) {
  requireInput(typeof value === 'string' && /^[a-z0-9_-]{16,100}$/i.test(value), 'Use an idempotency key of 16 to 100 characters.', 400);
  return value;
}

export async function readableBooks(db, subject, property = null) {
  const rows = await all(db, `
    select b.id, b.version, ${bookRole} as role, ${bookPropertyId} as propertyId,
      json_extract(b.state_json, '$.config') as config,
      json_type(b.state_json, '$.close')='object' as closed,
      json_type(b.state_json, '$.candidate')='object' as reviewing,
      json_type(b.state_json, '$.issued')='object' as issued,
      json_type(b.state_json, '$.rentFile')='object' as staged,
      json_type(b.state_json, '$.successor')='object' as successor,
      json_type(b.state_json, '$.payout')='object' as payout,
      json_extract(b.state_json, '$.openingDraft.maker') as openingMaker,
      json_extract(b.state_json, '$.reversalRequests') as reversalRequests,
      json_extract(b.state_json, '$.adjustmentRequests') as adjustmentRequests,
      json_extract(b.state_json, '$.close.snapshot.proof.totals.available') as payable,
      json_extract(b.state_json, '$.close.snapshot.proof.pendingPayouts') as pendingPayouts,
      coalesce(json_extract(b.state_json, '$.close.approvedAt'), json_extract(b.state_json, '$.candidate.at'),
        json_extract(b.state_json, '$.issued.approvedAt'), json_extract(b.state_json, '$.rentFile.at'), b.created_at) as since
      from pilot_book b ${bookAccessJoin}
      where ${hasBookAccess} and (? is null or ${bookPropertyId}=?)
      order by json_extract(b.state_json, '$.config.period') desc, b.created_at desc, b.id
  `, subject, subject, property, property);
  return rows.map(row => ({
    id: row.id, version: row.version, role: row.role, propertyId: row.propertyId,
    config: JSON.parse(row.config),
    stage: stageOf({ close: row.closed, candidate: row.reviewing, issued: row.issued, rentFile: row.staged }),
    successor: !!row.successor, payout: !!row.payout, since: row.since,
    payable: row.payable, pendingPayouts: row.pendingPayouts ? JSON.parse(row.pendingPayouts) : [],
    openingMaker: row.openingMaker, reversalRequests: row.reversalRequests ? JSON.parse(row.reversalRequests) : [],
    adjustmentRequests: row.adjustmentRequests ? JSON.parse(row.adjustmentRequests) : [],
  }));
}

export function bookSummary({ id, version, role, propertyId, config, stage }) {
  const { mode, property, propertyCode, period } = config;
  return { id, propertyId, version, role, mode, property, propertyCode, period, stage };
}

export async function issuedRegister(db, id, subject) {
  const row = await one(db, `
    select json_extract(b.state_json, '$.rentFile') as rent_file
    from pilot_book b ${bookAccessJoin}
    where b.id=? and ${hasBookAccess} and json_type(b.state_json, '$.issued')='object'
  `, subject, id, subject);
  return row?.rent_file ? JSON.parse(row.rent_file) : null;
}

export async function listBooks(db, subject) {
  return (await readableBooks(db, subject)).map(bookSummary);
}

async function bookRecord(db, id, subject) {
  const row = await one(db, `
    select b.id, b.version, b.created_at, b.state_json, b.property_id, ${bookRole} as role, ${bookPropertyId} as propertyId from pilot_book b
      ${bookAccessJoin} where b.id=? and ${hasBookAccess}
  `, subject, id, subject);
  if (!row) throw new PilotError(404, 'This property book is unavailable.');
  return row;
}

export async function getBook(db, id, subject) {
  const row = await bookRecord(db, id, subject);
  const audit = await all(db, `
    select id, revision, action, event_at as at, summary, file_name as file, actor
    from pilot_event where book_id=? and revision <= ? order by revision desc limit 100
  `, id, row.version);
  const members = row.role === 'owner'
    ? await all(db, 'select subject from pilot_member where book_id=? and role=? order by subject', id, 'reviewer')
    : [];
  const state = JSON.parse(row.state_json);
  const ctx = row.role !== 'reviewer' ? await propertyContext(db, row.propertyId, subject).catch(error => {
    if (error.status === 404) return null;
    throw error;
  }) : null;
  let register = [];
  if (!state.opening && !state.issued && ctx) register = openingRegister({ ...ctx, asOf: state.config.start });
  return { ...bookView(row, state, audit.map(({ actor, ...entry }) => ({ ...entry, byYou: actor === subject })), subject),
    propertyId: row.propertyId, reviewers: members.map(member => member.subject), openingRegister: register,
    receivingChoices: receivingChoices(ctx, state.config), destinations: approvedDestinations(ctx) };
}

export async function createBook(db, subject, body, key, propertyId = null) {
  const property = propertyId ? await one(db, 'select settings_json, version from erp_property where id=? and owner_subject=?', propertyId, subject) : null;
  requireInput(!propertyId || property, 'This property is unavailable for book creation.', 404);
  const config = settings(property ? { ...JSON.parse(property.settings_json), period: body.period } : body);
  const requestHash = await digest(JSON.stringify(propertyId ? { propertyId, config } : config));
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  const record = () => one(db, "select book_id, fingerprint from pilot_event where actor=? and client_key=? and action='create'", subject, key);
  const replay = async saved => {
    requireInput(saved.fingerprint === requestHash, 'This request key belongs to a different property book.', 409);
    return getBook(db, saved.book_id, subject);
  };
  const existing = await record();
  if (existing) return replay(existing);
  if (property) {
    requireInput(Number.isSafeInteger(body.version) && body.version >= 0, 'Include the property version you reviewed.', 400);
    requireInput(body.version === property.version, 'The property changed. Refresh its details before starting the first book.', 409);
  }
  const state = JSON.stringify(newBook(config));
  const statements = property ? [
    db.prepare(`insert into pilot_book(id, created_at, version, state_json, property_id)
      select ?,?,0,?,p.id from erp_property p where p.id=? and p.owner_subject=? and p.version=?
        and not exists (select 1 from pilot_book b where ${bookPropertyId}=p.id)`)
      .bind(id, at, state, propertyId, subject, property.version),
  ] : [
    db.prepare('insert into erp_property(id, owner_subject, created_at, settings_json) values(?,?,?,?)')
      .bind(id, subject, at, JSON.stringify(propertySettings(config))),
    db.prepare('insert into pilot_book(id, created_at, version, state_json, property_id) values(?,?,0,?,?)').bind(id, at, state, id),
  ];
  statements.push(
    db.prepare("insert into pilot_member(book_id, subject, role) select id,?,'owner' from pilot_book where id=?").bind(subject, id),
    db.prepare(`insert into pilot_event(id, book_id, revision, actor, action, client_key, fingerprint, event_at, summary, data_json)
      select ?,id,0,?,'create',?,?,?,'Property book created',? from pilot_book where id=?`)
      .bind(crypto.randomUUID(), subject, key, requestHash, at, JSON.stringify(config), id),
  );
  try {
    const committed = await db.batch(statements);
    if (committed.at(-1).meta.changes === 1) return getBook(db, id, subject);
  } catch (failure) {
    const prior = await record();
    if (prior) return replay(prior);
    throw failure;
  }
  const prior = await record();
  if (prior) return replay(prior);
  throw new PilotError(409, 'The property changed or its first book is already open. Refresh the property to continue.');
}

async function manageReviewer(db, id, subject, record, state, command, data) {
  requireInput(record.role === 'owner' && state.config.mode === 'agency_managed', 'Only the agency book operator manages reviewers.', 403);
  const reviewer = text(data?.subject, 'the signed-in reviewer account ID', 180);
  requireInput(reviewer !== subject && /^[a-z0-9_-]+$/i.test(reviewer), 'Enter the separate reviewer’s HOUZEY account ID.');
  const current = await one(db, 'select role from pilot_member where book_id=? and subject=?', id, reviewer);
  const removing = command === 'remove-reviewer';
  requireInput(removing ? current?.role === 'reviewer' : !current, removing ? 'This identity is no longer a reviewer.' : 'This identity already has access.', 409);
  return { reviewer, removing, state, summary: removing ? 'Finance reviewer access revoked' : 'Independent finance reviewer granted access' };
}

function eventData(command, effect, data) {
  switch (command) {
    case 'approve-close': return effect.state.close;
    case 'issue-bills': return effect.state.issued;
    case 'prepare-close': return { digest: effect.state.candidate.digest, sources: effect.state.candidate.snapshot.sources };
    case 'confirm-payout': return effect.state.payout;
    case 'start-next-month': return effect.state.successor;
    case 'add-reviewer':
    case 'remove-reviewer': return { reviewer: effect.reviewer };
    case 'apply-held-credit': return effect.state.creditApplications.at(-1);
    case 'remove-credit-application': return { id: data.id };
    case 'assign-payment': return effect.state.assignments[data.rail + ':' + data.key];
    case 'record-statement-row': return { rail: data.rail, key: data.key, type: data.type };
    case 'bank':
    case 'paybill': return { opening: effect.state.statements[command].opening, closing: effect.state.statements[command].closing, hash: effect.state.statements[command].hash };
    case 'rent-roll': return { hash: effect.state.rentFile.hash, units: effect.state.rentFile.rows.length };
    default: return null;
  }
}

async function checkExpenseEvidence(db, propertyId, state) {
  const rows = (state.statements.bank?.rows ?? []).filter(row => row.type === 'repair_debit');
  if (!rows.length) return;
  const record = await one(db, "select json_extract(data_json,'$.expenses') as expenses from erp_operations where property_id=?", propertyId);
  if (!record?.expenses) return;
  const expenses = new Map(JSON.parse(record.expenses).map(row => [row.reference, row]));
  for (const row of rows) {
    const expense = expenses.get(row.reference.toUpperCase());
    if (expense) requireInput(expense.status === 'approved' && expense.amount === -row.amount,
      'Expense ' + row.reference + ' needs matching approval and amount before this close can be submitted.');
  }
}

async function checkMovementKeys(db, record, state, command, data) {
  const account = state.accountPlan?.find(row => row.id === data.account);
  const rail = command === 'record-statement-row' ? data.rail : ['account-statement', 'account-entry'].includes(command) ? account?.rail : command;
  if (rail !== 'bank' && rail !== 'paybill') return;
  const keys = state.statements[rail].rows.filter(row => row.type !== 'owner_payout_debit').map(row => row.key);
  if (!keys.length) return;
  const duplicate = await one(db, `
    select k.value as key from pilot_book b
    join json_each(b.state_json, ?) movement
    join json_each(?) k on k.value=json_extract(movement.value,'$.key')
    where ${bookPropertyId}=? and b.id<>? and json_type(b.state_json,'$.close')='object' limit 1
  `, '$.statements.' + rail + '.rows', JSON.stringify(keys), record.propertyId, record.id);
  requireInput(!duplicate, 'Transaction ' + duplicate?.key + ' is already present in another approved month.', 409);
}

async function checkPayoutKeys(db, state, command, effect) {
  if (!state.opening || (command !== 'bank' && command !== 'confirm-payout')) return;
  const keys = command === 'bank'
    ? effect.state.statements.bank.rows.filter(row => row.type === 'owner_payout_debit').map(row => row.key)
    : [effect.state.payout.key];
  if (!keys.length) return;
  const { rootId } = state.opening;
  const used = await one(db, `
    select k.value as key from pilot_book b
    join json_each(b.state_json, '$.close.snapshot.proof.remittances') p
    join json_each(?) k on k.value=json_extract(p.value, '$.key')
    where (b.id=? or json_extract(b.state_json, '$.opening.rootId')=?)
      and json_extract(b.state_json, '$.config.period') < ?
    limit 1
  `, JSON.stringify(keys), rootId, rootId, state.config.period);
  if (used) throw new PilotError(409, 'Bank payout ' + used.key + ' was already posted in an earlier month of this book.');
}

function successorStatements(db, effect, record, eventId, subject, requestHash, at) {
  const { id, period } = effect.state.successor;
  const openingEvent = crypto.randomUUID();
  const inserted = 'exists (select 1 from pilot_book where id=?)';
  const property = !record.property_id ? [
    db.prepare(`insert into erp_property(id, owner_subject, created_at, settings_json)
      select ?,?,coalesce((select created_at from pilot_book where id=?),?),?
      from pilot_event where id=? and book_id=? on conflict(id) do nothing`)
      .bind(record.propertyId, subject, record.propertyId, record.created_at,
        JSON.stringify(propertySettings(effect.state.config)), eventId, record.id),
  ] : [];
  return [...property,
    db.prepare(`insert into pilot_book(id, created_at, version, state_json, property_id)
      select ?,?,0,?,? from pilot_event where id=? and book_id=?`)
      .bind(id, at, JSON.stringify(effect.successor), record.propertyId, eventId, record.id),
    db.prepare(`insert into pilot_member(book_id, subject, role)
      select ?, subject, role from pilot_member where book_id=? and ${inserted}`).bind(id, record.id, id),
    db.prepare(`insert into pilot_event(id, book_id, revision, actor, action, client_key, fingerprint, event_at, summary, data_json)
      select ?,id,0,?,'open-next-month',?,?,?,?,? from pilot_book where id=?`)
      .bind(openingEvent, subject, openingEvent, requestHash, at, 'Opening balances carried into ' + period,
        JSON.stringify(effect.successor.opening.source), id),
  ];
}

export async function updateBook(db, id, subject, command, body, key) {
  const record = await bookRecord(db, id, subject);
  const version = body?.version;
  requireInput(Number.isSafeInteger(version) && version >= 0, 'Include the version that was reviewed.', 400);
  const data = body.input ?? {};
  const requestHash = await digest(JSON.stringify(sorted({ command, version, data })));
  const rollover = command === 'start-next-month';
  const findSaved = () => one(db, 'select fingerprint, data_json from pilot_event where book_id=? and actor=? and client_key=?', id, subject, key);
  const replay = async saved => {
    requireInput(saved.fingerprint === requestHash, 'This request key belongs to an earlier command.', 409);
    return getBook(db, rollover ? JSON.parse(saved.data_json).id : id, subject);
  };
  const existing = await findSaved();
  if (existing) return replay(existing);
  const state = JSON.parse(record.state_json);
  if (rollover) {
    requireInput(record.role === 'owner', 'The property book operator opens the next month.', 403);
    requireInput(data.confirm === true, 'Confirm that you reviewed the source evidence and totals.');
    if (state.successor) return getBook(db, state.successor.id, subject);
  }
  requireInput(version === record.version, 'Someone updated this book. Reload its current version and review before retrying.', 409);
  if (!state.close && state.opening && !Object.hasOwn(state.opening, 'reversible') && ['bank', 'paybill', 'record-statement-row'].includes(command)) {
    const prior = await one(db, 'select b.state_json from pilot_book b where b.id=? and ' + bookPropertyId + '=?',
      state.opening.source.bookId, record.propertyId);
    if (prior) state.opening.reversible = nextPeriod(JSON.parse(prior.state_json), state.opening.source.bookId).opening.reversible;
  }
  const eventId = crypto.randomUUID();
  const at = new Date().toISOString();
  if (command === 'prepare-close' && record.role !== 'reviewer') await checkExpenseEvidence(db, record.propertyId, state);
  const isMembership = command === 'add-reviewer' || command === 'remove-reviewer';
  const context = { id: eventId, at, bookId: id, revision: version + 1 };
  if (command === 'rent-roll') {
    context.validateCalculatedRoll = async contents => {
      const current = await generateRoll(db, await propertyContext(db, record.propertyId, subject), state.config.period);
      requireInput(contents === current.csv, 'The calculated draft differs from the current register, policy or meter readings. Generate it again from the book.', 409);
    };
  }
  if (['stage-opening', 'review-opening'].includes(command)) {
    const scope = record.role === 'reviewer' ? (await one(db, "select subject from pilot_member where book_id=? and role='owner'", id)).subject : subject;
    context.register = openingRegister({ ...await propertyContext(db, record.propertyId, scope), asOf: state.config.start });
  }
  if (command === 'configure-receiving-accounts') {
    context.accounts = receivingChoices(await propertyContext(db, record.propertyId, subject), state.config);
  }
  if (command === 'verify-payment' && data.channel) {
    const ctx = await propertyContext(db, record.propertyId, subject);
    const channel = approvedDestinations(ctx).find(row => row.id === data.channel);
    const saved = state.daily?.find(row => row.movement.rail === data.rail && row.movement.key === data.key);
    const movement = saved?.movement ?? stagedRows(state).find(row => row.rail === data.rail && row.key === data.key);
    requireInput(movement && channel && (!movement.sourceAccount || channel.accountId === movement.sourceAccount),
      'Choose the approved PayBill linked to the account that received this payment.');
    const receiving = receivingChoices(ctx, state.config).find(row => row.id === channel.accountId);
    context.destination = { channelId: channel.id, label: channel.label, paybill: channel.paybill, accountLabel: receiving?.label };
  }
  const effect = isMembership
    ? await manageReviewer(db, id, subject, record, state, command, data)
    : await changeBook(state, { subject, role: record.role }, command, data, context);
  await checkPayoutKeys(db, state, command, effect);
  await checkMovementKeys(db, record, effect.state, command, data);
  const payload = effect.event ?? eventData(command, effect, data);
  const next = version + 1;
  const statements = [
    db.prepare(`insert into pilot_event
      (id, book_id, revision, actor, action, client_key, fingerprint, event_at, summary, file_name, file_contents, file_source, data_json)
      select ?, b.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        from pilot_book b ${bookAccessJoin}
        where b.id=? and b.version=? and ${hasBookAccess} and ${bookRole}=?`)
      .bind(eventId, next, subject, command, key, requestHash, at, effect.summary, effect.file?.name ?? null,
        effect.file?.contents ?? null, effect.file?.source ?? null, payload ? JSON.stringify(payload) : null,
        subject, id, version, subject, record.role),
    db.prepare(`update pilot_book set version=?, state_json=?
      where id=? and version=? and exists (select 1 from pilot_event where id=? and book_id=pilot_book.id and revision=?)`)
      .bind(next, JSON.stringify(effect.state), id, version, eventId, next),
  ];
  if (effect.alert?.documents.length) {
    statements.push(financeAlertWrite(db, record.propertyId, eventId, effect.alert.kind, effect.alert.documents, at));
  }
  if (isMembership) {
    statements.push(effect.removing
      ? db.prepare("delete from pilot_member where book_id=? and subject=? and role='reviewer' and exists (select 1 from pilot_event where id=?)").bind(id, effect.reviewer, eventId)
      : db.prepare("insert into pilot_member(book_id, subject, role) select ?,?,'reviewer' where exists (select 1 from pilot_event where id=?)").bind(id, effect.reviewer, eventId));
  }
  if (rollover) statements.push(...successorStatements(db, effect, record, eventId, subject, requestHash, at));
  try {
    const committed = await db.batch(statements);
    if (committed[1].meta.changes === 1) return getBook(db, rollover ? effect.state.successor.id : id, subject);
  } catch (failure) {
    const saved = await findSaved();
    if (saved) return replay(saved);
    throw failure;
  }
  const saved = await findSaved();
  if (saved) return replay(saved);
  if (rollover) {
    const current = JSON.parse((await bookRecord(db, id, subject)).state_json);
    if (current.successor) return getBook(db, current.successor.id, subject);
  }
  throw new PilotError(409, 'Someone updated this book or its access. Reload and review before retrying.');
}

export async function getFile(db, id, evidenceId, subject) {
  const file = await one(db, `
    select e.file_name as name, e.file_contents as contents from pilot_event e
      join pilot_book b on b.id=e.book_id ${bookAccessJoin}
      where e.book_id=? and e.id=? and ${hasBookAccess} and e.file_name is not null
  `, subject, id, evidenceId, subject);
  if (!file) throw new PilotError(404, 'This source file is unavailable.');
  return file;
}
