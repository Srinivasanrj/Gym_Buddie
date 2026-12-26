import test from 'node:test';
import assert from 'node:assert/strict';
import { Follower } from '../src/follow.ts';

const at = (x: number) => [{ x, y: 0.5, visibility: 1 }];
// A point crossing the picture, found 20 times a second and 50 ms late, drawn 60 times a second.
test('the lines keep up with a moving body better than the last place it was found', () => {
  const f = new Follower(), where = (t: number) => 0.1 + t * 0.0004;
  let next = 0, found = -1, mine = 0, late = 0, n = 0;
  for (let t = 0; t < 1500; t += 16) {
    if (t >= next + 50) { f.saw(at(where(next)), next); found = next; next += 50; }
    const p = f.now(t);
    if (!p || t < 400) continue;
    mine += Math.abs(p[0].x - where(t)); late += Math.abs(where(found) - where(t)); n++;
  }
  assert.ok(n > 50 && mine < late / 3, `${mine / n} and ${late / n}`);
});
test('the lines rest on a still body, and leave with it', () => {
  const f = new Follower();
  for (let t = 0; t < 500; t += 50) { f.saw(at(0.4), t); f.now(t + 20); }
  assert.ok(Math.abs(f.now(480)![0].x - 0.4) < 1e-9);
  f.saw(null, 550);
  assert.equal(f.now(560), null);
  f.saw(at(0.9), 600); // back somewhere else: no speed left from before
  assert.equal(f.now(610)![0].x, 0.9);
  assert.equal(f.now(1100), null); // nothing new for too long
});
