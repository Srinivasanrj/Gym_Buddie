import test from 'node:test';
import assert from 'node:assert/strict';
import { metricOk, metricToSave, nextPhoto, progressLine, showMetric, weeklyBests } from '../src/index.ts';

const set = (day: string, kg: number | null, reps: number) => ({ day, kg, reps });
test('each week keeps its heaviest set, then the most reps, and empty weeks are left out', () => {
  const sets = [set('2026-11-01', 50, 5), set('2026-12-07', 5, 15), set('2026-12-08', 7.5, 8), set('2026-12-09', 7.5, 10), set('2026-12-22', 10, 0), set('2026-12-23', 5, 12)];
  assert.deepEqual(weeklyBests(sets, '2026-12-25'), [{ week: '2026-12-07', kg: 7.5, reps: 10 }, { week: '2026-12-21', kg: 5, reps: 12 }]);
});
test('the headline is only good news that is in the data', () => {
  const w = (week: string, kg: number | null, reps: number) => ({ week, kg, reps });
  assert.equal(progressLine([w('2026-11-16', 5, 10), w('2026-12-21', 7.5, 12)], 9), 'You lift 50% more than 5 weeks earlier');
  assert.equal(progressLine([w('2026-12-14', 5, 10), w('2026-12-21', 5, 12)], 2), '2 more reps than 1 week earlier');
  assert.equal(progressLine([w('2026-12-14', null, 8), w('2026-12-21', null, 9)], 2), '1 more rep than 1 week earlier');
  assert.equal(progressLine([w('2026-12-14', 10, 10), w('2026-12-21', 5, 12)], 4), '4 workouts done. That is real effort.', 'a drop is not mentioned');
  assert.equal(progressLine([], 0), 'Your first workout starts your progress');
});
test('measurements survive a change of units, and nonsense is refused', () => {
  assert.equal(showMetric('weight', metricToSave('weight', 154.3, 'lb'), 'lb'), 154.3);
  assert.equal(showMetric('waist', metricToSave('waist', 32.5, 'lb'), 'kg'), 82.6);
  assert.deepEqual([metricOk('weight', 7), metricOk('weight', 70), metricOk('waist', 800), metricOk('waist', NaN)], [false, true, false, false]);
});
test('a photo is due two weeks after the last one', () => { assert.equal(nextPhoto('2026-12-25'), '2027-01-08'); assert.equal(nextPhoto(null), null); });
