// Consumes the output of inspect-simple-cutover.mjs from an isolated restore.
// Produces a review manifest only. Does not open a database or activate an authority.
import { readFileSync,writeFileSync } from 'node:fs';
import { prepareOpeningManifest } from '../server/continuous/opening-manifest.mjs';
const [input,property,output]=process.argv.slice(2);
if(!input||!property||!output)throw Error('Usage: node scripts/prepare-continuous-opening.mjs <inventory.json> <property-id> <new-manifest.json>');
const result=prepareOpeningManifest(JSON.parse(readFileSync(input,'utf8')),property);
writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(result.ready?'Rehearsal manifest prepared; independent review still required. No database writes.':'Manifest blocked; inspect the private review report. No database writes.');
if(!result.ready)process.exitCode=2;
