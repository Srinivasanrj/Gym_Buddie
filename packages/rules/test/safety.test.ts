import test from 'node:test';
import assert from 'node:assert/strict';
import { onStop, oldEnough, screen, SCREENING, SYMPTOMS, summaryLine, todayLine, trainingAllowed, type ScreeningAnswers } from '../src/index.ts';

const allNo = Object.fromEntries(SCREENING.map((q) => [q.id, false])) as ScreeningAnswers;

test('screening: all "no" is ok', () => assert.equal(screen(allNo), 'ok'));
for (const q of SCREENING) test(`screening: "yes" to ${q.id} means see a doctor`, () => assert.equal(screen({ ...allNo, [q.id]: true }), 'see_doctor'));
test('screening: a missing answer is never treated as "no"', () => {
  assert.equal(screen({}), null);
  for (const q of SCREENING) { const a = { ...allNo }; delete a[q.id]; assert.equal(screen(a), null); }
});
test('screening: one risky answer is enough, even if others are missing', () => assert.equal(screen({ heart: true }), 'see_doctor'));

for (const s of SYMPTOMS) test(`${s.id} stops the whole workout and advises urgent help`, () => {
  const a = onStop(s.id);
  assert.deepEqual([a.stop, a.urgent], ['workout', true]);
  assert.match(a.message, /emergency number/);
});
test('the four urgent symptoms are all covered', () => assert.deepEqual(SYMPTOMS.map((s) => s.id), ['chest_pain', 'fainting', 'dizziness', 'breathless']));
test('pain and unsafe sets end the exercise', () => {
  assert.equal(onStop('pain').stop, 'exercise');
  assert.equal(onStop('unsafe').stop, 'exercise');
});
test('training is locked after an urgent symptom, whatever the screening said', () => {
  for (const s of ['ok', 'see_doctor', 'cleared'] as const) assert.equal(trainingAllowed(s, true), 'locked');
});
test('no screening means no training; risky answers mean gentle only', () => {
  assert.equal(trainingAllowed(null, false), 'locked');
  assert.equal(trainingAllowed('see_doctor', false), 'gentle');
  assert.equal(trainingAllowed('ok', false), 'full');
  assert.equal(trainingAllowed('cleared', false), 'full');
});
test('adults only', () => {
  assert.equal(oldEnough(2008, 2026, true), true);
  assert.equal(oldEnough(2009, 2026, true), false);
  assert.equal(oldEnough(1990, 2026, false), false);
  assert.equal(oldEnough(NaN, 2026, true), false);
  assert.equal(oldEnough(1850, 2026, true), false);
});
test('a safety stop is never joked about, and coach lines stay short', () => {
  const styles = ['friendly', 'strict', 'funny'] as const;
  const stopped = styles.map((s) => summaryLine({ sets: 3, exercises: 1, outcome: 'partial', stoppedForSafety: true }, s));
  assert.equal(new Set(stopped).size, 1);
  for (const s of styles) for (const workout of [null, { focus: 'Full body', minutes: 45 }]) for (const inProgress of [true, false]) for (const doneToday of [true, false]) {
    assert.ok(todayLine({ name: 'Asha', workout, inProgress, doneToday, resting: false }, s).split(' ').length < 40);
  }
});
