import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { openLocalDatabase } from '../server/db/sqlite.mjs';

test('encrypted SQLite backups capture committed WAL records and restore only to a verified new file', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'houzey-backup-test-'));
  const original = join(folder, 'local.sqlite');
  const archive = join(folder, 'local.houzey');
  const restored = join(folder, 'restored.sqlite');
  const keyPath = join(folder, 'test-key.txt');
  const passphrase = 'test only fixture archive passphrase';
  writeFileSync(keyPath, passphrase, { mode: 0o600 });
  const run = (action, from, to) => spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url)), action, from, to],
    { env: { ...process.env, HOUZEY_BACKUP_KEY_FILE: keyPath }, encoding: 'utf8' });
  const db = openLocalDatabase(original);
  try {
    const row = 'A committed fixture property';
    db.prepare('insert into erp_property(id,owner_subject,created_at,settings_json) values(?,?,?,?)').bind('BACKUP', 'local-operator', '2026-06-01', JSON.stringify({ property: row })).run();
    db.prepare("insert into erp_login_account(subject,workspace_subject,phone,name,authority,status,verifier,created_at,last_change) values('owner','owner','+254700000001','Fixture owner','owner','active','fixture','2026-06-01','fixture')").run();
    db.prepare("insert into erp_login_session(token_hash,subject,auth_version,created_at,expires_at) values('fixture-session','owner',0,'2026-06-01','2028-01-01')").run();
    db.prepare("insert into erp_login_recovery(id,subject,kind,status,requested_at,expires_at,token_hash) values('fixture-reset','owner','reset','issued','2026-06-01','2028-01-01','fixture-link')").run();
    const created = run('create', original, archive);
    assert.equal(created.status, 0, created.stderr);
    assert.equal(readFileSync(archive).includes(Buffer.from(row)), false);
    writeFileSync(keyPath, 'different fixture passphrase');
    assert.equal(run('restore', archive, restored).status, 1);
    assert.equal(existsSync(restored), false);
    writeFileSync(keyPath, passphrase);
    const restoredResult = run('restore', archive, restored);
    assert.equal(restoredResult.status, 0, restoredResult.stderr);
    assert.match(run('restore', archive, restored).stderr, /destination already exists/i);
    const check = openLocalDatabase(restored);
    try {
      const data = await check.prepare('select settings_json from erp_property where id=?').bind('BACKUP').first();
      assert.equal(JSON.parse(data.settings_json).property, row);
      assert.equal((await check.prepare('select count(*) as count from erp_login_session').first()).count, 0);
      assert.equal((await check.prepare('select status from erp_login_recovery').first()).status, 'expired');
      assert.equal((await db.prepare('select count(*) as count from erp_login_session').first()).count, 1);
    } finally { check.close(); }
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});
