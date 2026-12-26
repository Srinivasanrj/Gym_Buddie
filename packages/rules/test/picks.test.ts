import test from 'node:test';
import assert from 'node:assert/strict';
import { goodChoice, picksFrom } from '../src/index.ts';

const slots = [{ now: 'goblet-squat', options: ['goblet-squat', 'leg-press', 'bodyweight-squat'] }, { now: 'chest-press', options: ['chest-press', 'push-up'] }, { now: 'leg-press', options: ['leg-press', 'goblet-squat', 'bodyweight-squat'] }];
test('a plan of your own only uses places where the rules allow it', () => {
  assert.deepEqual(picksFrom(slots, ['push-up', 'plank']), ['goblet-squat', 'push-up', 'leg-press']);
  assert.deepEqual(picksFrom(slots, []), slots.map((s) => s.now));
  // Exercises already in the workout and in the plan stay where they are.
  const picks = picksFrom(slots, ['bodyweight-squat', 'goblet-squat']);
  assert.deepEqual(picks, ['goblet-squat', 'chest-press', 'bodyweight-squat']);
  assert.ok(goodChoice(slots, picks));
});
