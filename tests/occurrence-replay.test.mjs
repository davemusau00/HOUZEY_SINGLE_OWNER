import test from 'node:test';import assert from 'node:assert/strict';import {reconcilePlan} from '../shared/occurrence-replay.mjs';
const c={id:'a',property:'p',tenancy:'t',unit:'u',period:'2026-12',kind:'rent',amount:100,due:'2026-12-05',issued:'2026-12-01',reference:'123#ABC12'};
test('rerun on another day preserves existing occurrence',()=>{const p=reconcilePlan({complete:true,charges:[{...c,issued:'2026-12-06',registerRevision:2}]},[c]);assert.equal(p.ready,true);assert.deepEqual(p.existing,['a']);assert.equal(p.newCharges.length,0);});
test('changed amount or destination requires explicit review',()=>{for(const changed of [{amount:101},{reference:'123#XYZ12'}]){const p=reconcilePlan({complete:true,charges:[{...c,...changed},{...c,id:'b'}]},[c]);assert.equal(p.ready,false);assert.equal(p.newCharges.length,0);}});
test('incomplete plan cannot issue a subset',()=>assert.equal(reconcilePlan({complete:false,charges:[c]},[]).newCharges.length,0));
test('duplicate IDs are rejected',()=>assert.equal(reconcilePlan({complete:true,charges:[c,c]},[]).ready,false));
