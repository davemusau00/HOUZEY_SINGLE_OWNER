import test from 'node:test';
import assert from 'node:assert/strict';
import {simpleRentProjection, filterRentRows, rentStatus} from '../shared/simple-rent.mjs';
const period='2026-12';
const bill=(id,rent,paid=0,adjusted=rent)=>({id,code:id,rent,proof:{id,rent:adjusted,rentPaid:paid},due:'2026-12-05',tenancy:'T-'+id,water:2000});
function book(id,propertyId,bills){return {id,propertyId,state:{config:{period,property:propertyId},issued:{bills:bills.map(({proof,...b})=>b)},proof:{bills:bills.map(b=>b.proof)}}};}
function project(selected,propertyIds=['A'],reviewFor){return simpleRentProjection({period,selected,propertyIds,proofFor:s=>s.proof,reviewFor});}
test('verified rent-only projection excludes utility, credit, deposits and older arrears',()=>{
 const b=book('B','A',[bill('1',100000,100000),bill('2',100000,50000),bill('3',100000)]); b.state.proof.bills.push({id:'older',rent:99999,rentPaid:99999});
 const m=project([b]);assert.equal(m.complete,true);assert.equal(m.issued,300000);assert.equal(m.charged,300000);assert.equal(m.applied,150000);assert.equal(m.outstanding,150000);assert.deepEqual(m.rows.map(r=>r.state),['paid','partial','unpaid']);
});
test('approved adjustment not presented as payment or debt',()=>{const m=project([book('B','A',[bill('1',100000,20000,20000),bill('2',100000,0,0)])]);assert.equal(m.issued,200000);assert.equal(m.charged,20000);assert.equal(m.applied,20000);assert.equal(m.outstanding,0);assert.equal(m.rows[1].state,'adjusted');});
test('missing property book makes portfolio incomplete rather than zero',()=>{const m=project([book('B','A',[bill('1',100000)])],['A','B']);assert.equal(m.complete,false);assert.deepEqual(m.missingPropertyIds,['B']);});
test('issued but missing proof is incomplete',()=>{let b=book('B','A',[bill('1',100000)]);delete b.state.proof;assert.equal(project([b]).complete,false);});
test('empty scope is not financial availability',()=>assert.equal(project([],[]).complete,false));
test('invalid proof amounts block complete aggregate',()=>{const m=project([book('B','A',[bill('1',100000,100001)])]);assert.equal(m.complete,false);assert.equal(m.rows.length,0);});
test('duplicate issued record makes scope incomplete',()=>{const m=project([book('B','A',[bill('1',100000),bill('1',100000)])]);assert.equal(m.complete,false);});
test('outside property scope does not project bill detail',()=>{const m=project([book('B','B',[bill('secret',100000)]),book('A','A',[bill('visible',100000)])]);assert.equal(m.complete,true);assert.deepEqual(m.rows.map(r=>r.id),['visible']);});
test('review flags do not alter verified outstanding amount',()=>{const m=project([book('B','A',[bill('1',100000,50000)])],['A'],()=>true);assert.equal(m.rows[0].review,true);assert.equal(m.outstanding,50000);});
test('unpaid filter includes part-paid; overdue distinct from due today',()=>{const m=project([book('B','A',[bill('1',100000,100000),bill('2',100000,50000),bill('3',100000)])]);assert.equal(filterRentRows(m.rows,'Unpaid','','2026-12-05').length,2);assert.equal(filterRentRows(m.rows,'Overdue','','2026-12-05').length,0);assert.equal(filterRentRows(m.rows,'Overdue','','2026-12-06').length,2);assert.equal(filterRentRows(m.rows,'Paid','1','2026-12-06').length,1);});
test('malformed date is not classified overdue',()=>assert.equal(rentStatus({due:'2026-02-30',outstanding:1},'2026-12-05').overdue,false));
test('rent row retains scoped tenancy ID for payment evidence form',()=>assert.equal(project([book('B','A',[bill('12',100000)])]).rows[0].tenancyId,'T-12'));
