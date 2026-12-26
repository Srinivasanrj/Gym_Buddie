import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExerciseId, Landmark } from '../src/engine.ts';
import { AnyCounter, spot, TIMED } from '../src/any.ts';
import { checked, COUNTED, MORE, RepCounter, RULES, tipFor } from '../src/counter.ts';
import { CameraSet } from '../src/cameraSet.ts';
import { classify, FRAMES, INPUTS, KIND_NAMES, KINDS, proven, Recogniser } from '../src/recognise.ts';
import { repPhase, simulate } from '../src/sim.ts';

// What the training program answers for four made-up inputs.
const WANT = [[0.38267, 0.0562, 0.19057, 0.07065, 0.07261, 0.02374, 0.11808, 0.01253, 0.03162, 0.01602, 0.02529], [0.14821, 0.0198, 0.0711, 0.40611, 0.17815, 0.0347, 0.05993, 0.01046, 0.0422, 0.00572, 0.02362], [0.30464, 0.05887, 0.02747, 0.05878, 0.22718, 0.06739, 0.13627, 0.03088, 0.03315, 0.01415, 0.04123], [0.8181, 0.00632, 0.0052, 0.00773, 0.04941, 0.00364, 0.08112, 0.00839, 0.00419, 0.00163, 0.01426]];
const WANT_ALL = [[0.17829, 0.0029, 0.41806, 0.0011, 0.00109, 0.00102, 0.08519, 0.00655, 0.00236, 0.0082, 0.00798, 0.00563, 0.0204, 0.00115, 0.00138, 0.00403, 0.02032, 0.00278, 0.00371, 0.00376, 0.00244, 0.02987, 0.00132, 0.00697, 0.0006, 0.00178, 0.03116, 0.00599, 0.00144, 0.00067, 0.00995, 0.02522, 0.01502, 0.01273, 0.02305, 0.00232, 0.01801, 0.00783, 0.00812, 0.01959], [0.45606, 0.00409, 0.36793, 0.00135, 0.01201, 0.00655, 0.0044, 0.00164, 0.00246, 0.00609, 0.02433, 0.0032, 0.00254, 0.00237, 0.00111, 0.00215, 0.00757, 0.00102, 0.00245, 0.00333, 0.00286, 0.00187, 0.00117, 0.00203, 0.00086, 0.00199, 0.0073, 0.00516, 0.00223, 0.00374, 0.00202, 0.00221, 0.0089, 0.00273, 0.00717, 0.00272, 0.00818, 0.0054, 0.00691, 0.01189], [0.69385, 0.0061, 0.01096, 0.00157, 0.14983, 0.0056, 0.00407, 0.00222, 0.00048, 0.00218, 0.02332, 0.00283, 0.00212, 0.00382, 0.00254, 0.00072, 0.00267, 0.00639, 0.00148, 0.00272, 0.00225, 0.0015, 0.00096, 0.00442, 0.00267, 0.00076, 0.0029, 0.00092, 0.00401, 0.00501, 0.00926, 0.00407, 0.00403, 0.00228, 0.00548, 0.00386, 0.00568, 0.0043, 0.00306, 0.00715], [0.95351, 0.00211, 0.00049, 0.00029, 0.00626, 0.00328, 0.00794, 0.00295, 0.00016, 5e-05, 0.00076, 0.0007, 0.00091, 0.00039, 0.00113, 0.00059, 0.00021, 0.00198, 0.00078, 0.00043, 0.00065, 0.00129, 0.00034, 0.00067, 0.00022, 0.00054, 0.00069, 0.00015, 0.00032, 0.00072, 0.00047, 0.00094, 0.00053, 0.00039, 0.00125, 0.00054, 0.00077, 0.00277, 0.00068, 0.00118]];
for (const all of [false, true]) test(`the app gives the same answers as the training program, ${all ? 'all exercises' : 'proven ones'}`, () => (all ? WANT_ALL : WANT).forEach((want, n) => {
  const x = new Float32Array(FRAMES * INPUTS);
  for (let t = 0; t < FRAMES; t++) for (let j = 0; j < INPUTS; j++) x[t * INPUTS + j] = Math.sin(t * 0.21 * (n + 1) + j * 0.7) * 0.4 + Math.cos(j * 1.3 + n) * 0.3;
  classify(x, all).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-3, `${n} ${KINDS[i]}: ${v}, not ${want[i]}`));
}));

