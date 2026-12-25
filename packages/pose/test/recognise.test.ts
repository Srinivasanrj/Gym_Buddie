import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTED, type ExerciseId, type Landmark } from '../src/engine.ts';
import { RepCounter } from '../src/counter.ts';
import { classify, FRAMES, INPUTS, KIND_NAMES, KINDS, Recogniser, spot } from '../src/recognise.ts';
import { repPhase, simulate } from '../src/sim.ts';

// What the training program answers for four made-up inputs.
const WANT = [[0.29206, 0.0384, 0.03831, 0.08544, 0.05334, 0.02237, 0.30075, 0.02903, 0.05694, 0.03684, 0.04651], [0.21392, 0.11689, 0.24304, 0.08954, 0.05457, 0.06712, 0.04301, 0.01705, 0.05856, 0.04241, 0.05389], [0.24366, 0.027, 0.07777, 0.0436, 0.04926, 0.02999, 0.10396, 0.04489, 0.02005, 0.02051, 0.3393], [0.18525, 0.01837, 0.02574, 0.09395, 0.18245, 0.02723, 0.23509, 0.03653, 0.02032, 0.00942, 0.16564]];
test('the app gives the same answers as the training program', () => WANT.forEach((want, n) => {
  const x = new Float32Array(FRAMES * INPUTS);
  for (let t = 0; t < FRAMES; t++) for (let j = 0; j < INPUTS; j++) x[t * INPUTS + j] = Math.sin(t * 0.21 * (n + 1) + j * 0.7) * 0.4 + Math.cos(j * 1.3 + n) * 0.3;
  classify(x).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-3, `${n} ${KINDS[i]}: ${v}, not ${want[i]}`));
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
  const seen = spot(film('press', 12, 15), 16 / 9);
  assert.deepEqual(seen.map((s) => s.kind), ['press']);
  assert.deepEqual(spot([], 1), []);
});
test('every exercise the camera counts can also be recognised', () => { for (const id of Object.values(COUNTED)) assert.ok(KIND_NAMES[id!]); });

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
