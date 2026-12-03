import { requireInput, text } from '../books/inputs.mjs';
import { all, one } from '../db/queries.mjs';
import { visibleRepair } from './access.mjs';
import { expenseRequests } from './expense-requests.mjs';
import { operationWrite } from './write.mjs';

const limit = 700 * 1024;

function canRead(ctx, kind, id) {
  if (kind === 'repair') return ctx.data.repairs.some(row => row.id === id && visibleRepair(ctx, row));
  if (kind === 'spending') return expenseRequests(ctx).some(row => row.id === id);
  return kind === 'expense' && ['operator', 'manager', 'finance'].includes(ctx.member.role) && ctx.data.expenses.some(row => row.id === id);
}

async function decodeEvidence(input, kind) {
  requireInput(typeof input.contents === 'string' && input.contents.length <= Math.ceil(limit / 3) * 4,
    'Choose a file up to 700 KB.', 413);
  let bytes;
  try { bytes = Uint8Array.from(atob(input.contents), character => character.charCodeAt(0)); }
  catch { requireInput(false, 'This file could not be decoded.'); }
  requireInput(bytes.length > 0 && bytes.length <= limit, 'Choose a non-empty file up to 700 KB.');
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte);
  const jpeg = [255, 216, 255].every((byte, i) => bytes[i] === byte) && bytes.at(-2) === 255 && bytes.at(-1) === 217;
  const pdf = new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';
  const type = png ? 'image/png' : jpeg ? 'image/jpeg' : pdf && kind !== 'repair' ? 'application/pdf' : null;
  requireInput(type && type === input.type, kind === 'repair' ? 'Choose a PNG or JPEG repair photo.' : 'Choose a PNG, JPEG or PDF evidence file.', 415);
  const name = text(input.name, 'the evidence filename', 120);
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' }[type];
  const safeName = (name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 92) || 'evidence') + '.' + extension;
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
  return { type, name: safeName, size: bytes.length, hash };
}

export async function attachedEvidence(db, ctx) {
  if (['owner', 'delegate'].includes(ctx.member.role)) return [];
  const list = await all(db, 'select id,kind,record_id as recordId,filename,size_bytes as size,added_at as at from erp_record_file where property_id=? order by added_at desc', ctx.id);
  return list.filter(row => canRead(ctx, row.kind, row.recordId));
}

export async function attachEvidence(db, ctx, input, at) {
  const { kind, recordId } = input;
  requireInput(canRead(ctx, kind, recordId), 'This evidence record is unavailable.', 404);
  const file = await decodeEvidence(input, kind);
  const prior = await one(db, 'select id from erp_record_file where property_id=? and kind=? and record_id=? and content_hash=?', ctx.id, kind, recordId, file.hash);
  if (prior) return { summary: 'This evidence is already attached', target: recordId };
  const count = await one(db, 'select count(*) as files from erp_record_file where property_id=? and kind=? and record_id=?', ctx.id, kind, recordId);
  requireInput(count.files < 6, 'A record can hold up to six evidence files.', 409);
  const write = operationWrite(db, ctx, 'insert into erp_record_file(id,property_id,kind,record_id,filename,content_type,size_bytes,content_hash,contents_base64,added_by,added_at) select ?,?,?,?,?,?,?,?,?,?,? where ',
    [crypto.randomUUID(), ctx.id, kind, recordId, file.name, file.type, file.size, file.hash, input.contents, ctx.member.subject, at]);
  return { summary: 'Evidence attached', target: recordId, writes: [write] };
}

export async function readEvidence(db, ctx, id) {
  const file = await one(db, 'select kind, record_id, filename, content_type, contents_base64 from erp_record_file where property_id=? and id=?', ctx.id, id);
  requireInput(file && canRead(ctx, file.kind, file.record_id), 'This evidence file is unavailable.', 404);
  return { name: file.filename, bytes: Uint8Array.from(atob(file.contents_base64), character => character.charCodeAt(0)) };
}
