import test from 'node:test';
import assert from 'node:assert/strict';
import { answerToOffer, countSaid, weightSaid, GUIDE_PHRASES, homeCommand, isOwnVoice, loudness, VoiceGate } from '../src/index.ts';

test('short commands are understood, and ordinary talk is not one', () => {
  const says = { pause: ['Stop.', 'Pause', 'wait a second', 'I am so tired', 'please stop'], resume: ['Continue.', 'okay go', 'I’m ready', 'carry on please', 'don’t stop'], skip: ['Skip this one', 'next', 'Next exercise please'], end: ['Stop the workout', 'finish workout'], hurt: ['my knee hurts', 'I have pain in my back when I go down like this', 'घुटने में दर्द है'] };
  for (const [want, list] of Object.entries(says)) for (const text of list) assert.equal(homeCommand(text), want, text);
  for (const text of ['How many are left?', 'I had two coffees today', 'What is next after this exercise today', 'It doesn’t hurt', 'no pain', '3']) assert.equal(homeCommand(text), null, text);
});
test('the coach does not answer itself, but always hears a command', () => {
  const said = ['Let’s start. Stop at any time if something hurts. First: Bodyweight squat.', 'Go.', '3'];
  for (const text of ['Three.', 'stop at any time if something hurts', 'Go, three', 'bodyweight squat', '']) assert.ok(isOwnVoice(text, said), text);
  for (const text of ['Stop', 'how many', 'four', 'my knee hurts']) assert.ok(!isOwnVoice(text, said), text);
  assert.ok(GUIDE_PHRASES.every((p) => homeCommand(p) !== 'hurt' && homeCommand(p) !== 'end'));
});
test('only talking opens the line, and steady noise stops opening it', () => {
  const gate = new VoiceGate(), run = (level: number, seconds: number, coach = false) => { let n = 0; for (let t = 0; t < seconds; t += 0.085) if (gate.hears(level, 0.085, coach)) n++; return n; };
  assert.equal(run(0.003, 10), 0);
  assert.equal(run(0.02, 0.2, true), 0);
  assert.ok(run(0.08, 0.4) >= 1);
  gate.noise(0.03); assert.equal(run(0.03, 5), 0); assert.ok(run(0.2, 0.4) >= 1);
  assert.equal(loudness(new Int16Array(4)), 0); assert.ok(loudness(new Int16Array([16384, -16384])) === 0.5);
});
test('an offer is answered by a clear yes or no', () => {
  for (const text of ['Yes.', 'yeah sure', 'Okay, start', 'Let’s go!', 'I’m ready', 'हाँ', 'சரி']) assert.equal(answerToOffer(text), 'yes', text);
  for (const text of ['No.', 'not now', 'Nothing.', 'maybe later', 'வேண்டாம்']) assert.equal(answerToOffer(text), 'no', text);
  for (const text of ['Okay but what is it?', 'What exercises are in it?', 'yes I had a long day at work today and', 'squats']) assert.equal(answerToOffer(text), null, text);
});
test('a weight and a number of reps can be said', () => {
  for (const [text, value] of [['20 kg', 20], ['It’s 12.5 kilos.', 12.5], ['twenty five kilos', 25], ['I use 40kg today', 40], ['ten kilos', 10]] as const) assert.equal(weightSaid(text, 'kg'), value, text);
  assert.equal(weightSaid('45 pounds', 'lb'), 45); assert.equal(weightSaid('45 pounds', 'kg'), 20.4); assert.equal(weightSaid('20 kg', 'lb'), 44.1);
  for (const text of ['Is 20 kg too heavy', '20 kg?', 'twenty', 'I did ten reps', '900 kg', '0 kg', 'My friend weighs more than about 80 kg I think']) assert.equal(weightSaid(text, 'kg'), null, text);
  for (const [text, value] of [['nine', 9], ['It was 12.', 12], ['No, twenty two reps', 22]] as const) assert.equal(countSaid(text), value, text);
  for (const text of ['nine or ten', 'I don’t know', '10?']) assert.equal(countSaid(text), null, text);
});
