import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, exercise, type BodyArea } from '@coachmate/exercises';
import { guide, quickWorkout, type DayMode, type PlanInput } from '../src/index.ts';

const one = { setNumber: 1, sets: 1, restBefore: 0, first: true };
const input: PlanInput = { goal: 'muscle', experience: 'beginner', injuries: [], equipment: [], training: 'full', freeDays: [] };

test('the voice counts every rep, on both sides', () => {
  const said = guide(exercise('push-up'), { ...one, amount: 5 }).cues.map((c) => c.say);
  assert.deepEqual(said.slice(1), ['Go.', '1', '2', '3', '4', 'Done.']);
  const both = guide(exercise('dead-bug'), { ...one, amount: 3 }).cues.map((c) => c.say);
  assert.deepEqual(both.slice(1), ['Go.', '1', '2', '3. Swap sides.', '1', '2', 'Done.']);
});
test('holds are timed, with a warning before the end, and sides swap halfway when the exercise needs it', () => {
  const g = guide(exercise('hip-stretch'), { ...one, amount: 40 }), work = g.phases.at(-1)!;
  assert.equal(work.to - work.from, 40);
  assert.deepEqual(g.cues.slice(1).map((c) => [c.at - work.from, c.say]), [[0, 'Go.'], [20, 'Halfway. Swap sides.'], [35, 'Five seconds.'], [40, 'Done.']]);
});
test('for every exercise, cues are in order, phases join up, and there is time to say the introduction', () => {
  for (const e of EXERCISES) for (const restBefore of [0, 60]) {
    const g = guide(e, { amount: 30, setNumber: 1, sets: 2, restBefore, first: true });
    assert.ok(g.cues.every((c, i) => !i || c.at > g.cues[i - 1].at), e.id);
    assert.ok(g.phases.every((p, i) => p.from === (i ? g.phases[i - 1].to : 0)), e.id);
    const ready = g.phases.find((p) => p.kind === 'ready')!, intro = g.cues.find((c) => c.at === ready.from)!;
    assert.match(intro.say, /Stop at any time if something hurts/);
    assert.ok((ready.to - ready.from) * 2.4 >= intro.say.split(' ').length, e.id);
  }
});
test('voice-guided workouts take the time they promise, for every mix of injuries', () => {
  const areas: BodyArea[] = ['neck', 'shoulder', 'wrist_elbow', 'lower_back', 'hip', 'knee', 'ankle'], most: Record<DayMode, number> = { lazy: 0, busy: 0, tired: 0 }, usual: Partial<Record<DayMode, number>> = {};
  for (let mask = 0; mask < 128; mask++) for (const training of ['full', 'gentle'] as const) for (const mode of ['lazy', 'busy', 'tired'] as const) {
    const w = quickWorkout(mode, '2026-12-25', { ...input, training, injuries: areas.filter((_, i) => mask & (1 << i)) });
    let seconds = 0;
    w.exercises.forEach((x, i) => { for (let n = 1; n <= x.sets; n++) seconds += guide(exercise(x.exerciseId), { amount: x.repMin, setNumber: n, sets: x.sets, restBefore: n > 1 ? x.restSeconds : 0, first: !i && n === 1 }).total; });
    most[mode] = Math.max(most[mode], seconds / 60);
    if (!mask && training === 'full') usual[mode] = seconds / 60;
  }
  console.log('minutes', { usual, most });
  assert.ok(most.lazy <= 10 && usual.lazy! >= 5, 'lazy is 5 to 10 minutes');
  assert.ok(most.busy <= 3.5 && usual.busy! >= 2, 'busy is about 3 minutes');
  assert.ok(most.tired <= 6.5 && usual.tired! >= 3.5, 'stretching is about 5 minutes');
});
