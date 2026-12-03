import { PilotError, requireInput, text } from './books/inputs.mjs';

function view(row) {
  return {
    id: row.id, revision: row.revision, status: row.status, title: row.title, body: row.body,
    updatedAt: row.updated_at, reviewNote: row.review_note,
    publication: row.published_at ? { title: row.published_title, body: row.published_body, at: row.published_at } : null,
  };
}

async function membership(db, book, subject) {
  const row = await db.prepare(`select m.role from pilot_member m join pilot_book b on b.id=m.book_id
    where b.id=? and m.subject=? and json_extract(b.state_json, '$.config.mode')='agency_managed'`)
    .bind(book, subject).first();
  requireInput(row, 'Procedures are unavailable for this property book.', 404);
  return row.role;
}

async function record(db, book, subject, id) {
  const row = await db.prepare(`select p.* from pilot_procedure p join pilot_member m on m.book_id=p.book_id
    where p.book_id=? and m.subject=? and p.id=?`).bind(book, subject, id).first();
  if (!row) throw new PilotError(404, 'This procedure is unavailable.');
  return row;
}

export async function listProcedures(db, book, subject) {
  await membership(db, book, subject);
  const { results } = await db.prepare(`select p.* from pilot_procedure p join pilot_member m on m.book_id=p.book_id
    where p.book_id=? and m.subject=? order by p.updated_at desc, p.id`).bind(book, subject).all();
  return results.map(view);
}

function content(input) {
  const title = text(input.title, 'a procedure title', 120);
  const body = typeof input.body === 'string' ? input.body.replace(/\r\n?/g, '\n').trim() : '';
  requireInput(body.length > 0 && body.length <= 6000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body), 'Enter procedure text up to 6,000 characters.');
  return { title, body };
}

export async function createProcedure(db, book, subject, input) {
  requireInput(await membership(db, book, subject) === 'owner', 'Only the agency operator creates a procedure draft.', 403);
  const { id } = input;
  requireInput(typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id), 'Specify a valid procedure ID.', 400);
  const { title, body } = content(input);
  const insert = await db.prepare(`insert into pilot_procedure(id, book_id, revision, status, title, body, updated_at)
    select ?, book_id, 0, 'draft', ?, ?, ? from pilot_member where book_id=? and subject=? and role='owner'
    on conflict(book_id, id) do nothing`).bind(id, title, body, new Date().toISOString(), book, subject).run();
  const saved = await record(db, book, subject, id);
  requireInput(insert.meta.changes || saved.revision === 0 && saved.title === title && saved.body === body,
    'This procedure draft already exists. Reload the procedures before retrying.', 409);
  return view(saved);
}

const actions = new Map([
  ['save', { role: 'owner', from: 'draft', to: 'draft' }],
  ['submit', { role: 'owner', from: 'draft', to: 'in_review' }],
  ['return', { role: 'reviewer', from: 'in_review', to: 'draft' }],
  ['publish', { role: 'reviewer', from: 'in_review', to: 'published' }],
  ['revise', { role: 'owner', from: 'published', to: 'draft' }],
]);

export async function updateProcedure(db, book, subject, id, input) {
  const role = await membership(db, book, subject);
  const { action, revision } = input;
  const transition = actions.get(action);
  requireInput(transition && Number.isSafeInteger(revision) && revision >= 0, 'Send a valid procedure action and revision.', 400);
  requireInput(role === transition.role, 'Your book role cannot perform this procedure action.', 403);
  const current = await record(db, book, subject, id);
  const changed = 'This procedure changed. Reload its current revision before continuing.';
  requireInput(current.revision === revision && current.status === transition.from, changed, 409);
  const { title, body } = action === 'save' ? content(input) : current;
  const now = new Date().toISOString();
  const note = action === 'return' ? text(input.note, 'a review note for the operator', 300) : action === 'save' ? current.review_note : null;
  const publishing = action === 'publish';
  const updated = await db.prepare(`update pilot_procedure set
      status=?, revision=revision+1, title=?, body=?, updated_at=?, review_note=?,
      published_title=?, published_body=?, published_at=?
    where book_id=? and id=? and revision=? and status=? and exists
      (select 1 from pilot_member m where m.book_id=pilot_procedure.book_id and m.subject=? and m.role=?)
    returning *`).bind(transition.to, title, body, now, note,
    publishing ? title : current.published_title, publishing ? body : current.published_body, publishing ? now : current.published_at,
    book, id, revision, transition.from, subject, role).first();
  requireInput(updated, changed, 409);
  return view(updated);
}
