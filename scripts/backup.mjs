import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { linkSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const magic = Buffer.from('HOUZEY-SQLITE-01');
const saltSize = 16;
const nonceSize = 12;
const tagSize = 16;
const headerSize = magic.length + saltSize + nonceSize;
const sizeLimit = 256 * 1024 * 1024;

function readBounded(file, limit) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > limit) throw new Error('Choose a regular snapshot below 256 MB.');
  return readFileSync(file);
}

function authenticatedPayload(passphrase, header, payload, tag) {
  const salt = header.subarray(magic.length, magic.length + saltSize);
  const nonce = header.subarray(magic.length + saltSize);
  const key = scryptSync(passphrase, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 });
  try {
    const cipher = tag ? createDecipheriv('aes-256-gcm', key, nonce) : createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(header);
    if (tag) cipher.setAuthTag(tag);
    const body = Buffer.concat([cipher.update(payload), cipher.final()]);
    return tag ? body : Buffer.concat([header, body, cipher.getAuthTag()]);
  } finally { key.fill(0); }
}

function usingDatabase(filename, run) {
  const db = new DatabaseSync(filename, { readOnly: true });
  try { return run(db); }
  finally { db.close(); }
}

function verifySnapshot(filename) {
  usingDatabase(filename, db => {
    const result = db.prepare('PRAGMA quick_check').all();
    const bookTable = db.prepare("select name from sqlite_schema where name='pilot_book'").get();
    if (!bookTable || result.length !== 1 || result[0].quick_check !== 'ok' || db.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('The snapshot did not pass the HOUZEY database checks.');
    }
  });
}

function invalidateRestoredSessions(filename) {
  const db = new DatabaseSync(filename);
  try {
    if (db.prepare("select name from sqlite_schema where name='erp_login_session'").get()) {
      const hasPush = db.prepare("select name from sqlite_schema where name='erp_push_subscription'").get();
      db.exec(`BEGIN IMMEDIATE;
        delete from erp_login_session;
        update erp_login_recovery set status='expired',token_hash=null where status in ('requested','issued');
        ${hasPush ? 'delete from erp_push_job; delete from erp_push_subscription;' : ''}
        COMMIT;`);
    }
  } finally { db.close(); }
}

function run() {
  const [action, from, to] = process.argv.slice(2);
  if (!['create', 'restore'].includes(action) || !from || !to || resolve(from) === resolve(to)) {
    throw new Error('Use node scripts/backup.mjs create <database> <archive> or restore <archive> <new-database>.');
  }
  const passphrase = readFileSync(process.env.HOUZEY_BACKUP_KEY_FILE || 0, 'utf8').trim();
  if (Buffer.byteLength(passphrase) < 16) throw new Error('Supply an archive passphrase of at least 16 bytes.');
  const folder = mkdtempSync(join(dirname(resolve(to)), '.houzey-backup-'));
  const snapshot = join(folder, 'snapshot.sqlite');
  const archive = join(folder, 'snapshot.houzey');
  try {
    if (action === 'create') {
      usingDatabase(from, db => db.prepare('VACUUM INTO ?').run(snapshot));
      verifySnapshot(snapshot);
      const header = Buffer.concat([magic, randomBytes(saltSize), randomBytes(nonceSize)]);
      writeFileSync(archive, authenticatedPayload(passphrase, header, readBounded(snapshot, sizeLimit)), { mode: 0o600 });
      linkSync(archive, to);
      console.log('Encrypted database snapshot created.');
    } else {
      const data = readBounded(from, sizeLimit + headerSize + tagSize);
      if (data.length <= headerSize + tagSize || !data.subarray(0, magic.length).equals(magic)) throw new Error('Invalid HOUZEY snapshot format.');
      const payload = authenticatedPayload(passphrase, data.subarray(0, headerSize), data.subarray(headerSize, -tagSize), data.subarray(-tagSize));
      writeFileSync(snapshot, payload, { mode: 0o600 });
      verifySnapshot(snapshot);
      invalidateRestoredSessions(snapshot);
      linkSync(snapshot, to);
      console.log('Database verified and restored to a new file.');
    }
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

try { run(); }
catch (error) {
  console.error(error.code === 'EEXIST' ? 'The destination already exists. Choose a new path.' : error.message);
  process.exitCode = 1;
}
