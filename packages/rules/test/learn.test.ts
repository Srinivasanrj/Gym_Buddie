import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADULTS_ONLY, learnedReply, learnFrom } from '../src/index.ts';

const cases: [string, object | null][] = [
  ['Hi, I’m Sam and I want to build muscle', { name: 'Sam', goal: 'muscle' }],
  ['my name is priya', { name: 'Priya' }],
  ['I want to lose some weight', { goal: 'lose_weight' }],
  ['I don’t want to lose weight, I want to get stronger', { goal: 'strength' }],
  ['I’m new to the gym', { experience: 'beginner' }],
  ['I have been working out for 2 years', { experience: 'intermediate' }],
  ['I have dumbbells and a resistance band at home', { equipment: ['dumbbells', 'band'] }],
  ['I have no dumbbells', null],
  ['my left knee hurts a bit', { sore: ['knee'] }],
  ['I have a bad shoulder', { sore: ['shoulder'] }],
  ['my knee is fine now', { healed: ['knee'] }],
  ['my back workout was great', null],
  ['I have asthma', { health: true }],
  ['My dad has diabetes', null],
  ['I don’t have asthma', null],
  ['I’m 16', { minor: true }],
  ['I’m 16 weeks in', null],
  ['I’m 34 years old', null],
  ['I can go to the gym on Monday, Wednesday and Friday at 7 pm for 45 minutes', { days: [0, 2, 4], place: 'gym', minutes: 45, gymTime: '19:00' }],
  ['I can train at home on weekends', { days: [5, 6], place: 'home' }],
  ['I went to the gym on Monday', null],
  ['I can’t train on Friday', null],
  ['Should I train on Monday?', null],
  ['I weigh 70 kg', { weightKg: 70 }],
  ['I’m Tired', null], ['I’m tired', null], ['What should I do today?', null], ['how do I do a squat', null],
];
for (const [text, want] of cases) test(`learns from: ${text}`, () => assert.deepEqual(learnFrom(text), want));

test('says back what it understood, and asks about health only once there is something to plan', () => {
  assert.equal(learnedReply({ name: 'Sam' }, true).action, 'none');
  assert.equal(learnedReply({ days: [0] }, true).action, 'health');
  assert.equal(learnedReply({ days: [0] }, false).action, 'plan');
  assert.equal(learnedReply({ days: [0], health: true }, true).action, 'plan');
  assert.equal(learnedReply({ minor: true, days: [0] }, true).text, ADULTS_ONLY);
});
