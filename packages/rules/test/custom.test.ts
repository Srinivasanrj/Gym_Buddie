import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exercise } from '@coachmate/exercises';
import { customWorkout, optionsFor, secondsFor, type CustomDraft, type PlanInput } from '../src/index.ts';

const DAY = '2026-12-28', input: PlanInput = { goal: 'muscle', experience: 'intermediate', injuries: [], equipment: [], freeDays: [], training: 'full' };
const e = (id: string, sets = 3, amount = 12, rest = 60) => ({ id, sets, amount, rest });
const draft = (x: Partial<CustomDraft> = {}): CustomDraft => ({ title: 'Push Day Power', inDays: 1, place: 'gym', minutes: 45, exercises: [e('chest-press', 4, 6, 120), e('push-up', 3, 15, 45)], ...x });

test('a custom workout keeps its own sets, reps and rest', () => {
  const w = customWorkout(draft(), input, DAY)!;
  assert.deepEqual([w.title, w.date, w.focus], ['Push Day Power', '2026-12-29', 'upper']);
  assert.deepEqual(w.exercises.map((x) => [x.exerciseId, x.sets, x.repMax, x.restSeconds]), [['chest-press', 4, 6, 120], ['push-up', 3, 15, 45]]);
});
test('numbers stay within the limits, and the time is kept', () => {
  const w = customWorkout(draft({ exercises: [e('chest-press', 99, 500, 9999), e('push-up', -3, NaN, -5)], minutes: 90, inDays: 400 }), { ...input, experience: 'beginner' }, DAY)!;
  assert.deepEqual(w.exercises.map((x) => [x.sets, x.repMax, x.restSeconds]), [[3, 20, 180], [1, 5, 15]]);
  assert.equal(w.date, '2027-01-03');
  const long = customWorkout(draft({ minutes: 15, exercises: optionsFor(input).gym.slice(0, 9).map((id) => e(id, 5, 15, 90)) }), input, DAY)!;
  assert.ok(long.exercises.reduce((n, p) => n + secondsFor(p, exercise(p.exerciseId)), 0) <= 15 * 66);
});
test('what is not allowed for this person never gets in', () => {
  const hurt = { ...input, injuries: ['shoulder' as const] };
  assert.ok(!optionsFor(hurt).gym.includes('chest-press'));
  assert.ok(!customWorkout(draft({ exercises: [e('chest-press'), e('bodyweight-squat'), e('rm -rf')] }), hurt, DAY)!.exercises.some((x) => x.exerciseId !== 'bodyweight-squat'));
  assert.equal(customWorkout(draft({ exercises: [e('chest-press')] }), hurt, DAY), null);
  assert.equal(customWorkout(draft({ place: 'home', exercises: [e('chest-press')] }), input, DAY), null, 'there is no machine at home');
  assert.equal(customWorkout(draft(), { ...input, training: 'locked' }, DAY), null);
  assert.ok(customWorkout(draft({ exercises: optionsFor({ ...input, training: 'gentle' }).gym.map((id) => e(id)) }), { ...input, training: 'gentle' }, DAY)!.exercises.every((x) => exercise(x.exerciseId).gentle));
});
test('a workout fills the time the user named, for everyone and everywhere, with no warm-up if they skip it', () => {
  const total = (w: { exercises: Parameters<typeof secondsFor>[0][] }) => w.exercises.reduce((n, p) => n + secondsFor(p, exercise((p as { exerciseId: string }).exerciseId)), 0) / 60;
  for (const experience of ['beginner', 'intermediate'] as const) for (const place of ['gym', 'home'] as const) for (const minutes of [5, 7, 12, 20, 30, 45, 60]) for (const exercises of [[e('march-in-place', 1, 180), e('push-up', 2, 8, 30)], optionsFor(input)[place].slice(0, 9).map((id) => e(id, 5, 15, 90))]) {
    const w = customWorkout(draft({ place, minutes, fit: true, warmUp: false, exercises }), { ...input, experience }, DAY)!, t = total(w), at = `${experience} ${place} ${minutes}: ${t.toFixed(1)}`;
    assert.ok(t <= minutes + 0.01 && t >= minutes * 0.85, at);
    assert.ok(w.exercises.every((x) => exercise(x.exerciseId).pattern !== 'warmup'), at);
    if (experience === 'beginner') assert.ok(w.exercises.every((x) => x.sets <= 3), at);
  }
  assert.ok(total(customWorkout(draft({ minutes: 60, fit: true }), { ...input, training: 'gentle' }, DAY) ?? { exercises: [] }) <= 15);
  assert.equal(customWorkout(draft(), input, DAY)!.exercises.length, 2, 'without a named time, nothing is added');
});
