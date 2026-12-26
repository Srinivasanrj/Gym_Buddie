// The app's own how-to drawings do every exercise the way the steps say. Each must be counted right by its own counter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { figure, MOVES } from '../../exercises/src/index.ts';
import { COUNTED, RepCounter } from '../src/counter.ts';
import type { Landmark } from '../src/engine.ts';

function body(id: string, t: number): Landmark[] {
  const { joints: j, toe } = figure(id, t), front = MOVES[id].view === 'front' || MOVES[id].view === 'back', l: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const put = (i: number, p: readonly [number, number], dx = 0) => { l[i] = { x: (p[0] + dx + 100) / 400, y: (p[1] + 100) / 400, visibility: 0.95 }; };
  const wide = front ? 19 : 0, hips = front ? 9 : 0;
  put(0, j.head);
  put(11, j.shoulder, wide); put(12, j.shoulder, -wide); put(13, j.elbow); put(14, j.elbow2 ?? j.elbow); put(15, j.hand); put(16, j.hand2 ?? j.hand);
  put(23, j.hip, hips); put(24, j.hip, -hips); put(25, j.knee); put(26, j.knee2 ?? j.knee); put(27, j.ankle); put(28, j.ankle2 ?? j.ankle); put(31, toe); put(32, toe);
  return l;
}
for (const [id, counter] of Object.entries(COUNTED)) test(`the drawn ${id} is counted`, () => {
  const { poses, seconds = 1.3 } = MOVES[id], sides = id === 'dead-bug' || id === 'seated-knee-lift' ? 2 : 1, loop = poses.length * seconds, c = new RepCounter(counter!);
  let reps = 0;
  for (let i = 0; i < 5 * loop * 30; i++) for (const e of c.update(body(id, i / 30), 1, i / 30).events) if (e.type === 'rep') reps++;
  assert.ok(Math.abs(reps - 5 * sides) <= 1, `${reps}, not ${5 * sides}`); // it may start in the middle, or end just before the last one is complete
});
