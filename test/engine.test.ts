import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, FormTracker, type ExerciseId, type Landmark, type RepEvent } from '../src/engine.ts';
import { simulate, repPhase } from '../src/sim.ts';

let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.008;

type Options = { reps?: number; seconds?: number; depth?: number; fault?: string; frame?: (lm: Landmark[], t: number) => Landmark[] | null };
function run(ex: ExerciseId, { reps = 5, seconds = 3, depth = 1, fault, frame }: Options = {}) {
  const tr = new FormTracker(ex), events: RepEvent[] = [];
  for (let i = 0; i <= reps * seconds * 30 + 15; i++) {
    const t = i / 30;
    let lm: Landmark[] | null = simulate(ex, t < reps * seconds ? repPhase(t, seconds, depth) : 0, { fault })
      .map((p) => ({ ...p, x: p.x + noise(), y: p.y + noise() }));
    if (frame) lm = frame(lm, t);
    events.push(...tr.update(lm, 4 / 3, t).events);
  }
  return { reps: events.filter((e) => e.type === 'rep'), partial: events.filter((e) => e.type === 'partial'), faults: events.filter((e) => e.type === 'fault') };
}

for (const [id, ex] of Object.entries(EXERCISES) as [ExerciseId, (typeof EXERCISES)[ExerciseId]][]) {
  test(`${id}: counts clean reps`, () => {
    const r = run(id);
    assert.equal(r.reps.length, 5);
    assert.deepEqual(r.faults, []);
  });
  test(`${id}: shallow reps are not counted`, () => {
    const r = run(id, { depth: 0.68 });
    assert.equal(r.reps.length, 0);
    assert.equal(r.partial.length, 5);
  });
  test(`${id}: rushed reps are flagged`, () => {
    const r = run(id, { seconds: 0.8 });
    assert.ok(r.reps.length >= 4);
    assert.ok(r.reps.every((e) => e.faults.includes('fast')));
  });
  for (const f of ex.faults) {
    test(`${id}: detects ${f.id}`, () => {
      const r = run(id, { fault: f.id });
      assert.equal(r.reps.length, 5);
      for (const e of r.reps) assert.deepEqual(e.faults, [f.id]);
    });
  }
}

test('standing still counts nothing', () => assert.equal(run('squat', { depth: 0 }).reps.length, 0));
test('a brief tracking dropout does not lose the rep', () => {
  assert.equal(run('squat', { frame: (lm, t) => (t % 3 > 1.4 && t % 3 < 1.7 ? null : lm) }).reps.length, 5);
});
test('leaving the frame mid-rep drops that rep', () => {
  assert.equal(run('squat', { reps: 1, frame: (lm, t) => (t > 1 ? null : lm) }).reps.length, 0);
});
test('arms hanging down is not a shoulder press', () => {
  const lm = simulate('curl', 0);
  const out = new FormTracker('press').update(lm, 4 / 3, 0);
  assert.equal(out.ready, false);
});
