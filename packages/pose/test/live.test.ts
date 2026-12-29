import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExerciseId, Landmark } from '../src/engine.ts';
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
test('a set remembers when each rep was, and how full, for the reel', () => {
  const s = new LiveSession(); play(s, 'curl', reps(8), 0, 12); const { marks, amount } = s.sets[0];
  assert.equal(marks.length, amount); assert.ok(marks.every((m, i) => m.size >= 1 && m.seconds > 1 && m.seconds < 4 && Math.abs(m.at - (i * 3 + 2)) < 1.2), JSON.stringify(marks));
});
test('reps that were counted aloud are saved, also when the name stayed a guess', () => {
  const s = new LiveSession(), all = play(s, 'press', reps(8), 0, 12);
  assert.equal(s.view.sure, false);
  assert.deepEqual(sets(all).map((x) => [x.kind, x.amount]), [['press', 8]]);
  assert.deepEqual(sets(play(s, 'press', reps(6), 40, 12)).map((x) => [x.kind, x.amount]), [['press', 6]], 'and the next set of it');
  const left = new LiveSession(); play(left, 'press', reps(5), 0); assert.equal(sets(left.finish())[0].amount, 5);
  const two = new LiveSession(); play(two, 'press', reps(2), 0, 12); assert.equal(two.sets.length, 0);
});
test('Done closes a set at once', () => { const s = new LiveSession(); play(s, 'curl', reps(7), 0); assert.equal(sets(s.finish())[0].amount, 7); assert.deepEqual(s.finish(), []); });
test('effort comes only from slowing down', () => {
  assert.equal(slowdown([2, 2]), null); assert.equal(effort([2, 2, 2, 2, 2]), 'easy'); assert.equal(effort([2, 2, 2, 2.4, 2.6]), 'working'); assert.equal(effort([2, 2, 2, 3, 3.4]), 'limit');
});
test('with rest after 10, the set closes itself at 10 and the rest begins', () => {
  const s = new LiveSession(); s.restAfter(10, 4);
  const got = sets(play(s, 'curl', reps(10), 0, 3));
  assert.deepEqual(got.map((x) => x.amount), [10]); assert.equal(s.view.state, 'rest');
});
test('the rest after 10 also comes when the name stayed a guess', () => {
  const s = new LiveSession(); s.restAfter(10, 4);
  assert.deepEqual(sets(play(s, 'press', reps(10), 0, 3)).map((x) => [x.kind, x.amount, x.marks.length]), [['press', 10, 10]]); assert.equal(s.view.state, 'rest');
});
test('a long wait for the next rep is noticed once in a wait, before the set is over', () => {
  const s = new LiveSession(); s.restAfter(10, 4);
  const all = play(s, 'curl', reps(6, 2), 0, 12), at = (type: string) => all.findIndex((e) => e.type === type);
  assert.equal(all.filter((e) => e.type === 'hold').length, 1); assert.ok(at('hold') < at('set'));
  const steady = new LiveSession(); steady.restAfter(10, 4);
  assert.equal(play(steady, 'curl', reps(8, 3), 0).some((e) => e.type === 'hold'), false);
  const off = new LiveSession();
  assert.equal(play(off, 'curl', reps(6, 2), 0, 12).some((e) => e.type === 'hold'), false);
});
// A forearm plank from the side. sag: how far the hips drop, in parts of the picture.
function plank(sag: number): Landmark[] {
  const at: Record<number, [number, number]> = { 0: [0.2, 0.53], 11: [0.28, 0.55], 13: [0.28, 0.7], 15: [0.19, 0.7], 23: [0.5, 0.6 + sag], 25: [0.65, 0.65 + sag / 2], 27: [0.8, 0.7] };
  return Array.from({ length: 33 }, (_, i) => { const p = at[i] ?? at[i - 1] ?? [0.5, 0.5]; return { x: p[0] + (at[i] ? 0 : 0.008), y: p[1], z: 0, visibility: at[i] || at[i - 1] ? 0.95 : 0 }; });
}
test('a plank stays one hold while the name flickers, and ends when the user gets up', () => {
  const s = new LiveSession(), inside = s as unknown as { all: { eyes: { kind: string | null; maybe: string | null; frame: () => boolean } } }, eyes = inside.all.eyes; let t = 0;
  // The name is clear for 6 seconds, then only a guess for 6, and so on.
  eyes.frame = () => { eyes.kind = t < 40 && t % 12 < 6 ? 'plank' : null; eyes.maybe = t < 40 ? 'plank' : null; return true; };
  const all: LiveEvent[] = [];
  for (; t < 40 + LIVE.left + 2; t += 1 / 15) all.push(...s.frame(plank(0), A, t));
  const done = sets(all); assert.equal(done.length, 1); assert.equal(done[0].kind, 'plank');
  assert.ok(done[0].amount >= 38 && done[0].amount <= 41, `${done[0].amount} seconds`); // the time spent getting up is not added
});
test('a plank with moving hips is seen and saved', () => {
  const s = new LiveSession(); for (let t = 0; t < 25; t += 1 / 15) s.frame(plank(0.012 * Math.sin(t * 1.3)), A, t);
  s.finish(); assert.deepEqual(s.sets.map((x) => x.kind), ['plank']); assert.ok(s.sets[0].amount >= 18, `${s.sets[0].amount} seconds`);
});
