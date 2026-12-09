import test from 'node:test';import assert from 'node:assert/strict';import {expectedRentOutlook} from '../shared/simple-outlook.mjs';
const context={data:{units:[{id:'a'},{id:'b'}]}};
const deps={start:'2026-12-01',next:'2027-01-01',applicableTerms:(_,u)=>u.id==='a'?[[{}]]:[],calculate:()=>({rent:1000000}),readingsFor:async()=>null};
test('lease outlook independent of book existence',async()=>assert.deepEqual(await expectedRentOutlook([context],deps),{expected:1000000,blocked:0,unknown:0,leases:1,complete:true}));
test('invalid billing input flagged incomplete, not zero',async()=>{const result=await expectedRentOutlook([context],{...deps,calculate:()=>{throw Object.assign(Error('missing reading'),{status:422})}});assert.equal(result.blocked,1);assert.equal(result.complete,false);});
test('unexpected errors propagate instead of hiding failure',async()=>await assert.rejects(expectedRentOutlook([context],{...deps,calculate:()=>{throw Error('bug')}}),/bug/));
test('unconfirmed occupancy and absent context are not complete',async()=>{assert.equal((await expectedRentOutlook([{data:{units:[{id:'b',census:{occupancy:'unknown'}}]}}],deps)).complete,false);assert.equal((await expectedRentOutlook([],deps)).complete,false);});
test('property without a registered house is incomplete',async()=>assert.equal((await expectedRentOutlook([{data:{units:[]}}],deps)).complete,false));
