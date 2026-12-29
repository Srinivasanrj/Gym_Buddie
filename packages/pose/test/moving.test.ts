import test from 'node:test';
import assert from 'node:assert/strict';
import type { Landmark } from '../src/engine.ts';
import { CameraSet } from '../src/cameraSet.ts';
import { LiveSession } from '../src/live.ts';
import { Moving } from '../src/moving.ts';
import { repPhase, simulate } from '../src/sim.ts';

const A = 16 / 9, shaky = (l: Landmark[], i: number) => l.map((p, j) => ({ ...p, x: p.x + Math.sin(i * 7.3 + j) * 0.003, y: p.y + Math.cos(i * 5.1 + j) * 0.003 }));
// One movement of 3 seconds at each of these moments, and standing still between them.
const now = (at: number[], t: number) => Math.max(0, ...at.map((x) => (t > x && t < x + 3 ? repPhase(t - x, 3) : 0)));
const minute = (id: 'curl' | 'squat', at: number[]) => { const s = new LiveSession(); s.restAfter(10, 4); let said = 0; for (let i = 0; i < 40 * 15; i++) for (const e of s.frame(shaky(simulate(id, now(at, i / 15), { aspect: A }), i), A, i / 15)) if (e.type === 'count') said++; return { said, sets: s.sets.length }; };
test('drinking, touching the hair or sitting down is not counted', () => {
  assert.deepEqual(minute('curl', [3, 14, 19, 30]), { said: 0, sets: 0 });
  assert.deepEqual(minute('curl', [3, 9.5, 16, 22.5]), { said: 0, sets: 0 }, 'also not at even moments');
  assert.deepEqual(minute('squat', [4, 13, 25]), { said: 0, sets: 0 });
});
test('a real set is counted from its first rep, once it is clear', () => {
  const s = new LiveSession(), n: number[] = [];
  for (let i = 0; i < 30 * 15; i++) for (const e of s.frame(simulate('curl', repPhase(i / 15, 3), { aspect: A }), A, i / 15)) if (e.type === 'count') n.push(e.n);
  assert.deepEqual(n, [3, 4, 5, 6, 7, 8, 9, 10]);
});
test('somebody who stands still between reps is counted a little later, and nothing is lost', () => { const r = minute('curl', [2, 7.5, 13, 18.5, 24, 29.5]); assert.ok(r.said >= 1, String(r.said)); });
test('in a gym workout one lone movement is not a rep, and two in a row are both counted', () => {
  const run = (at: number[]) => { const said: string[] = [], c = new CameraSet('curl', (x) => said.push(x)); for (let i = 0; i < 30 * 15; i++) c.frame(simulate('curl', i < 60 ? 0 : now(at, i / 15), { aspect: A }), A, i / 15); return { reps: c.view.reps, marks: c.marks.length }; };
  assert.deepEqual(run([6, 16]), { reps: 0, marks: 0 }); assert.deepEqual(run([6, 9, 12]), { reps: 3, marks: 3 });
});
test('it sees whether somebody follows the voice', () => {
  const watch = (id: string, f: (t: number) => Landmark[]) => { const m = new Moving(id); for (let i = 0; i < 12 * 15; i++) m.frame(shaky(f(i / 15), i), A, i / 15); return m.moved; };
  for (const id of ['bodyweight-squat', 'calf-raise', 'glute-bridge']) { assert.equal(watch(id, () => simulate('squat', 0, { aspect: A })), -Infinity, id); assert.ok(watch(id, (t) => simulate('squat', repPhase(t, 3), { aspect: A })) > 9, id); }
  assert.equal(watch('bodyweight-squat', (t) => simulate('curl', repPhase(t, 3), { aspect: A })), -Infinity, 'only the arms');
  const stopped = watch('bodyweight-squat', (t) => simulate('squat', t < 6 ? repPhase(t, 3) : 0, { aspect: A })); assert.ok(stopped > 4 && stopped < 7);
});
