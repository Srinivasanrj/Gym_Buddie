import test from 'node:test';
import assert from 'node:assert/strict';
import { repPhase, simulate } from '../src/sim.ts';
import { Workout } from '../src/workout.ts';
import type { SetRecord } from '../src/coach.ts';
import type { Profile } from '../src/engine.ts';

function session(options: { goal?: number; rest?: number; setup?: boolean; skipCheck?: boolean } = {}) {
  const { skipCheck = true, ...rest } = options;
  const sets: SetRecord[] = [], said: string[] = [], profiles: Profile[] = [], fixed: SetRecord[] = [];
  const w = new Workout({ exercise: 'squat', goal: 3, rest: 20, ...rest, say: (t) => said.push(t), onSet: (s) => sets.push(s), onProfile: (p) => profiles.push(p), onCorrect: (s) => fixed.push(s) }, 0);
  if (skipCheck) w.skip(0);
  let i = 0;
  // Portrait phone at 15 frames a second, the rate of a budget Android phone.
  const run = (seconds: number, person: 'reps' | 'still' | 'nobody', fault?: string) => {
    const start = i;
    for (; i < start + seconds * 15; i++) {
      const t = i / 15;
      if (person !== 'nobody') w.frame(simulate('squat', person === 'reps' ? repPhase((i - start) / 15, 3) : 0, { fault, aspect: 9 / 16 }), 9 / 16, t);
      if (i % 3 === 0) w.tick(t);
    }
  };
  return { w, sets, said, profiles, fixed, run, now: () => i / 15 };
}

test('reaching the goal saves the set and starts the rest timer', () => {
  const s = session();
  s.run(9.2, 'reps');
  assert.equal(s.sets.length, 1);
  assert.deepEqual({ reps: s.sets[0].reps, clean: s.sets[0].clean, faults: s.sets[0].faults }, { reps: 3, clean: 3, faults: {} });
  s.run(9, 'still');
  assert.match(s.w.view.cue, /^Rest: \d+ seconds$/);
  s.run(13, 'still');
  assert.ok(s.said.includes('Ten seconds left'));
  assert.ok(s.said.includes('Rest is over. Start your next set.'));
});
test('mistakes are spoken and remembered in the set', () => {
  const s = session();
  s.run(9.2, 'reps', 'chest');
  assert.ok(s.said.includes('Lift your chest'));
  assert.deepEqual(s.sets[0].faults, { chest: 3 });
  assert.equal(s.sets[0].clean, 0);
});
test('stopping early saves the set after 15 seconds', () => {
  const s = session({ goal: 10 });
  s.run(6.2, 'reps');
  s.run(14, 'still');
  assert.equal(s.sets.length, 0);
  s.run(3, 'still');
  assert.equal(s.sets[0].reps, 2);
});
test('says so when nobody is in view, without saving an empty set', () => {
  const s = session();
  s.run(6, 'nobody');
  assert.equal(s.w.view.cue, 'Step into view of the camera');
  s.w.finishSet(6);
  assert.equal(s.sets.length, 0);
});
test('a manual finish saves the reps so far', () => {
  const s = session({ goal: 10 });
  s.run(3.2, 'reps');
  s.w.finishSet(3.2);
  assert.equal(s.sets[0].reps, 1);
  assert.equal(s.w.view.reps, 0);
});

test('a first workout goes from position check to setup to training', () => {
  const s = session({ setup: true, skipCheck: false });
  assert.equal(s.w.view.phase, 'check');
  s.run(4, 'still');
  assert.equal(s.w.view.phase, 'setup');
  s.run(9.2, 'reps');
  assert.equal(s.w.view.phase, 'train');
  assert.equal(s.profiles.length, 1);
  assert.equal(s.sets.length, 0, 'setup reps are not a set');
  s.run(9.2, 'reps');
  assert.equal(s.sets[0].reps, 3);
});
test('nobody in view never passes the position check', () => {
  const s = session({ skipCheck: false });
  s.run(8, 'nobody');
  assert.equal(s.w.view.phase, 'check');
  assert.equal(s.w.view.cue, 'Step into view of the camera');
});
test('skipping setup keeps the standard limits and saves that choice', () => {
  const s = session({ setup: true });
  s.w.skip(0);
  assert.equal(s.w.view.phase, 'train');
  assert.equal(s.profiles[0].measuredAt, null);
  assert.equal(s.profiles[0].target, 100);
});
test('marking a correction wrong fixes the saved set and later sets use the new limit', () => {
  const s = session();
  s.run(9.2, 'reps', 'chest');
  s.w.report('chest', s.now());
  assert.deepEqual({ reps: s.fixed[0].reps, clean: s.fixed[0].clean, faults: s.fixed[0].faults }, { reps: 3, clean: 3, faults: {} });
  assert.equal(s.fixed[0].at, s.sets[0].at);
  assert.equal(s.profiles[0].limits.chest, 53);
});
test('switching the camera saves the set so far and checks the position again', () => {
  const s = session({ goal: 10 });
  s.run(6.2, 'reps');
  s.w.recheck(s.now());
  assert.equal(s.sets[0].reps, 2);
  assert.equal(s.w.view.phase, 'check');
});
