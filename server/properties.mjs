import { digest } from './books/commands.mjs';
import { PilotError, propertySettings, requireInput } from './books/inputs.mjs';
import { bookSummary, issuedRegister, readableBooks } from './books/repository.mjs';
import { all, bookPropertyId, one } from './db/queries.mjs';

function describe(id, record, books) {
  const latest = books[0];
  return {
    id, version: record?.version ?? null,
    role: record ? 'owner' : latest.role,
    config: record ? JSON.parse(record.settings_json) : propertySettings(latest.config),
    bookCount: books.length, latestPeriod: latest?.config.period ?? null,
  };
}

export async function listProperties(db, subject) {
  const [records, books] = await Promise.all([
    all(db, 'select id, version, settings_json from erp_property where owner_subject=?', subject),
    readableBooks(db, subject),
  ]);
  const owned = new Map(records.map(record => [record.id, record]));
  const grouped = new Map(records.map(record => [record.id, []]));
  for (const book of books) {
    if (!grouped.has(book.propertyId)) grouped.set(book.propertyId, []);
    grouped.get(book.propertyId).push(book);
  }
  return [...grouped].map(([id, group]) => describe(id, owned.get(id), group))
    .sort((a, b) => a.config.property.localeCompare(b.config.property) || a.id.localeCompare(b.id));
}

export async function getProperty(db, id, subject) {
  const [record, books] = await Promise.all([
    one(db, 'select version, settings_json from erp_property where id=? and owner_subject=?', id, subject),
    readableBooks(db, subject, id),
  ]);
  requireInput(record || books.length, 'This property is unavailable.', 404);
  const issued = books.find(book => ['issued', 'review', 'closed'].includes(book.stage));
  const rentRoll = issued ? await issuedRegister(db, issued.id, subject) : null;
  return {
    ...describe(id, record, books),
    books: books.map(bookSummary),
    register: rentRoll ? {
      bookId: issued.id, period: issued.config.period, file: { id: rentRoll.id, name: rentRoll.name, source: rentRoll.source },
      units: rentRoll.rows.map(({ id, code, block, status, tenancy, reference, name, leaseStart, leaseEnd, rent, water, deposit }) =>
        ({ id, code, block, status, tenancy, reference, name, leaseStart, leaseEnd, rent, water, deposit })),
    } : null,
  };
}

export async function createProperty(db, subject, input, key) {
  const config = propertySettings(input, { allowMissingAccounts: true });
  const serialized = JSON.stringify(config);
  const hash = await digest(serialized);
  const id = crypto.randomUUID();
  await db.prepare(`insert into erp_property(id, owner_subject, created_at, settings_json, client_key, fingerprint)
    values(?,?,?,?,?,?) on conflict(owner_subject, client_key) do nothing`)
    .bind(id, subject, new Date().toISOString(), serialized, key, hash).run();
  const saved = await one(db, 'select id, fingerprint from erp_property where owner_subject=? and client_key=?', subject, key);
  requireInput(saved.fingerprint === hash, 'This request key belongs to another property.', 409);
  return getProperty(db, saved.id, subject);
}

export async function updateProperty(db, id, subject, body) {
  requireInput(Number.isSafeInteger(body.version) && body.version >= 0, 'Include the property version you reviewed.', 400);
  const config = propertySettings(body.input, { allowMissingAccounts: true });
  const result = await db.prepare(`update erp_property set settings_json=?, version=version+1
    where id=? and owner_subject=? and version=?
      and not exists (select 1 from pilot_book b where ${bookPropertyId}=erp_property.id)`)
    .bind(JSON.stringify(config), id, subject, body.version).run();
  if (result.meta.changes === 0) {
    const property = await getProperty(db, id, subject);
    requireInput(property.role === 'owner', 'Only the property operator can update setup.', 403);
    throw new PilotError(409, 'The property changed or its first book is open. Refresh to review its setup.');
  }
  return getProperty(db, id, subject);
}
