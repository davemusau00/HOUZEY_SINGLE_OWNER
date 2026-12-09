// Isolated copy only. The source copy remains frozen after activation or a failed target stage.
// Never execute against a production file, a symlink to production, or an active application database.
import { readFileSync,realpathSync,lstatSync,existsSync } from 'node:fs';
import { LegacyFreeze,rehearseCutover } from '../server/continuous/legacy-freeze.mjs';
import { ContinuousRepository } from '../server/continuous/repository.mjs';
const [source,target,manifestFile,reviewer,at,confirmation]=process.argv.slice(2);
if(!source||!target||!manifestFile||!reviewer||!at||confirmation!=='--confirm-isolated-copy'||!source.endsWith('.legacy-rehearsal.sqlite')||!target.endsWith('.continuous-rehearsal.sqlite'))throw Error('Usage: node scripts/rehearse-continuous-cutover.mjs <isolated.legacy-rehearsal.sqlite> <target.continuous-rehearsal.sqlite> <reviewed-manifest.json> <reviewer> <YYYY-MM-DD> --confirm-isolated-copy');
if(!lstatSync(source).isFile()||lstatSync(source).nlink!==1)throw Error('Source must be a regular, unlinked isolated copy');
if(existsSync(target)&&(!lstatSync(target).isFile()||lstatSync(target).nlink!==1||!realpathSync(target).endsWith('.continuous-rehearsal.sqlite')))throw Error('Invalid target rehearsal file');
// Verify resolved source filename and target lineage; operator must also verify no live hard link.
if(!realpathSync(source).endsWith('.legacy-rehearsal.sqlite'))throw Error('Source symlink or path does not resolve to isolated rehearsal copy');
const manifest=JSON.parse(readFileSync(manifestFile,'utf8'));
let legacy,targetRepo;
try{legacy=new LegacyFreeze(source);targetRepo=new ContinuousRepository(target);const result=rehearseCutover(legacy,targetRepo,manifest,{reviewer,at});console.log(JSON.stringify({status:result.status,staged:result.staged,startPeriod:result.startPeriod,sourceHash:result.sourceHash,production:false},null,2));}
finally{targetRepo?.close();legacy?.close();}
