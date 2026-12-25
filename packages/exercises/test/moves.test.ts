import test from 'node:test';
import assert from 'node:assert/strict';
import { BOX, EXERCISES, figure, MOVES } from '../src/index.ts';

const loop = (id: string) => { const all = MOVES[id].poses.length * (MOVES[id].seconds ?? 1.3); return Array.from({ length: 60 }, (_, i) => (all * i) / 60); };

test('every exercise has its own moving picture, and there are no extra ones', () => assert.deepEqual(Object.keys(MOVES).sort(), EXERCISES.map((e) => e.id).sort()));
test('nobody leaves the circle or sinks into the floor', () => {
  const [x, y, size] = BOX.split(' ').map(Number), r = size / 2;
  for (const id of Object.keys(MOVES)) for (const t of loop(id)) {
    const j = figure(id, t).joints;
    for (const [name, p] of Object.entries(j)) if (p) {
      assert.ok(Math.hypot(p[0] - x - r, p[1] - y - r) < r - 4, `${id}: ${name} leaves the circle`);
      assert.ok(p[1] <= 180, `${id}: ${name} is under the floor`);
    }
  }
});
test('it moves, smoothly, and the loop closes', () => {
  for (const id of Object.keys(MOVES)) {
    const at = loop(id).map((t) => Object.values(figure(id, t).joints).flat()), jump = at.map((p, i) => Math.max(...p.map((v, k) => Math.abs((v ?? 0) - (at[(i + 1) % at.length][k] ?? 0)))));
    if (id !== 'neck-turn') assert.ok(Math.max(...jump) > 0.05, `${id} stands still`);
    assert.ok(Math.max(...jump) < 14, `${id} jumps`);
  }
});
test('hands that should rest on something stay there', () => {
  for (const id of ['push-up', 'desk-push-up', 'plank', 'calf-raise', 'hip-stretch', 'dumbbell-row']) {
    const key = id === 'dumbbell-row' ? 'hand2' : 'hand', at = loop(id).map((t) => figure(id, t).joints[key]!), arm = MOVES[id].poses[0][id === 'dumbbell-row' ? 'arm2' : 'arm']!;
    assert.ok('to' in arm);
    for (const p of at) assert.ok(Math.hypot(p[0] - arm.to[0], p[1] - arm.to[1]) < 3, `${id}: ${p}`);
  }
});
test('the squat goes to thighs about level, with the feet flat and still', () => {
  const down = figure('goblet-squat', 1.3).joints, up = figure('goblet-squat', 0).joints;
  assert.deepEqual(down.ankle.map(Math.round), up.ankle.map(Math.round));
  assert.ok(down.hip[1] - up.hip[1] > 30);
});
