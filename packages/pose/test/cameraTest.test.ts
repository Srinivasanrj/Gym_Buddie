import test from 'node:test';
import assert from 'node:assert/strict';
import { CameraTest, judge, measureVideo, report, type Timed } from '../src/cameraTest.ts';
import { repPhase, simulate } from '../src/sim.ts';

const ASPECT = 9 / 16;
const film = (reps: number, fps: number, depth = 1): Timed[] => Array.from({ length: reps * 3 * fps + fps }, (_, i) => ({ landmarks: simulate('squat', i < reps * 3 * fps ? repPhase(i / fps, 3, depth) : 0, { aspect: ASPECT }), t: i / fps }));

test('counts the same squats at every speed the phone may run at', () => {
  for (const fps of [10, 15, 30]) {
    const m = measureVideo('squat', film(10, fps), ASPECT);
    assert.equal(m.reps, 10, `${fps} fps`);
    assert.ok(Math.abs(m.fps - fps) < 0.5);
    assert.ok(m.seen > 0.99);
  }
});
test('shallow squats are reported apart, not counted', () => {
  const m = measureVideo('squat', film(5, 30, 0.65), ASPECT);
  assert.deepEqual([m.reps, m.partial], [0, 5]);
});
test('leaving the picture lowers the visible share and drops the open rep', () => {
  const all = film(4, 30), m = measureVideo('squat', all.filter((f) => f.t < 4.5 || f.t > 7.5), ASPECT);
  assert.equal(m.reps, 2); // the first and the last; the two that were hidden are not guessed
  assert.ok(m.seen < 0.8);
  assert.ok(Math.abs(m.longestGap - 3) < 0.1);
});
test('standing up from a crouch is not a rep', () => {
  const m = measureVideo('squat', film(3, 30).filter((f) => f.t > 1.5), ASPECT); // first seen at the bottom
  assert.equal(m.reps, 2);
});
test('repeated and late frames are ignored', () => {
  const twice = film(3, 30).flatMap((f) => [f, f]), m = measureVideo('squat', twice, ASPECT);
  assert.equal(m.reps, 3);
  assert.ok(Math.abs(m.fps - 30) < 0.5);
});
test('says so when nobody is in view', () => {
  const run = new CameraTest('squat');
  run.frame(simulate('squat', 0, { aspect: ASPECT }), ASPECT, 0);
  assert.equal(run.message, null);
  run.tick(0.3); assert.equal(run.message, null);
  run.tick(1); assert.match(run.message!, /Step into view/);
  assert.equal(new CameraTest('squat').result().fps, 0);
});
test('the verdict is strict, and a video is not judged on speed', () => {
  const good = measureVideo('squat', film(10, 30), ASPECT);
  assert.equal(judge(good, 10, true).passed, true);
  assert.equal(judge(good, 11, true).passed, true);
  assert.match(judge(good, 12, true).problems[0], /Counted 10, but you did 12/);
  assert.match(judge({ ...good, fps: 9 }, 10, true).problems[0], /Too slow/);
  assert.equal(judge({ ...good, fps: 10 }, 10, false).passed, true);
  assert.match(judge({ ...good, seen: 0.5 }, 10, true).problems[0], /50%/);
  assert.equal(judge(new CameraTest('squat').result(), 0, true).passed, false);
});
test('the report adds up every wrong rep, also when mistakes cancel out', () => {
  const m = measureVideo('squat', film(10, 30), ASPECT);
  assert.match(report('Test phone', [{ exercise: 'squat', kind: 'live', measured: m, real: 11, engine: 'GPU' }, { exercise: 'curl', kind: 'video', measured: m, real: 9, engine: '15 fps' }]), /2 reps wrong out of 20/);
});
