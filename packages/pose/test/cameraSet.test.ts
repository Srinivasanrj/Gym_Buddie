import test from 'node:test';
import assert from 'node:assert/strict';
import { CameraSet } from '../src/cameraSet.ts';
import type { Landmark } from '../src/engine.ts';
import { CAMERA_PHRASES, setDone } from '../src/phrases.ts';
import { repPhase, simulate } from '../src/sim.ts';

const A = 16 / 9, FPS = 30;
// Plays a scene like the app does: pictures while someone is in view, a tick otherwise.
function play(...parts: { s: number; reps?: number; depth?: number; gone?: boolean; people?: number; pause?: boolean; change?: (l: Landmark[]) => Landmark[]; fps?: number; think?: number }[]) {
  const said: string[] = [], set = new CameraSet('squat', (x) => said.push(x));
  let t = 100;
  for (const p of parts) {
    if (p.pause) { set.pause(); t += p.s; continue; }
    const each = p.reps ? p.s / p.reps : 1;
    const fps = p.fps ?? FPS;
    for (let i = 0; i < p.s * fps; i++, t += 1 / fps) {
      if (p.gone) { set.tick(t); continue; }
      const lm = simulate('squat', p.reps ? repPhase(i / fps, each, p.depth) : 0, { aspect: A });
      set.frame(p.change ? p.change(lm) : lm, A, t, p.people, p.think);
    }
  }
  return { set, said };
}
const stand = { s: 2 };

test('checks the position, counts aloud, and ends the set by itself', () => {
  const { set, said } = play(stand, { s: 24, reps: 8 }, { s: 11 });
  assert.deepEqual(set.end, { reps: 8, sure: true });
  assert.deepEqual(said, ['Good. Start when you are ready.', '1', '2', '3', '4', '5', '6', '7', '8']);
});
test('walking away ends the set sooner', () => assert.deepEqual(play(stand, { s: 15, reps: 5 }, { s: 4.5, gone: true }).set.end, { reps: 5, sure: true }));
test('a breath between reps does not end the set', () => assert.equal(play(stand, { s: 9, reps: 3 }, { s: 7 }, { s: 6, reps: 2 }).set.view.reps, 5));
test('never ends or saves before the first rep', () => {
  const { set } = play(stand, { s: 30 }, { s: 20, gone: true });
  assert.equal(set.end, null);
  assert.match(set.view.message, /light/);
});
test('an interrupted set is not trusted', () => {
  assert.deepEqual(play(stand, { s: 9, reps: 3 }, { s: 2, gone: true }, { s: 6, reps: 2 }, { s: 11 }).set.end, { reps: 5, sure: false });
  const call = play(stand, { s: 9, reps: 3 }, { s: 60, pause: true }, { s: 2 }).set; // a phone call
  assert.deepEqual([call.end, call.view.reps, call.view.sure], [null, 3, false]);
});
test('a pause before the first rep loses nothing', () => assert.deepEqual(play(stand, { s: 60, pause: true }, { s: 1 }, { s: 9, reps: 3 }, { s: 11 }).set.end, { reps: 3, sure: true }));
test('a second person is pointed out, and the count is then checked with the user', () => {
  const { set, said } = play(stand, { s: 6, reps: 2 }, { s: 6, reps: 2, people: 2 }, { s: 11 });
  assert.deepEqual(set.end, { reps: 4, sure: false });
  assert.equal(said.filter((x) => /someone else/.test(x)).length, 1);
  assert.equal(play({ s: 4, people: 2 }).set.view.phase, 'place');
  assert.equal(play(stand, { s: 3, reps: 1 }, { s: 0.3, people: 2 }).set.view.sure, true); // one odd picture is ignored
});
test('shallow squats are named, not counted', () => {
  const { set, said } = play(stand, { s: 9, reps: 3, depth: 0.65 });
  assert.equal(set.view.reps, 0);
  assert.match(said.at(-1)!, /Not counted\. Go lower/);
});
test('says what is wrong with the position, without repeating itself all the time', () => {
  const { said } = play({ s: 7, change: (l) => l.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.4, y: 0.6 + (p.y - 0.6) * 0.4 })) });
  assert.deepEqual(said, ['Come closer to the camera.']);
});
test('a slow or hot device is pointed out once, and the count is then checked with the user', () => {
  const { set, said } = play(stand, { s: 6, reps: 2 }, { s: 12, reps: 4, fps: 7 }, { s: 11, fps: 7 });
  assert.equal(set.end!.sure, false);
  assert.equal(said.filter((x) => /slow or hot/.test(x)).length, 1);
  assert.deepEqual(play({ s: 4, fps: 7 }, { s: 4 }, { s: 9, reps: 3 }, { s: 11 }).set.end, { reps: 3, sure: true }); // recovered before the first rep
  assert.deepEqual(play({ ...stand, fps: 12 }, { s: 15, reps: 5, fps: 12 }, { s: 11, fps: 12 }).set.end, { reps: 5, sure: true });
});
test('a device that needs a second for each picture is called slow, not empty', () => assert.match(play({ s: 8, fps: 1, think: 900 }).set.view.message, /slow or hot/));