const film = (id: ExerciseId, seconds: number, fps: number, from = 0, aspect = 16 / 9) => Array.from({ length: seconds * fps }, (_, i) => ({ t: from + i / fps, landmarks: simulate(id, repPhase(i / fps, 3), { aspect }) }));
function watch(frames: { t: number; landmarks: Landmark[] }[], aspect = 16 / 9) {
  const eyes = new Recogniser(), kinds: (string | null)[] = [];
  for (const f of frames) if (eyes.frame(f.landmarks, aspect, f.t)) kinds.push(eyes.kind);
  return { eyes, kinds };
}
test('an early guess comes first, and is not given as an answer', () => {
  const eyes = new Recogniser();
  let guess = 0, sure = 0;
  for (const f of film('press', 9, 30)) { eyes.frame(f.landmarks, 16 / 9, f.t); if (eyes.maybe === 'press') guess ||= f.t; if (eyes.kind === 'press') sure ||= f.t; }
  assert.ok(guess >= 1 && guess < 3 && sure >= guess && sure < 5, `${guess}, ${sure}`);
});
test('a body lost for half a second does not start everything again', () => {
  const { eyes } = watch(film('curl', 9, 30).filter((f) => f.t < 8 || f.t > 8.5));
  assert.equal(eyes.kind, 'curl');
});
test('needs several equal looks before it says anything, and forgets after a gap', () => {
  const { eyes, kinds } = watch(film('press', 12, 30));
  assert.deepEqual(kinds.slice(0, 2), [null, null]);
  assert.equal(kinds.at(-1), 'press');
  eyes.frame(simulate('curl', 0), 16 / 9, 20);
  assert.equal(eyes.kind, null);
});
test('the answer does not depend on the speed of the device or the shape of the picture', () => {
  for (const fps of [10, 15, 30]) assert.equal(watch(film('press', 9, fps)).eyes.kind, 'press', `${fps}`);
  assert.equal(watch(film('press', 9, 30, 0, 9 / 16), 9 / 16).eyes.kind, 'press');
});
test('a video is told as a list of exercises', () => {
  const seen = spot(film('curl', 12, 15), 16 / 9); // the bigger network is not sure about the drawn press
  assert.deepEqual(seen.map((s) => s.kind), ['curl']);
  assert.deepEqual(spot([], 1), []);
});
test('every exercise the camera counts can be recognised, and what was not checked on real people is not trusted', () => {
  for (const id of Object.values(COUNTED)) { const kind = id === 'chairSquat' ? 'squat' : id!; assert.ok(KIND_NAMES[kind] && tipFor(id!)); if (checked(id!)) assert.ok(proven(kind)); }
  assert.equal(new CameraSet('squat', () => {}).view.sure, true);
  assert.equal(new CameraSet('deadlift', () => {}).view.sure, false);
});
test('every name can be counted or timed', () => { for (const k of KINDS) if (k !== 'none') assert.notEqual(k in RULES, TIMED.includes(k), k); assert.equal(Object.keys(RULES).length, 6 + MORE.length); });
test('names an exercise and counts it, also the reps done before the name was clear', () => {
  const all = new AnyCounter();
  for (const f of film('curl', 30, 15)) all.frame(f.landmarks, 16 / 9, f.t);
  assert.equal(all.now?.kind, 'curl');
  assert.equal(all.now?.reps, 10);
  assert.equal(all.sets.length, 1);
  for (let i = 0; i < 300; i++) all.frame(simulate('curl', 0, { aspect: 16 / 9 }), 16 / 9, 30 + i / 15); // stands still: the number stays
  assert.equal(all.now?.reps, 10);
  for (const f of film('curl', 15, 15, 50)) all.frame(f.landmarks, 16 / 9, f.t); // a new set starts again from 1
  assert.deepEqual(all.sets.map((s) => s.reps), [10, 5]);
});
test('a sit-up counts at the top, from the very first one', () => {
  const lying = (k: number) => { const l = simulate('squat', 0, { aspect: 16 / 9 }), a = (k * 80 * Math.PI) / 180; for (const i of [23, 24]) l[i] = { x: 0.5, y: 0.8, visibility: 0.95 }; for (const i of [11, 12]) l[i] = { x: 0.5 - (0.3 * Math.cos(a) * 9) / 16, y: 0.8 - 0.3 * Math.sin(a), visibility: 0.95 }; return l; };
  const c = new RepCounter('situp'); let n = 0;
  const play = (from: number, s: number, k: (t: number) => number) => { for (let i = 0; i < s * 15; i++) for (const e of c.update(lying(k(i / 15)), 16 / 9, from + i / 15).events) if (e.type === 'rep') n++; };
  play(0, 6, () => 0); assert.equal(n, 0);
  play(6, 9, (t) => repPhase(t, 3)); assert.equal(n, 3);
  play(15, 3, () => 0.1); assert.equal(n, 3);
});
test('only names checked on real people are proven', () => { assert.equal(KINDS.filter(proven).length, 11); assert.equal(classify(new Float32Array(FRAMES * INPUTS)).length, 11); assert.equal(classify(new Float32Array(FRAMES * INPUTS), true).length, KINDS.length); assert.ok(!proven('deadlift') && !proven(null)); });

