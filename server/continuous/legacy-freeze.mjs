// Cutover rehearsal only. SQLite copy of the original HOUZEY database, not the live runtime.
// A freeze intentionally remains in place if target staging fails. Resume the same manifest;
// never reopen the legacy writer after the target has accepted financial transactions.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { fingerprint } from './repository.mjs';
const require=(v,m)=>{if(!v)throw new Error(m);};
const prop=alias=>`coalesce(${alias}.property_id,json_extract(${alias}.state_json,'$.opening.rootId'),${alias}.id)`;
const hash=s=>createHash('sha256').update(s).digest('hex');
const safe=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=500;
const triggerSQL={
  hz_freeze_book_insert:`CREATE TRIGGER hz_freeze_book_insert BEFORE INSERT ON pilot_book WHEN EXISTS(SELECT 1 FROM houzey_rehearsal_freeze WHERE property=${prop('NEW')}) OR EXISTS(SELECT 1 FROM pilot_book b JOIN houzey_rehearsal_freeze f ON f.property=${prop('b')} WHERE b.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Legacy property frozen for rehearsal'); END`,
  hz_freeze_book_update:`CREATE TRIGGER hz_freeze_book_update BEFORE UPDATE ON pilot_book WHEN EXISTS(SELECT 1 FROM houzey_rehearsal_freeze WHERE property IN (${prop('OLD')},${prop('NEW')})) BEGIN SELECT RAISE(ABORT,'Legacy property frozen for rehearsal'); END`,
  hz_freeze_book_delete:`CREATE TRIGGER hz_freeze_book_delete BEFORE DELETE ON pilot_book WHEN EXISTS(SELECT 1 FROM houzey_rehearsal_freeze WHERE property=${prop('OLD')}) BEGIN SELECT RAISE(ABORT,'Legacy property frozen for rehearsal'); END`,
  hz_freeze_event_insert:`CREATE TRIGGER hz_freeze_event_insert BEFORE INSERT ON pilot_event WHEN EXISTS(SELECT 1 FROM pilot_book b JOIN houzey_rehearsal_freeze f ON f.property=${prop('b')} WHERE b.id=NEW.book_id) OR EXISTS(SELECT 1 FROM pilot_event e JOIN pilot_book b ON b.id=e.book_id JOIN houzey_rehearsal_freeze f ON f.property=${prop('b')} WHERE e.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Legacy property frozen for rehearsal'); END`,
  hz_freeze_event_update:`CREATE TRIGGER hz_freeze_event_update BEFORE UPDATE ON pilot_event WHEN EXISTS(SELECT 1 FROM pilot_book b JOIN houzey_rehearsal_freeze f ON f.property=${prop('b')} WHERE b.id IN (OLD.book_id,NEW.book_id)) BEGIN SELECT RAISE(ABORT,'Legacy property frozen for rehearsal'); END`,
  hz_freeze_event_delete:`CREATE TRIGGER hz_freeze_event_delete BEFORE DELETE ON pilot_event WHEN EXISTS(SELECT 1 FROM pilot_book b JOIN houzey_rehearsal_freeze f ON f.property=${prop('b')} WHERE b.id=OLD.book_id) BEGIN SELECT RAISE(ABORT,'Legacy property frozen for rehearsal'); END`,
  hz_freeze_marker_update:`CREATE TRIGGER hz_freeze_marker_update BEFORE UPDATE ON houzey_rehearsal_freeze BEGIN SELECT RAISE(ABORT,'Immutable rehearsal freeze'); END`,
  hz_freeze_marker_delete:`CREATE TRIGGER hz_freeze_marker_delete BEFORE DELETE ON houzey_rehearsal_freeze BEGIN SELECT RAISE(ABORT,'Immutable rehearsal freeze'); END`,
};
const norm=s=>s?.trim().replace(/\s+/g,' ').replace(/;$/,'');
export class LegacyFreeze {
 constructor(path){
  require(typeof path==='string'&&path.endsWith('.legacy-rehearsal.sqlite')&&statSync(path).isFile(),'Use an existing isolated .legacy-rehearsal.sqlite copy');
  this.db=new DatabaseSync(path);
  try{this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    const columns=this.db.prepare('PRAGMA table_info(pilot_book)').all().map(x=>x.name);
    require(['id','property_id','state_json','version'].every(k=>columns.includes(k)),'Unexpected legacy book schema');
    require(this.db.prepare('PRAGMA table_info(pilot_event)').all().some(x=>x.name==='book_id'),'Missing legacy event schema');
    this.db.exec('BEGIN IMMEDIATE');
    try{this.db.exec('CREATE TABLE IF NOT EXISTS houzey_rehearsal_freeze(property TEXT PRIMARY KEY, source_hash TEXT NOT NULL, snapshot TEXT NOT NULL, reviewer TEXT NOT NULL, frozen_at TEXT NOT NULL)');
      const hasFreeze=!!this.db.prepare('SELECT 1 FROM houzey_rehearsal_freeze LIMIT 1').get();
      for(const [name,sql] of Object.entries(triggerSQL)){const row=this.db.prepare('SELECT sql FROM sqlite_master WHERE type=\'trigger\' AND name=?').get(name);if(!row){require(!hasFreeze,'Missing freeze trigger on frozen source: '+name);this.db.exec(sql);}else require(norm(row.sql)===norm(sql),'Unexpected freeze trigger: '+name);}
      this.assertTriggers();this.db.exec('COMMIT');
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }catch(e){this.db.close();throw e;}
 }
 close(){this.db.close();}
 assertTriggers(){for(const [name,sql] of Object.entries(triggerSQL))require(norm(this.db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name)?.sql)===norm(sql),'Missing or altered freeze trigger: '+name);}
 snapshot(property){return this.db.prepare(`SELECT b.id,b.version,b.state_json FROM pilot_book b WHERE ${prop('b')}=? ORDER BY b.id`).all(property).map(row=>({id:row.id,version:row.version,sourceHash:hash(row.state_json)}));}
 marker(property){return this.db.prepare('SELECT * FROM houzey_rehearsal_freeze WHERE property=?').get(property);}
 verify(property,sourceHash){this.assertTriggers();const m=this.marker(property);require(m&&m.source_hash===sourceHash,'Matching legacy freeze required');require(fingerprint(this.snapshot(property))===fingerprint(JSON.parse(m.snapshot)),'Frozen legacy source changed');return m;}
 freeze({property,source,sourceHash,reviewer,at}){
  require(safe(property)&&safe(reviewer)&&typeof at==='string'&&Number.isFinite(Date.parse(at))&&source?.property===property&&sourceHash===fingerprint(source),'Invalid reviewed freeze manifest');
  require(Array.isArray(source.archive)&&source.archive.length>0&&new Set(source.archive.map(x=>x.id)).size===source.archive.length,'Incomplete source archive');
  this.db.exec('BEGIN IMMEDIATE');try{this.assertTriggers();const rows=this.snapshot(property);
    require(rows.length===source.archive.length&&rows.every(x=>source.archive.some(a=>a.id===x.id&&a.sourceHash===x.sourceHash)),'Legacy source changed since review');
    const old=this.marker(property);if(old){this.verify(property,sourceHash);this.db.exec('COMMIT');return false;}
    this.db.prepare('INSERT INTO houzey_rehearsal_freeze VALUES(?,?,?,?,?)').run(property,sourceHash,JSON.stringify(rows),reviewer,at);this.db.exec('COMMIT');return true;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
}
// Cross-file activation is deliberately fail-closed, not claimed to be an atomic production migration.
// Source is frozen first. Target stageOpening is transactional and replay safe. Any crash leaves the old writer blocked.
export function rehearseCutover(legacy,target,manifest,{reviewer,at}){
 require(manifest?.ready===true&&manifest.requiresIndependentReview===true&&manifest.sourceHash===fingerprint(manifest.source),'Reviewed ready manifest required');
 const {source,sourceHash,startPeriod}=manifest,property=source.property;
 require(typeof at==='string'&&/^20\d\d-\d\d-\d\d$/.test(at)&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString().slice(0,10)===at&&at>=startPeriod+'-01','Invalid cutover date');
 legacy.freeze({property,source,sourceHash,reviewer,at});
 legacy.verify(property,sourceHash);
 const staged=target.stageOpening({property,startPeriod,source,sourceHash,reviewer,at});
 assertFrozenAuthority(legacy,target,property);
 return {property,sourceHash,startPeriod,staged,status:'rehearsal-active',production:false};
}
export function assertFrozenAuthority(legacy,target,property){const a=target.authority(property);legacy.verify(property,a.source_hash);return a;}
