import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, FormTracker, standardProfile, type ExerciseId, type Landmark, type Profile, type RepEvent } from '../src/engine.ts';
import { adjustProfile, correctSet, reportOptions } from '../src/feedback.ts';
import { PositionCheck } from '../src/position.ts';
import { Setup } from '../src/setup.ts';
import { repPhase, simulate } from '../src/sim.ts';
import type { SetRecord } from '../src/coach.ts';

const IDS = Object.keys(EXERCISES) as ExerciseId[];
let seed = 11;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.008;
const noisy = (lm: Landmark[]) => lm.map((p) => ({ ...p, x: p.x + noise(), y: p.y + noise() }));
type Person = { depth?: number; fault?: string; seconds?: number };

function learn(id: ExerciseId, { depth = 1, fault, seconds = 4 }: Person = {}) {
  const setup = new Setup(id), notes: string[] = [];
  for (let i = 0; i < seconds * 3.2 * 30; i++) {
    const out = setup.update(noisy(simulate(id, repPhase(i / 30, seconds, depth), { fault })), 4 / 3, i / 30);
    if (out.note) notes.push(out.note);
    if (out.profile) return { profile: out.profile, notes };
  }
  return { profile: null, notes };
}
function train(id: ExerciseId, profile: Profile, { depth = 1, fault, seconds = 3 }: Person = {}) {
  const tr = new FormTracker(id, profile), events: RepEvent[] = [];
  for (let i = 0; i < seconds * 5 * 30 + 15; i++) events.push(...tr.update(noisy(simulate(id, i < seconds * 150 ? repPhase(i / 30, seconds, depth) : 0, { fault })), 4 / 3, i / 30).events);
  return events.flatMap((e) => (e.type === 'rep' ? [e] : []));
}

for (const id of IDS) {
  test(`${id}: a full-range person keeps the standard depth`, () => {
    const { profile } = learn(id);
    assert.ok(profile);
    assert.equal(profile.target, EXERCISES[id].target);
    const reps = train(id, profile);
    assert.equal(reps.length, 5);
    assert.ok(reps.every((r) => r.clean));
  });
  test(`${id}: someone with less range is counted after setup`, () => {
    const depth = 0.78, before = train(id, standardProfile(id), { depth }).length;
    const { profile } = learn(id, { depth });
    assert.ok(profile);
    assert.equal(train(id, profile, { depth }).length, 5);
    assert.ok(before <= 5);
  });
  test(`${id}: half reps cannot be taught as full reps`, () => {
    const { profile, notes } = learn(id, { depth: 0.5 });
    assert.equal(profile, null);
    assert.match(notes[0], /too small/);
  });
  for (const f of EXERCISES[id].faults) test(`${id}: bad form in setup is still caught (${f.id})`, () => {
    const { profile } = learn(id, { fault: f.id });
    assert.ok(profile);
    assert.ok(profile.limits[f.id] <= f.limit + f.slack);
    const reps = train(id, profile, { fault: f.id });
    assert.equal(reps.length, 5);
    assert.ok(reps.every((r) => r.faults.includes(f.id)));
  });
}
test('limited range is really missed without setup', () => {
  assert.equal(train('squat', standardProfile('squat'), { depth: 0.75 }).length, 0);
  assert.equal(train('squat', learn('squat', { depth: 0.75 }).profile!, { depth: 0.75 }).length, 5);
});
test('rushed setup reps are refused', () => assert.match(learn('squat', { seconds: 0.8 }).notes[0], /Slower/));

function check(id: ExerciseId, change: (lm: Landmark[]) => Landmark[] = (lm) => lm, phase = 0, aspect = 4 / 3) {
  const c = new PositionCheck(id);
  let out = c.update(null, aspect, 0);
  for (let i = 1; i <= 60; i++) out = c.update(change(simulate(id, phase, { aspect })), aspect, i / 30);
  return out;
}
const move = (dx: number, scale = 1) => (lm: Landmark[]) => lm.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * scale + dx, y: 0.6 + (p.y - 0.6) * scale }));
for (const id of IDS) test(`${id}: a good position passes`, () => assert.deepEqual(check(id), { passed: true, problem: null }));
test('position check names the problem', () => {
  assert.match(check('squat', move(0, 0.4)).problem!, /closer/);
  assert.match(check('squat', move(0.49)).problem!, /edge/);
  assert.match(check('squat', (lm) => lm.map((p, i) => (i === 27 || i === 28 ? { ...p, visibility: 0.1 } : p))).problem!, /can't see your feet\./);
  assert.match(check('pushup', (lm) => lm.map((p, i) => (i === 12 ? { ...p, x: p.x - 0.15, y: p.y + 0.1 } : p))).problem!, /side-on/);
  assert.equal(check('curl', (lm) => lm.map((p, i) => ([11, 13, 15].includes(i) ? { ...p, x: p.x + 0.12 } : [23, 25, 27].includes(i) ? { ...p, x: p.x + 0.09 } : p))).problem, null); // from the front is fine too
  assert.match(check('press', (lm) => lm.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.3 }))).problem!, /face the camera/);
  assert.match(check('press', (lm) => lm.map((p) => ({ ...p, y: p.y - 0.2 }))).problem!, /above your head/);
  assert.match(check('squat', undefined, 1).problem!, /start position/);
});

const set: SetRecord = { at: 1, exercise: 'squat', goal: 5, reps: 3, clean: 1, faults: { chest: 2, fast: 1, partial: 1 }, repFaults: [[], ['chest', 'fast'], ['chest']] };
test('feedback corrects the set', () => {
  assert.deepEqual(reportOptions(set).map((o) => o.report), ['chest', 'fast', 'partial', 'missed', 'extra']);
  const summary = (r: string) => { const s = correctSet(set, r); return [s.reps, s.clean, s.faults]; };
  assert.deepEqual(summary('chest'), [3, 2, { fast: 1, partial: 1 }]);
  assert.deepEqual(summary('partial'), [4, 2, { chest: 2, fast: 1 }]);
  assert.deepEqual(summary('missed'), [4, 2, { chest: 2, fast: 1, partial: 1 }]);
  assert.deepEqual(summary('extra'), [2, 1, { chest: 1, fast: 1, partial: 1 }]);
});
test('repeated feedback can never remove a rule', () => {
  for (const id of IDS) for (const report of [...EXERCISES[id].faults.map((f) => f.id), 'fast', 'partial', 'missed']) {
    let profile = standardProfile(id), changed = true, n = 0;
    while (changed && n++ < 50) ({ profile, changed } = adjustProfile(id, profile, report));
    assert.ok(n > 1 && n < 50, `${id} ${report} stops`);
    const fault = EXERCISES[id].faults.find((f) => f.id === report);
    if (fault) assert.ok(train(id, profile, { fault: report }).every((r) => r.faults.includes(report)), `${id} ${report} still caught`);
    assert.equal(train(id, profile, { depth: 0.5 }).length, 0, `${id} half reps still refused after ${report}`);
  }
});
test('extra-rep feedback undoes loosening but is never stricter than standard', () => {
  const loose = adjustProfile('squat', standardProfile('squat'), 'missed').profile;
  const back = adjustProfile('squat', loose, 'extra').profile;
  assert.ok(Math.abs(back.target - 100) < 1e-6 && Math.abs(back.rest - 165) < 1e-6);
  assert.equal(adjustProfile('squat', back, 'extra').profile.target, 100);
});
