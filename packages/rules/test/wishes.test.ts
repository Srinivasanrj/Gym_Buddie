import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exercise } from '@coachmate/exercises';
import { customWorkout, guide, keepWishes, ledAmount, optionsFor, planDraft, quickWorkout, saidNumbers, type CustomDraft, type PlanInput, type Wishes } from '../src/index.ts';

const DAY = '2026-12-28', input: PlanInput = { goal: 'muscle', experience: 'intermediate', injuries: [], equipment: [], freeDays: [], training: 'full' };
const allowed = optionsFor(input), none: Wishes = { exercises: [], only: false, sets: 0, reps: 0, place: null };
const e = (id: string, sets = 3, amount = 12, rest = 60) => ({ id, sets, amount, rest }), x = (id: string, sets = 0, amount = 0) => ({ id, sets, amount });
const draft = (more: Partial<CustomDraft> = {}): CustomDraft => ({ title: 'Home Burn', inDays: 0, place: 'home', minutes: 30, exercises: [e('march-in-place', 1, 120), e('glute-bridge', 2, 15), e('plank', 2, 30)], ...more });
const made = (d: CustomDraft, w: Partial<Wishes>, who = input) => customWorkout(keepWishes([d], { ...none, ...w }, optionsFor(who)).sessions[0], who, DAY)!;
const brief = (w: { exercises: { exerciseId: string; sets: number; repMax: number }[] }) => w.exercises.map((p) => [p.exerciseId, p.sets, p.repMax]);

test('the card, the voice and the saved set use one number of reps', () => {
  const all = [made(draft(), {}), made(draft({ fit: true }), {}), made(draft(), { reps: 15 }), quickWorkout('lazy', DAY, input), customWorkout(planDraft('plan a 10 minute workout', input)!, input, DAY)!].flatMap((w) => w.exercises);
  for (const p of all.filter((p) => exercise(p.exerciseId).measure === 'reps')) {
    const move = exercise(p.exerciseId), led = ledAmount(move, p), says = guide(move, { amount: led, setNumber: 1, sets: 1, restBefore: 0, first: true }).cues.map((c) => c.say);
    assert.equal(led, p.repMax); assert.match(says[0], new RegExp(`\\b${p.repMax} reps`)); assert.deepEqual(says.slice(-2), [String(p.repMax - 1), 'Done.'], p.exerciseId); // the last rep is "Done."
  }
  assert.equal(ledAmount(exercise('plank'), { repMin: 20, repMax: 30 }), 20);
});
test('a set ends at 10 reps, unless the user asked for another number', () => {
  assert.deepEqual(brief(made(draft(), {})).slice(1), [['glute-bridge', 2, 10], ['plank', 2, 30]]);
  assert.deepEqual(brief(made(draft(), { reps: 15 }))[1], ['glute-bridge', 2, 15]);
  assert.equal(made(draft({ exercises: [e('push-up', 4, 6)] }), {}).exercises[0].repMax, 6, 'fewer, for strength, is fine');
  assert.ok(made(draft({ fit: true, minutes: 45 }), {}).exercises.every((p) => exercise(p.exerciseId).measure !== 'reps' || p.repMax === 10));
});
test('exercises the user named are in the workout, also when the AI left them out', () => {
  assert.deepEqual(brief(made(draft(), { exercises: [x('bodyweight-squat'), x('push-up', 4, 12)], only: true })), [['bodyweight-squat', 3, 10], ['push-up', 4, 12]]);
  assert.deepEqual(brief(made(draft(), { exercises: [x('reverse-lunge')] })).map(([id]) => id), ['march-in-place', 'reverse-lunge', 'glute-bridge', 'plank']);
  const warm = made(draft({ warmUp: true }), { exercises: [x('push-up')], only: true });
  assert.deepEqual(warm.exercises.map((p) => p.exerciseId), ['march-in-place', 'push-up'], 'a warm-up they want stays');
});
test('a short or a long time does not change what they asked for', () => {
  const short = made(draft({ fit: true, minutes: 5, warmUp: false }), { exercises: [x('bodyweight-squat'), x('push-up')], only: true, sets: 4, reps: 12 });
  assert.deepEqual(brief(short), [['bodyweight-squat', 4, 12], ['push-up', 4, 12]]); assert.ok(short.minutes > 5, 'and the card shows the real time');
  const long = made(draft({ fit: true, minutes: 40, warmUp: false }), { exercises: [x('bodyweight-squat')], only: true, sets: 2 });
  assert.deepEqual(brief(long), [['bodyweight-squat', 2, 10]]);
  assert.ok(made(draft({ fit: true, minutes: 40, warmUp: false }), { sets: 4 }).exercises.every((p) => p.sets === 4), 'also for what was added to fill the time');
});
test('the safety rules still have the last word', () => {
  const beginner = { ...input, experience: 'beginner' as const }, hurt = { ...input, injuries: ['shoulder' as const, 'wrist_elbow' as const] };
  assert.deepEqual(brief(made(draft(), { exercises: [x('push-up', 9, 99)], only: true }, beginner)), [['push-up', 3, 20]]);
  const kept = keepWishes([draft()], { ...none, exercises: [x('push-up')], only: true }, optionsFor(hurt));
  assert.deepEqual(kept.missing, ['Push-up']); assert.ok(!kept.sessions[0].exercises.some((p) => p.id === 'push-up')); assert.ok(kept.sessions[0].exercises.length > 1);
});
test('the place fits what they named, and a squat at home needs no dumbbell', () => {
  assert.equal(made(draft(), { exercises: [x('leg-press')] }).place, 'gym');
  const home = keepWishes([draft()], { ...none, exercises: [x('leg-press'), x('goblet-squat')], place: 'home' }, allowed);
  assert.deepEqual([home.missing, home.sessions[0].place, home.sessions[0].exercises[1].id], [['Leg press'], 'home', 'bodyweight-squat']);
});
test('over several days a named exercise stays on its day, and a forgotten one is added once', () => {
  const { sessions } = keepWishes([draft({ exercises: [e('plank', 2, 30)] }), draft({ inDays: 2, exercises: [e('push-up')] })], { ...none, exercises: [x('push-up'), x('reverse-lunge')], only: true }, allowed);
  assert.deepEqual(sessions.map((s) => s.exercises.map((p) => p.id)), [['reverse-lunge', 'plank'], ['push-up']]);
});
test('sets and reps are read from the words of the user', () => {
  const said = (t: string) => { const { sets, reps } = saidNumbers(t); return [sets, reps]; };
  for (const [t, want] of [['squats and push-ups only, 3 sets of 12', [3, 12]], ['push ups 4x15', [4, 15]], ['4 × 8 bench press', [4, 8]], ['enakku squats 5 sets 10 reps mattum venum', [5, 10]], ['15 reps each', [0, 15]], ['3 sets of 12 reps', [3, 12]], ['3 Sets please', [3, 0]],
    ['3 sets of plank 45 seconds', [3, 0]], ['3 sets of 45 seconds', [3, 0]], ['3x45s plank', [0, 0]], ['4 sets of 12 squats and 3 sets of 15 lunges', [0, 0]], ['make me a 12 minute chest workout', [0, 0]], ['I have two 7.5 kg dumbbells', [0, 0]], ['3 x 20 minutes', [0, 0]], ['', [0, 0]]] as const) assert.deepEqual(said(t), want, t);
});