const count = (id: ExerciseId, frames: { t: number; landmarks: Landmark[] }[]) => { const c = new RepCounter(id); return frames.flatMap((f) => c.update(f.landmarks, 16 / 9, f.t).events).map((e) => e.type); };
for (const id of ['squat', 'pushup', 'curl', 'press', 'lunge', 'row'] as const) test(`${id}: counts every rep, slow or fast`, () => {
  for (const each of [1.5, 3, 5]) {
    const frames = Array.from({ length: (each * 6 + 1) * 30 }, (_, i) => ({ t: i / 30, landmarks: simulate(id, i / 30 < each * 6 ? repPhase(i / 30, each) : 0, { aspect: 16 / 9 }) }));
    assert.deepEqual(count(id, frames), Array(6).fill('rep'), `${each} s a rep`);
  }
});
test('one-arm rows are counted, while the other hand rests', () => {
  const still = simulate('row', 0, { aspect: 16 / 9 });
  for (const rest of [[13, 15], [14, 16]]) assert.equal(count('row', film('row', 15, 30).map((f) => ({ ...f, landmarks: f.landmarks.map((p, i) => (rest.includes(i) ? still[i] : p)) }))).length, 5);
});
test('lowering the weights after a press is not a rep', () => {
  // From the shoulders, the hands go down until the arms hang straight.
  const at = simulate('press', 0, { aspect: 16 / 9 }), low = (k: number) => at.map((p, i) => { const s = at[i % 2 ? 11 : 12], to = i === 15 || i === 16 ? 0.28 : 0.14; return i >= 13 && i <= 16 ? { ...p, x: p.x + (s.x - p.x) * k, y: p.y + (s.y + to - p.y) * k } : p; });
  const c = new RepCounter('press'), events: string[] = [];
  for (let i = 0; i < 90; i++) for (const e of c.update(simulate('press', repPhase(i / 30, 3), { aspect: 16 / 9 }), 16 / 9, i / 30).events) events.push(e.type);
  for (let i = 0; i < 90; i++) for (const e of c.update(low(Math.min(1, i / 45)), 16 / 9, 3 + i / 30).events) events.push(e.type);
  assert.deepEqual(events, ['rep']);
});
