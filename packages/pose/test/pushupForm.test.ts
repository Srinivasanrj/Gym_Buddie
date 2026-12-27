import test from 'node:test';
import assert from 'node:assert/strict';
import type { Landmark } from '../src/engine.ts';
import { FORM_CUES, FORM_FIXED } from '../src/form.ts';
import { coachFor, hipsOf, PushupCoach } from '../src/pushupForm.ts';

// Side-on, head to the left or right. down: 0 arms straight, 1 chest at the floor. hip: above the straight line, as a share of the body.
function plank(down: number, hip: number, right = false, wide = 0): Landmark[] {
  const l: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.25, y: 0.5, visibility: 1 })), top = 0.55 + 0.17 * down;
  const put = (i: number, x: number, y: number) => { for (const s of [0, 1]) l[i + s] = { x: right ? 1 - x : x, y: y + s * wide, visibility: 1 }; };
  put(11, 0.25, top); put(13, 0.27, (top + 0.85) / 2); put(15, 0.25, 0.85); put(23, 0.5, (top + 0.85) / 2 - hip * 0.5); put(25, 0.62, 0.8); put(27, 0.75, 0.85); put(31, 0.77, 0.85);
  return l;
}
function play(hips: number[], right = false, wide = 0) {
  const c = new PushupCoach(), said: string[] = [];
  for (let i = 0; i < (hips.length * 2 + 2) * 30; i++) {
    const t = i / 30, n = Math.floor((t - 1) / 2), p = (t - 1 - n * 2) / 2, on = n >= 0 && n < hips.length, say = c.frame(plank(on ? Math.sin(p * Math.PI) ** 2 : 0, hips[n] ?? hips[0], right, wide), 1, t)?.say;
    if (say) said.push(say);
  }
  return { said, faults: c.faults };
}

test('the hips are measured alike from both sides', () => {
  for (const right of [false, true]) { assert.ok(hipsOf(plank(0, 0.1, right), 1, 0)!.hip > 0.05); assert.ok(hipsOf(plank(0, -0.1, right), 1, 0)!.hip < -0.05); }
  assert.equal(hipsOf(plank(0, 0).map((p) => ({ ...p, visibility: 0 })), 1, 0), null);
});
test('good push-ups are left alone', () => { for (const right of [false, true]) assert.deepEqual(play([0, 0.01, 0, 0.02, -0.01, 0], right), { said: [], faults: [null, null, null, null] }); });
test('hips that sag or stick up are corrected, and the fix is praised', () => {
  for (const right of [false, true]) {
    assert.deepEqual(play([0, 0, -0.15, -0.15, 0, 0], right).said, [`${FORM_CUES.HIPS_SAGGING}.`, FORM_FIXED]);
    assert.deepEqual(play([0, 0, 0.2, 0.2, 0, 0], right).said, [`${FORM_CUES.HIPS_HIGH}.`, FORM_FIXED]);
  }
});
test('one odd rep is not spoken about', () => assert.deepEqual(play([0, 0, 0.2, 0, 0, 0]).said, []));
test('nothing is judged when the camera is not at the side', () => assert.deepEqual(play([0, 0, -0.15, -0.15, -0.15], false, 0.2).faults, []));
test('only these exercises have a form coach', () => { assert.ok(coachFor('squat') && coachFor('pushup') && coachFor('deskPushup')); assert.equal(coachFor('curl'), null); });
