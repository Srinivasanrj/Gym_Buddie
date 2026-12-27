import test from 'node:test';
import assert from 'node:assert/strict';
import type { Landmark } from '../src/engine.ts';
import { FORM_CUES, FORM_FIXED, FormCoach, formLine, RepWatcher, viewOf, type FormModel, type FormRep } from '../src/form.ts';
import { FORM_MODEL } from '../src/formModel.ts';

// A person from the front. down: 0 standing, 1 deep.
function body(down: number): Landmark[] {
  const l: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.2, visibility: 1 })), put = (i: number, x: number, y: number) => { l[i] = { x: 0.5 + (i % 2 ? x : -x), y, visibility: 1 }; };
  for (const i of [11, 12]) put(i, 0.05, 0.3 + 0.2 * down);
  for (const i of [23, 24]) put(i, 0.03, 0.55 + 0.2 * down);
  for (const i of [25, 26]) put(i, 0.04 + 0.03 * down, 0.72 + 0.03 * down);
  for (const i of [27, 28, 29, 30, 31, 32]) put(i, 0.04, 0.9);
  return l;
}
const squats = (n: number, fps: number, depth = 1) => Array.from({ length: Math.round((n * 3 + 2) * fps) }, (_, i) => { const t = i / fps, p = t - 1; return { t, l: body(p < 0 || p > n * 3 ? 0 : depth * Math.max(0, Math.sin((p % 3) / 3 * Math.PI)) ** 2) }; });
const watch = (frames: { t: number; l: Landmark[] | null }[]) => { const w = new RepWatcher(); return frames.flatMap(({ t, l }) => w.frame(l, 16 / 9, t) ?? []); };

test('finds every squat, at 30, 15 and 10 pictures a second', () => { for (const fps of [30, 15, 10]) assert.equal(watch(squats(6, fps)).length, 6, `${fps}`); });
test('standing still, small movements and nobody in view are no squats', () => {
  assert.equal(watch(squats(5, 30, 0)).length, 0); assert.equal(watch(squats(5, 30, 0.2)).length, 0);
  assert.equal(watch(squats(3, 30).map((f) => ({ ...f, l: null }))).length, 0);
});

// One made-up detector: the first measurement is 10 more than usual.
const one = FORM_MODEL.views.front[0].weights.map((_, k) => (k === 0 ? 1 : 0));
const tiny: FormModel = { cuts: [0.3, 0.6], views: { front: [{ fault: 'KNEES_INSIDE', weights: one, bias: -10 }], diag: [], side: [] } };
const rep = (first: number, width = 0.8): FormRep => ({ from: 0, to: 1, width, features: one.map((_, k) => (k === 0 ? first : 0)) });
const say = (reps: FormRep[]) => { const c = new FormCoach(tiny); return reps.map((r) => c.judge(r).say); };

test('learns from two reps, lets one odd rep go, corrects, waits a rep, and praises the fix', () => {
  const cue = `${FORM_CUES.KNEES_INSIDE}.`;
  assert.deepEqual(say([rep(100), rep(100), rep(120), rep(105), rep(120), rep(120), rep(120), rep(120), rep(100), rep(100), rep(100)]), [null, null, null, null, null, cue, null, cue, null, FORM_FIXED, null]);
});
test('one odd rep keeps what was learned, a turned camera starts again', () => {
  const c = new FormCoach(tiny);
  for (const r of [rep(100), rep(100), rep(100, 0.4), rep(120)]) c.judge(r);
  assert.deepEqual(c.faults, [null, 'KNEES_INSIDE']);
  const d = new FormCoach(tiny);
  assert.equal([rep(100), rep(100), rep(200, 0.45), rep(200, 0.45)].map((r) => d.judge(r).learned).at(-1), 2);
  assert.equal(d.judge(rep(200, 0.45)).fault, null);
});
test('the model fits the measurements, and stays silent about what an angle cannot show', () => {
  for (const [view, list] of Object.entries(FORM_MODEL.views)) for (const d of list) { assert.equal(d.weights.length, 75, view); assert.ok(d.bias < 0 && d.weights.every(Number.isFinite)); }
  assert.ok(!FORM_MODEL.views.side.some((d) => d.fault === 'KNEES_INSIDE' || d.fault === 'TORSO_TO_SIDE'));
  assert.deepEqual([0.1, 0.45, 0.9].map((w) => viewOf(w, [0.3, 0.6])), ['side', 'diag', 'front']);
});
test('a chest that drops is seen from the side, not from the front', () => {
  const lean = (more: number, width: number): FormRep => ({ ...rep(0, width), features: one.map((_, k) => (k === 6 ? 30 + more : 0)) });
  for (const [width, want] of [[0.1, 'CHEST_DROPPING'], [0.8, null]] as const) { const c = new FormCoach(tiny); for (const more of [0, 0, 10, 15]) c.judge(lean(more, width)); assert.deepEqual(c.faults, [null, want]); }
});
test('the report counts good reps and names the most common mistake', () => {
  assert.equal(formLine([]), null);
  assert.equal(formLine([null, 'KNEES_INSIDE', null]), 'Form: 3 of 3 checked reps looked good.');
  assert.equal(formLine([null, null]), 'Form: 2 of 2 checked reps looked good.');
  assert.equal(formLine([null, 'LIFTED_HEELS', 'LIFTED_HEELS', 'KNEES_INSIDE']), 'Form: 1 of 4 checked reps looked good. Work on this: keep your heels down.');
});