for (const [id, partial, half] of [['pushup', /Not counted\. Bring your chest/, 0.65], ['curl', /Not counted\. Curl all the way/, 0.5]] as const) test(`${id}: counts a set, times each rep, names half reps, and ends when the user gets up`, () => {
  const said: string[] = [], set = new CameraSet(id, (x) => said.push(x));
  let t = 10;
  const go = (s: number, at: (i: number) => Landmark[]) => { for (let i = 0; i < s * FPS; i++, t += 1 / FPS) set.frame(at(i / FPS), A, t); };
  go(2, () => simulate(id, 0, { aspect: A }));
  go(18, (s) => simulate(id, repPhase(s, 3), { aspect: A }));
  go(9, (s) => simulate(id, repPhase(s, 3, half), { aspect: A }));
  assert.equal(set.view.reps, 6);
  assert.match(said.at(-1)!, partial);
  assert.equal(set.repSeconds.length, 6);
  assert.ok(set.repSeconds.every((s) => s > 1.5 && s < 3), String(set.repSeconds));
  go(12, () => simulate(id === 'pushup' ? 'curl' : id, 0, { aspect: A })); // stands up, arms down
  assert.deepEqual(set.end, { reps: 6, sure: true });
});
test('someone standing up is not taken for a push-up', () => {
  const set = new CameraSet('pushup', () => {});
  for (let i = 0; i < 300; i++) set.frame(simulate('curl', repPhase(i / 30, 3), { aspect: A }), A, i / 30);
  assert.deepEqual([set.view.phase, set.view.reps], ['place', 0]);
});
test('starting without waiting loses no reps', () => {
  const said: string[] = [], set = new CameraSet('squat', (x) => said.push(x));
  const film = (from: number, to: number, seen: (i: number) => void = () => {}) => { for (let i = from * FPS; i < to * FPS; i++) { set.frame(simulate('squat', repPhase(i / FPS, 2), { aspect: A }), A, i / FPS); seen(i); } };
  set.recognised(); // nothing to count yet
  film(0, 2.5);
  assert.deepEqual([set.view.phase, set.view.reps], ['place', 0]); // one rep can be a movement on the way to the place
  film(2.5, 6);                                                    // two in a row start the counting
  assert.deepEqual([set.view.phase, set.view.reps, set.view.sure, set.repSeconds.length], ['count', 3, true, 3]);
  film(6, 16);
  assert.equal(set.view.reps, 8);
  assert.deepEqual(said.slice(-6), ['3', '4', '5', '6', '7', '8']);
  for (let i = 0; i < 11 * FPS; i++) set.frame(simulate('squat', 0, { aspect: A }), A, 16 + i / FPS);
  assert.deepEqual(set.end, { reps: 8, sure: true });
});

test('a close camera without the feet or knees in the picture still counts, and asks about the number', () => {
  for (const hidden of [[27, 28, 29, 30, 31, 32], [25, 26, 27, 28, 29, 30, 31, 32]]) {
    const set = new CameraSet('squat', () => {});
    for (let i = 0; i < 16 * FPS; i++) set.frame(simulate('squat', repPhase(i / FPS, 2), { aspect: A }).map((p, k) => (hidden.includes(k) ? { ...p, visibility: 0.1 } : p)), A, i / FPS);
    assert.deepEqual([set.view.phase, set.view.reps, set.view.sure], ['count', 8, false]);
  }
});
test('remembers when each rep was, and how full it was, for the reel', () => {
  const { set } = play(stand, { s: 9, reps: 3 }, { s: 3, reps: 1, depth: 1.15 }, { s: 11 });
  assert.equal(set.marks.length, set.end!.reps);
  assert.ok(set.marks.every((m, i) => m.size >= 1 && (!i || m.at > set.marks[i - 1].at)));
  // The same when the user begins at once, before the position was checked.
  const early = play({ s: 12, reps: 4 }, { s: 11 }).set;
  assert.deepEqual([early.marks.length, early.repSeconds.length], [early.end!.reps, early.end!.reps]);
});
test('stops at 10 reps, also when the user goes on', () => {
  const said: string[] = [], set = new CameraSet('squat', (x) => said.push(x), 10);
  for (let i = 0; i < 40 * FPS; i++) set.frame(simulate('squat', i < 2 * FPS ? 0 : repPhase(i / FPS - 2, 3), { aspect: A }), A, i / FPS);
  assert.deepEqual([set.end, set.view.reps, set.view.message, set.marks.length], [{ reps: 10, sure: true }, 10, 'Take rest', 10]);
  assert.equal(said.at(-1), '9', 'the app itself then says: 10 reps. Take rest.');
  assert.ok(CAMERA_PHRASES.includes(setDone(10)));
});
