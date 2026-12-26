import test from 'node:test';
import assert from 'node:assert/strict';
import { bestRep, bestWorkout, clipIsOld, setOrder } from '../src/reel.ts';

test('the best rep has the fullest movement, at the pace of the set', () => {
  const rep = (size: number, seconds = 3) => ({ at: 0, size, seconds });
  assert.equal(bestRep([]), null);
  assert.equal(bestRep([rep(1.1), rep(1.5), rep(1.2)]), 1);
  // Both are about as full. The rushed one is not chosen.
  assert.equal(bestRep([rep(1.2), rep(1.5, 1), rep(1.47, 3), rep(1.1)]), 2);
});
test('the best workout has records first, then weight, then reps', () => {
  const w = (id: string, records: number, kg: number, reps: number, at = 0) => ({ id, records, kg, reps, at });
  assert.equal(bestWorkout([]), null);
  assert.equal(bestWorkout([w('none', 0, 0, 0)]), null);
  assert.equal(bestWorkout([w('heavy', 0, 3000, 90), w('record', 1, 900, 40)])!.id, 'record');
  assert.equal(bestWorkout([w('light', 0, 900, 99), w('heavy', 0, 3000, 40)])!.id, 'heavy');
  assert.equal(bestWorkout([w('old', 0, 0, 40, 1), w('new', 0, 0, 40, 2)])!.id, 'new');
});
test('a new record comes first in a reel, and old clips are deleted', () => {
  const s = (reps: number, record = false) => ({ exerciseId: 'x', kg: 10, reps, record, repMax: 10 });
  assert.deepEqual([s(8), s(10), s(6, true)].sort(setOrder).map((x) => x.reps), [6, 10, 8]);
  assert.deepEqual([clipIsOld(0, 23 * 3.6e6), clipIsOld(0, 25 * 3.6e6)], [false, true]);
});
