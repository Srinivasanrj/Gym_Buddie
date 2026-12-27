import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExerciseId } from '../src/engine.ts';
import { effort, LIVE, LiveSession, slowdown, type LiveEvent } from '../src/live.ts';
import { repPhase, simulate } from '../src/sim.ts';

const A = 16 / 9;
// Plays reps of the given lengths, in seconds, and then stands still.
function play(s: LiveSession, id: ExerciseId, lengths: number[], from: number, still = 0): LiveEvent[] {
  const out: LiveEvent[] = []; let t = from;
  for (const len of lengths) { for (let i = 0; i < len * 15; i++) out.push(...s.frame(simulate(id, repPhase((i / 15) * (3 / len), 3), { aspect: A }), A, t + i / 15)); t += len; }
  for (let i = 0; i < still * 15; i++) out.push(...s.frame(simulate(id, 0, { aspect: A }), A, t + i / 15));
  return out;
}
const reps = (n: number, len = 3) => Array.from({ length: n }, () => len);
const sets = (e: LiveEvent[]) => e.flatMap((x) => (x.type === 'set' ? [x.set] : []));

test('it does not stop at 10, and the set ends when the user does', () => {
  const s = new LiveSession(), all = play(s, 'curl', reps(14), 0, 12);
  assert.deepEqual(sets(all).map((x) => [x.kind, x.amount, x.rest]), [['curl', 14, null]]);
  assert.equal(s.view.state, 'rest');
  assert.ok(s.view.rest >= 11 && s.view.rest <= 16, `${s.view.rest}`);
  assert.equal(all.filter((e) => e.type === 'count').at(-1)?.type === 'count' && s.view.amount, 0);
});
test('the next set starts by itself from 1, with the rest that was taken', () => {
  const s = new LiveSession(); play(s, 'curl', reps(8), 0, 20);
  const next = sets(play(s, 'curl', reps(6), 44, 10));
  assert.deepEqual(next.map((x) => x.amount), [6]);
  assert.ok(next[0].rest! >= 18 && next[0].rest! <= 27, `${next[0].rest}`);
});
test('another exercise in the same session gets its own set', () => {
  const s = new LiveSession(); play(s, 'curl', reps(8), 0, 15); play(s, 'squat', reps(8), 39, 12);
  assert.deepEqual(s.sets.map((x) => [x.kind, x.amount]), [['curl', 8], ['squat', 8]]);
});
test('slow last reps get a push, once for each step, and only when it is allowed', () => {
  const tired = [2, 2, 2, 2, 2, 2, 3.4, 3.6, 3.8, 4], ok = new LiveSession(), no = new LiveSession(); ok.allowPush(true);
  assert.deepEqual(play(ok, 'curl', tired, 0, 10).flatMap((e) => (e.type === 'push' ? [e.step] : [])), [0, 1, 2]);
  assert.equal(play(no, 'curl', tired, 0, 10).some((e) => e.type === 'push'), false);
  const even = new LiveSession(); even.allowPush(true);
  assert.equal(play(even, 'curl', reps(12, 2), 0, 10).some((e) => e.type === 'push'), false);
});
test('two reps are not a set, and nobody in view still ends one', () => {
  const s = new LiveSession(); play(s, 'curl', reps(2), 0, 12); assert.equal(s.sets.length, 0);
  const gone = new LiveSession(); play(gone, 'curl', reps(7), 0);
  assert.equal(sets(gone.tick(21 + LIVE.quiet + 1)).length, 1);
});
test('Done closes a set at once', () => { const s = new LiveSession(); play(s, 'curl', reps(7), 0); assert.equal(sets(s.finish())[0].amount, 7); assert.deepEqual(s.finish(), []); });
test('effort comes only from slowing down', () => {
  assert.equal(slowdown([2, 2]), null); assert.equal(effort([2, 2, 2, 2, 2]), 'easy'); assert.equal(effort([2, 2, 2, 2.4, 2.6]), 'working'); assert.equal(effort([2, 2, 2, 3, 3.4]), 'limit');
});
