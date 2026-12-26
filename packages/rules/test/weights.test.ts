import test from 'node:test';
import assert from 'node:assert/strict';
import { lighterWeight, showWeight, suggestWeight, toKg, type PastSession, type Units } from '../src/index.ts';

const plan = { sets: 2, repMin: 8, repMax: 12 };
const past = (weightKg: number, reps: number[], repsLeft: number | null = 2, own: Partial<PastSession> = {}): PastSession =>
  ({ plannedSets: 2, repMin: 8, status: 'pending', lightened: false, sets: reps.map((r, i) => ({ setNo: i + 1, weightKg, reps: r, repsLeft, restSeconds: 90 })), ...own });
const next = (list: PastSession[], step = 2.5, units: Units = 'kg', p = plan) => {
  const s = suggestWeight(list, p, step, units);
  return { ...s, weight: s.weightKg === null ? null : showWeight(s.weightKg, units) };
};

test('the first time has no weight, only advice', () => {
  assert.deepEqual([next([]).weight, next([]).change], [null, 'first']);
});
test('weight goes up by one step only when every set hits the top with reps to spare', () => {
  assert.deepEqual([next([past(20, [12, 12])]).weight, next([past(20, [12, 12])]).change], [22.5, 'up']);
  for (const [why, s] of Object.entries({
    'one set short': past(20, [12, 11]), 'nothing left': past(20, [12, 12], 0), 'ended early': past(20, [12]),
  })) assert.deepEqual([next([s]).weight, next([s]).change], [20, 'same'], why);
});
test('one hard set in the middle also blocks an increase', () => {
  const s = past(20, [12, 12]); s.sets[0].repsLeft = 0;
  assert.equal(next([s]).change, 'same');
});
test('a lighter first set blocks an increase', () => {
  const s = past(20, [12, 12]); s.sets[0].weightKg = 10;
  assert.deepEqual([next([s]).weight, next([s]).change], [20, 'same']);
});
test('a jump above 20% needs three full workouts in a row first', () => {
  const full = past(5, [12, 12]), build = next([full]);
  assert.deepEqual([build.weight, build.change, build.repMax], [5, 'build', 12], 'the reps never go above the plan');
  assert.equal(next([full, full]).change, 'build');
  assert.deepEqual([next([full, full, full]).weight, next([full, full, full]).change], [7.5, 'up']);
  assert.equal(next([full, past(5, [12, 11]), full, full]).change, 'build', 'not in a row');
  assert.equal(next([full, full, past(2.5, [12, 12])]).change, 'build', 'not all at this weight');
  assert.equal(next([past(5, [12, 12])], 1).weight, 6, 'exactly 20% with a smaller step is allowed');
  assert.equal(next([past(12.5, [12, 12])]).weight, 15, 'exactly 20% is allowed');
});
test('one failed workout keeps the weight, two in a row lower it by 5 to 10%', () => {
  assert.equal(next([past(40, [8, 7])]).change, 'same');
  const down = next([past(40, [7, 6]), past(40, [8, 6])]);
  assert.deepEqual([down.weight, down.change], [37.5, 'down']);
  assert.equal(next([past(100, [7, 6]), past(100, [8, 6])]).weight, 95);
});
test('two failures at different weights do not lower it again', () => {
  assert.equal(next([past(37.5, [7, 6]), past(40, [7, 6])]).change, 'same');
});
test('when no weight is 5 to 10% lower, the weight stays and the work shrinks', () => {
  const s = next([past(10, [7, 6]), past(10, [7, 6])]);
  assert.deepEqual([s.weight, s.change, s.sets], [10, 'easier', 1]);
  const one = next([past(10, [7]), past(10, [7])], 2.5, 'kg', { ...plan, sets: 1 });
  assert.deepEqual([one.weight, one.sets, one.repMin, one.repMax], [10, 1, 6, 10]);
});
test('pain or an unsafe set always means lighter next time, never heavier', () => {
  for (const status of ['pain', 'unsafe'] as const) {
    assert.deepEqual([next([past(20, [12, 12], 2, { status })]).weight, next([past(20, [12, 12], 2, { status })]).change], [17.5, 'down']);
    assert.equal(next([past(20, [], 2, { status }), past(20, [12, 12])]).weight, 17.5, 'stopped before the first set');
    assert.equal(next([past(20, [12, 12], 2, { status, lightened: true })]).change, 'down');
    assert.equal(next([past(2.5, [12, 12], 2, { status })]).change, 'easier');
  }
});
test('hard days do not count for or against', () => {
  const hard = past(15, [4, 4], 0, { lightened: true });
  assert.deepEqual([next([hard, past(20, [12, 12])]).weight, next([hard, hard, past(20, [10, 10])]).weight], [22.5, 20]);
  assert.equal(next([hard]).change, 'same');
});
test('pounds use pound steps with no drift', () => {
  let kg = toKg(50, 'lb');
  for (let i = 1; i <= 20; i++) { kg = suggestWeight([past(kg, [12, 12])], plan, 5, 'lb').weightKg!; assert.equal(showWeight(kg, 'lb'), 50 + i * 5); }
});
test('for every history, weight never rises more than one step and there is always a reason', () => {
  let checked = 0;
  for (const w of [1, 2.5, 5, 7.5, 12.5, 20, 40, 100]) for (const step of [1, 2, 2.5, 5]) for (const a of [3, 7, 8, 12, 25]) for (const b of [3, 8, 12, 25])
    for (const left of [null, 0, 1, 4]) for (const status of ['pending', 'skipped', 'pain', 'unsafe'] as const) for (const prev of [3, 12]) {
      checked++;
      const s = next([past(w, [a, b], left, { status }), past(w, [prev, prev])], step);
      const label = JSON.stringify({ w, step, a, b, left, status, prev, s });
      assert.ok(s.weight! > 0 && s.weight! <= w + step + 0.001, label);
      if (s.weight! > w) assert.ok(a >= 12 && b >= 12 && (left === null || left >= 1) && status !== 'pain' && status !== 'unsafe' && (step <= w * 0.2 + 0.001 || (a >= 25 && b >= 25)), label);
      if (s.change === 'down' && status !== 'pain' && status !== 'unsafe') assert.ok(s.weight! >= w * 0.9 - 0.01 && s.weight! <= w * 0.95 + 0.01, label);
      assert.ok(s.sets >= 1 && s.repMin >= 1 && s.repMax >= s.repMin, label);
      assert.ok(s.reason.length > 0 && s.reason.split(/\s+/).length < 40, label);
    }
  assert.equal(checked, 8 * 4 * 5 * 4 * 4 * 4 * 2);
});
test('a lighter weight is lighter, but never zero', () => {
  assert.equal(lighterWeight(20, 2.5, 'kg'), 17.5);
  assert.equal(lighterWeight(100, 2.5, 'kg'), 90);
  assert.equal(lighterWeight(2.5, 2.5, 'kg'), 2.5);
});

test('weight goes up on reps alone, because the app no longer asks how many were left', () => {
  const up = next([past(20, [12, 12], null)]);
  assert.equal(up.change, 'up');
  assert.doesNotMatch(up.reason!, /to spare/, 'it never claims something the user did not say');
});
