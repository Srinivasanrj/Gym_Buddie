import test from 'node:test';
import assert from 'node:assert/strict';
import { askLine, checkInPlan, CAUSES, fewerReps, hardDay, lightenSets, likelyCause, longRest, type PastSession, type PastSet } from '../src/index.ts';

const set = (reps: number, own: Partial<PastSet> = {}): PastSet => ({ setNo: 1, weightKg: 20, reps, repsLeft: 1, restSeconds: null, ...own });
const session = (sets: PastSet[], lightened = false): PastSession => ({ plannedSets: 2, repMin: 8, status: 'pending', lightened, sets });
const normal = Array.from({ length: 3 }, () => session([set(12), set(12, { setNo: 2, restSeconds: 90 })]));

test('about 25% fewer reps at the same weight is noticed', () => {
  assert.equal(fewerReps(set(9), normal), true);
  assert.equal(fewerReps(set(10), normal), false);
});
test('nothing is compared before 3 normal workouts', () => {
  assert.equal(fewerReps(set(2), normal.slice(0, 2)), false);
  assert.equal(fewerReps(set(2), [...normal.slice(0, 2), session([set(12)], true)]), false);
  assert.equal(longRest(600, normal.slice(0, 2)), false);
});
test('a heavier weight than usual is not a bad day, a lighter one still can be', () => {
  assert.equal(fewerReps(set(6, { weightKg: 25 }), normal), false);
  assert.equal(fewerReps(set(6, { weightKg: 15 }), normal), true);
});
test('stopping early on purpose is not a bad day', () => {
  assert.equal(fewerReps(set(6, { repsLeft: 4 }), normal), false);
  assert.equal(fewerReps(set(6, { repsLeft: null }), normal), true);
});
test('one rep fewer on short sets is not enough', () => {
  const short = Array.from({ length: 3 }, () => session([set(4)]));
  assert.equal(fewerReps(set(3), short), false);
  assert.equal(fewerReps(set(2), short), true);
});
test('exercises without weight and timed ones are compared too', () => {
  const plank = Array.from({ length: 3 }, () => session([set(40, { weightKg: null })]));
  assert.equal(fewerReps(set(28, { weightKg: null }), plank), true);
});
test('a long rest is both 1.75 times normal and a minute longer, and interruptions are ignored', () => {
  assert.deepEqual([149, 157, 158, 900, 901].map((r) => longRest(r, normal)), [false, false, true, true, false]);
  const short = Array.from({ length: 3 }, () => session([set(12, { restSeconds: 20 })]));
  assert.deepEqual([60, 80].map((r) => longRest(r, short)), [false, true]);
});
test('it takes two long rests, or one weak set', () => {
  const long = { set: set(12, { setNo: 2, restSeconds: 200 }), past: normal }, fine = { set: set(12), past: normal };
  assert.equal(hardDay([fine, long]), null);
  assert.deepEqual(hardDay([fine, long, long]), { noticed: 'rest', value: 200, usual: 90 });
  assert.deepEqual(hardDay([fine, { set: set(8), past: normal }]), { noticed: 'reps', value: 8, usual: 12 });
  assert.equal(hardDay([]), null);
});
test('a cause is only suggested after 3 of the same answer, and never pain', () => {
  assert.equal(likelyCause(['sleep', 'sleep', 'food', 'fine']), null);
  assert.equal(likelyCause(['sleep', 'food', 'sleep', 'sleep']), 'sleep');
  assert.equal(likelyCause(['pain', 'pain', 'pain', 'other', 'other', 'other', 'fine', 'fine', 'fine']), null);
});
test('the coach asks and never states a cause as fact', () => {
  for (const c of [null, ...CAUSES.map((x) => x.id)]) { assert.match(askLine(c), /\?$/); assert.ok(askLine(c).split(' ').length < 40); }
  for (const c of [...CAUSES.map((x) => x.id), 'fine'] as const) assert.ok(`${checkInPlan(c).plan} ${checkInPlan(c).why}`.split(' ').length < 40);
});
test('lightening never removes finished sets', () => {
  assert.deepEqual([lightenSets(3, 0), lightenSets(3, 3), lightenSets(1, 0), lightenSets(2, 1)], [2, 3, 1, 1]);
});
