import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDay, dueState, paymentProgress, groupDueRows, rowsInDueBucket } from '../shared/due-intelligence.mjs';
const asOf = '2026-12-03';
test('calendar dates are validated, timezone-independent and handle leap days', () => {
  assert.equal(calendarDay('2026-02-30'), null); assert.equal(calendarDay('2026-12-03T00:00:00Z'), null);
  assert.equal(calendarDay('2024-03-01') - calendarDay('2024-02-29'), 1);
});
test('all urgency boundaries retain date-only semantics', () => {
  const fixtures = [['2026-12-11','future',8],['2026-12-10','approaching',7],['2026-12-08','approaching',5],['2026-12-07','approaching',4],['2026-12-06','soon',3],['2026-12-04','soon',1],[asOf,'today',0],['2026-12-02','late1',-1],['2026-11-29','late1',-4],['2026-11-26','late1',-7],['2026-11-25','late2',-8],['2026-11-03','late2',-30],['2026-11-02','late3',-31]];
  for (const [due,id,days] of fixtures) assert.deepEqual(dueState({due,asOf,balance:500}), {id,days,elapsed:null});
});
test('settled, stale and unavailable are not classified as arrears', () => {
  assert.equal(dueState({due:'2026-01-01',asOf,balance:0}).id,'settled');
  assert.equal(dueState({due:'2026-01-01',asOf,balance:500,stale:true}).id,'unknown');
  assert.equal(dueState({due:null,asOf,balance:null}).id,'unknown');
});
test('time progress uses actual issue date; payment progress is separate', () => {
  assert.equal(dueState({due:'2026-12-08',issued:'2026-11-28',asOf,balance:500}).elapsed,.5);
  assert.equal(dueState({due:'2026-12-01',issued:'2026-11-28',asOf,balance:500}).elapsed,1);
  assert.equal(dueState({due:asOf,issued:asOf,asOf,balance:500}).elapsed,null);
  assert.equal(dueState({due:'2026-12-02',issued:asOf,asOf,balance:500}).elapsed,null);
  assert.equal(dueState({due:'2026-12-08',issued:null,asOf,balance:500}).elapsed,null);
  assert.equal(paymentProgress(1500000,1000000),2/3); assert.equal(paymentProgress(0,0),null); assert.equal(paymentProgress(1500000,null),null);
});
test('report grouping reconciles balances, excludes zero and invalid values, counts bills not tenants', () => {
  const result=groupDueRows([{due:'2026-12-08',amount:500000,disputed:0},{due:'2026-12-01',amount:1500000,disputed:400000},{due:asOf,amount:0},{due:null,amount:100},{due:asOf,amount:null}],asOf);
  assert.equal(result.total,2000100); assert.equal(result.count,3); assert.equal(result.unavailable,1);
  assert.equal(result.groups.find(x=>x.id==='late1').disputed,400000); assert.equal(result.groups.find(x=>x.id==='unknown').amount,100);
  const empty = groupDueRows([], asOf);
  assert.equal(empty.unavailable, 0); assert.equal(empty.total, 0); assert.equal(empty.count, 0);
});
test('bucket drill-down selects only its valid outstanding rows and reconciles count and amount', () => {
  const rows = [
    { id: 'upcoming', due: '2026-12-08', amount: 500000 },
    { id: 'late', due: '2026-12-01', amount: 1500000, disputed: 400000 },
    { id: 'unknown-date', due: null, amount: 100 },
    { id: 'settled', due: asOf, amount: 0 },
    { id: 'invalid', due: asOf, amount: null },
  ];
  const summary = groupDueRows(rows, asOf);
  for (const bucket of summary.groups) {
    const selected = rowsInDueBucket(rows, asOf, bucket.id);
    assert.equal(selected.length, bucket.count, bucket.id);
    assert.equal(selected.reduce((sum, row) => sum + row.amount, 0), bucket.amount, bucket.id);
  }
  assert.deepEqual(rowsInDueBucket(rows, asOf, 'late1').map(row => row.id), ['late']);
  assert.deepEqual(rowsInDueBucket(rows, asOf, 'invalid-bucket'), []);
});
