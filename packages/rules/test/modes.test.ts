import test from 'node:test';
import assert from 'node:assert/strict';
import { exercise, type BodyArea } from '@coachmate/exercises';
import { addDays, moveTo, quickLine, quickWorkout, todayLine, type PlanInput } from '../src/index.ts';

const DAY = '2026-12-25';
const base: PlanInput = { goal: 'muscle', experience: 'beginner', injuries: [], equipment: ['dumbbells', 'band'], training: 'full', freeDays: [] };

test('quick workouts are safe and short for every mix of injuries', () => {
  const areas: BodyArea[] = ['neck', 'shoulder', 'wrist_elbow', 'lower_back', 'hip', 'knee', 'ankle'];
  for (let mask = 0; mask < 128; mask++) for (const training of ['full', 'gentle'] as const) for (const mode of ['lazy', 'busy', 'tired'] as const) {
    const injuries = areas.filter((_, i) => mask & (1 << i)), w = quickWorkout(mode, DAY, { ...base, injuries, training });
    const label = JSON.stringify({ injuries, training, mode });
    assert.ok(w.exercises.length > 0, label);
    assert.deepEqual([w.place, w.minutes], { lazy: ['home', 10], busy: ['office', 3], tired: ['home', 5] }[mode], label);
    for (const x of w.exercises) {
      const e = exercise(x.exerciseId);
      assert.ok(e.needs.length === 0 && !e.usesWeight && e.places.includes(w.place) && !e.avoidFor.some((a) => injuries.includes(a)), `${e.id} ${label}`);
      if (training === 'gentle' || mode === 'tired') assert.ok(e.gentle, label);
    }
  }
});
test('a moved workout goes to a free day, away from others when possible', () => {
  const on = (...n: number[]) => [DAY, ...n.map((x) => addDays(DAY, x))];
  assert.equal(moveTo(DAY, on()), addDays(DAY, 1));
  assert.equal(moveTo(DAY, on(2)), addDays(DAY, 4));
  assert.equal(moveTo(DAY, on(2, 4, 6)), addDays(DAY, 1));
  assert.equal(moveTo(DAY, on(1, 2, 3, 4, 5, 6)), null);
});
test('being tired is never joked about, and lines stay short', () => {
  const lines = (['friendly', 'strict', 'funny'] as const).map((s) => todayLine({ name: 'Sam', workout: null, inProgress: false, doneToday: false, resting: true }, s));
  assert.equal(new Set(lines).size, 1);
  assert.equal(new Set((['friendly', 'strict', 'funny'] as const).map((s) => quickLine('tired', s))).size, 1);
  for (const s of ['friendly', 'strict', 'funny'] as const) for (const m of ['lazy', 'busy'] as const) assert.ok(quickLine(m, s).split(' ').length < 40);
});
