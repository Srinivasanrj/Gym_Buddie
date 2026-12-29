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
const WANT_ALL = [[0.23109, 0.00102, 0.05146, 0.00433, 0.00084, 0.00504, 0.57538, 0.00162, 0.00208, 0.00204, 0.00163, 0.00312, 0.00132, 0.00485, 0.00159, 0.00194, 0.0295, 0.00906, 0.00317, 0.00315, 0.00759, 0.00113, 0.00412, 0.00084, 0.00104, 0.00224, 0.00063, 0.00183, 0.00406, 0.00145, 0.00701, 0.00217, 0.00387, 0.00415, 0.00122, 0.00461, 0.00292, 0.00167, 0.00511, 0.0081], [0.56955, 0.00055, 0.00758, 0.00338, 0.00083, 0.00192, 0.31007, 0.00087, 0.00218, 0.00114, 0.00274, 0.00397, 0.0044, 0.00236, 0.00102, 0.00445, 0.01498, 0.002, 0.00225, 0.00369, 0.00331, 0.00285, 0.00307, 0.00078, 0.0009, 0.00193, 0.00376, 0.00245, 0.00231, 0.00081, 0.00855, 0.00225, 0.00192, 0.00378, 0.00394, 0.0029, 0.00512, 0.00199, 0.00242, 0.00503], [0.76831, 0.00024, 0.01149, 0.00059, 0.00242, 0.003, 0.16068, 0.00035, 0.00326, 0.00012, 0.00285, 0.00157, 0.00127, 0.00087, 0.00062, 0.00202, 0.0016, 0.00055, 0.0038, 0.00196, 0.0061, 0.00109, 0.00151, 0.00063, 0.00039, 0.00186, 0.00048, 0.0015, 0.00114, 0.00081, 0.00442, 0.00176, 0.0016, 0.0015, 0.00125, 0.00088, 0.00167, 0.0016, 0.00105, 0.00123], [0.99585, 0.00046, 0.00019, 7e-05, 3e-05, 0.00051, 6e-05, 2e-05, 6e-05, 0.0, 7e-05, 0.00014, 0.00048, 3e-05, 1e-05, 1e-05, 1e-05, 1e-05, 7e-05, 0.0005, 0.00043, 0.0, 9e-05, 0.0, 3e-05, 0.00014, 9e-05, 1e-05, 1e-05, 0.00013, 0.0001, 3e-05, 2e-05, 2e-05, 9e-05, 4e-05, 1e-05, 0.00013, 3e-05, 0.0]];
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
// Side-on: the body hides the farther arm. k: 0 with the hand in front, 1 with the hand beside the body.
const sideOn = (k: number, hidden: boolean) => { const l: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 })), put = (i: number, x: number, y: number, seen = true) => { l[i] = { x: 0.5 + (x * 9) / 16, y, visibility: seen ? 0.95 : 0.1 }; };
  for (const s of [0, 1]) { const seen = s === 0 || !hidden, z = s * 0.02; put(11 + s, z, 0.3); put(13 + s, z + 0.14 * (1 - k), 0.31, seen); put(15 + s, z + 0.28 * (1 - k), 0.32, seen); put(23 + s, z, 0.6); put(25 + s, z, 0.77); put(27 + s, z, 0.94); }
  return l; };
for (const id of ['pullApart', 'fly', 'rearFly'] as const) test(`${id}: still counts when the body hides one arm`, () => {
  const c = new RepCounter(id); let n = 0;
  for (let i = 0; i < 18 * 15; i++) n += c.update(sideOn(repPhase(i / 15, 3), true), 16 / 9, i / 15).events.filter((e) => e.type === 'rep').length;
  assert.ok(Math.abs(n - 6) <= 1, `${n} instead of 6`);
});
test('an arm that flickers for a moment does not lose a rep or add one', () => {
  const c = new RepCounter('pullApart'); let n = 0;
  for (let i = 0; i < 18 * 15; i++) n += c.update(sideOn(repPhase(i / 15, 3), i % 45 >= 5), 16 / 9, i / 15).events.filter((e) => e.type === 'rep').length;
  assert.ok(Math.abs(n - 6) <= 1, `${n} instead of 6`);
});
