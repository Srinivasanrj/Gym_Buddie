import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTED, type ExerciseId, type Landmark } from '../src/engine.ts';
import { RepCounter } from '../src/counter.ts';
import { classify, FRAMES, INPUTS, KIND_NAMES, KINDS, proven, Recogniser, spot } from '../src/recognise.ts';
import { repPhase, simulate } from '../src/sim.ts';

// What the training program answers for four made-up inputs.
const WANT = [[0.29206, 0.0384, 0.03831, 0.08544, 0.05334, 0.02237, 0.30075, 0.02903, 0.05694, 0.03684, 0.04651], [0.21392, 0.11689, 0.24304, 0.08954, 0.05457, 0.06712, 0.04301, 0.01705, 0.05856, 0.04241, 0.05389], [0.24366, 0.027, 0.07777, 0.0436, 0.04926, 0.02999, 0.10396, 0.04489, 0.02005, 0.02051, 0.3393], [0.18525, 0.01837, 0.02574, 0.09395, 0.18245, 0.02723, 0.23509, 0.03653, 0.02032, 0.00942, 0.16564]];
const WANT_ALL = [[0.21916, 0.1072, 0.14309, 0.02868, 0.00113, 0.00397, 0.15841, 0.00208, 0.01272, 0.00448, 0.00466, 0.05094, 0.01284, 0.00417, 0.00475, 0.00498, 0.01715, 0.01464, 0.0271, 0.02838, 0.01249, 0.00952, 0.00837, 0.01097, 0.00388, 0.00205, 0.00913, 0.05976, 0.00404, 0.02926], [0.17372, 0.03714, 0.02704, 0.02058, 0.00598, 0.02965, 0.18686, 0.00673, 0.03156, 0.02196, 0.0583, 0.07954, 0.02049, 0.01232, 0.00157, 0.02485, 0.02404, 0.00848, 0.03156, 0.00747, 0.02593, 0.01169, 0.01301, 0.01086, 0.0096, 0.0121, 0.00247, 0.06311, 0.02047, 0.02093], [0.90417, 0.00159, 0.00357, 0.00683, 0.00013, 0.00268, 0.01352, 0.00356, 0.00161, 0.00093, 0.00672, 0.00735, 0.00346, 0.00275, 0.00085, 0.00615, 0.0027, 0.00078, 0.00155, 0.00344, 0.00136, 0.00163, 0.0043, 0.00126, 0.00042, 0.00625, 0.00058, 0.00148, 0.00449, 0.00391], [0.98571, 7e-05, 0.00035, 0.00369, 0.0, 0.0001, 0.00124, 0.00239, 4e-05, 4e-05, 9e-05, 0.00043, 9e-05, 0.00026, 9e-05, 8e-05, 0.00011, 0.00012, 0.00014, 0.00332, 0.00015, 5e-05, 0.00037, 0.00017, 7e-05, 9e-05, 2e-05, 3e-05, 0.00028, 0.00041]];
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
test('every exercise the camera counts can be recognised, and was checked on real people', () => { for (const id of Object.values(COUNTED)) assert.ok(KIND_NAMES[id!] && proven(id!)); });
test('workouts use only the names checked on real people', () => { assert.equal(KINDS.filter(proven).length, 11); assert.equal(classify(new Float32Array(FRAMES * INPUTS)).length, 11); assert.equal(classify(new Float32Array(FRAMES * INPUTS), true).length, KINDS.length); assert.ok(!proven('deadlift') && !proven(null)); });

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
