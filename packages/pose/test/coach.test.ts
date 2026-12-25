import test from 'node:test';
import assert from 'node:assert/strict';
import { advice, week, type SetRecord } from '../src/coach.ts';

const now = new Date(2026, 11, 25, 9);
const set = (o: Partial<SetRecord> = {}): SetRecord => ({ at: now.getTime(), exercise: 'squat', goal: 10, reps: 10, clean: 10, faults: {}, ...o });

test('week marks trained days', () => {
  const w = week([set(), set({ at: new Date(2026, 11, 23, 23).getTime() }), set({ at: new Date(2026, 11, 1).getTime() })], now);
  assert.deepEqual(w.map((d) => d.done), [false, false, false, false, true, false, true]);
});
test('advice uses the last set of that exercise', () => {
  assert.match(advice([], 'squat'), /first squat/);
  assert.match(advice([set({ clean: 7, faults: { fast: 1, chest: 3 } })], 'squat'), /lift your chest/);
  assert.match(advice([set()], 'squat'), /Try 11 reps/);
  assert.match(advice([set({ reps: 6, clean: 6 })], 'squat'), /6 of 10/);
});
