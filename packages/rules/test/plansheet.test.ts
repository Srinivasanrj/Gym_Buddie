import test from 'node:test';
import assert from 'node:assert/strict';
import { exercisesNamed, fitPlan, reelLine } from '../src/index.ts';

test('names on a paper plan are matched, and unknown ones are never guessed', () => {
  assert.deepEqual(exercisesNamed('Goblet Squats'), ['goblet-squat']);
  assert.deepEqual(exercisesNamed('PUSH-UPS'), ['push-up']);
  assert.deepEqual(exercisesNamed('Pushups'), ['push-up']);
  assert.deepEqual(exercisesNamed('Leg Press'), ['leg-press']);
  for (const lat of ['Lat pull-down', 'Lat Pulldowns']) assert.deepEqual(exercisesNamed(lat), ['lat-pulldown']);
  assert.deepEqual(exercisesNamed('Biceps curls'), ['bicep-curl']);
  assert.ok(exercisesNamed('Squats').includes('goblet-squat') && exercisesNamed('Squats').includes('bodyweight-squat'));
  for (const no of ['Bulgarian split squat', 'Clean and jerk', '', '3 x 10', 'Priya']) assert.deepEqual(exercisesNamed(no), [], no);
});
test('a paper plan only fills places where the rules allow it', () => {
  const slots = [{ now: 'goblet-squat', options: ['goblet-squat', 'leg-press'] }, { now: 'push-up', options: ['push-up', 'chest-press'] }];
  assert.deepEqual(fitPlan(slots, [['leg-press']]), ['leg-press', 'push-up']);
  assert.deepEqual(fitPlan(slots, [['chest-press'], ['leg-press'], ['plank'], []]), ['leg-press', 'chest-press']);
  assert.deepEqual(fitPlan(slots, [['goblet-squat'], ['leg-press']]), ['goblet-squat', 'push-up'], 'one place cannot hold two');
  assert.deepEqual(fitPlan(slots, [['plank']]), ['goblet-squat', 'push-up']);
});
test('the words said over a reel use only saved numbers', () => {
  assert.equal(reelLine({ title: 'Best rep', scenes: [{ name: 'Goblet squat', line: '10 kg × 10', note: 'New record' }] }), 'My best rep today. Goblet squat, 10 kg, 10 reps. New record!');
  assert.match(reelLine({ title: 'Full body', scenes: [{ name: 'A', line: '1', note: null }, { name: 'B', line: '2', note: null }] }), /^Full body, done\. A, 1\. B, 2\. See you next time\.$/);
});
