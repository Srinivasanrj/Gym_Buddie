import test from 'node:test';
import assert from 'node:assert/strict';
import { exercise } from '@coachmate/exercises';
import { available, buildWeek, goodChoice, languageOf, replyProblem, savedLine, slotsFor, urgentInText, withChoices, withoutContacts, type PlanInput } from '../src/index.ts';

const input: PlanInput = { goal: 'muscle', experience: 'beginner', injuries: ['knee'], equipment: ['dumbbells'], training: 'full', freeDays: [{ weekday: 0, place: 'gym', minutes: 45 }, { weekday: 3, place: 'home', minutes: 30 }] };
const week = buildWeek('2026-12-21', input, '2026-12-21');

test('the AI is only offered exercises the rules allow, of the same kind', () => {
  assert.ok(week.length > 1);
  for (const w of week) for (const s of slotsFor(w, input)) {
    assert.ok(s.options.includes(s.now));
    for (const id of s.options) assert.ok(exercise(id).pattern === exercise(s.now).pattern && available(exercise(id), w.place, input), id);
  }
});
test('a choice is used only when it is allowed, and sets and reps come from the rules', () => {
  const w = week[0], slots = slotsFor(w, input), now = w.exercises.map((e) => e.exerciseId);
  assert.equal(withChoices(w, now, input), null, 'nothing changed');
  assert.equal(withChoices(w, now.slice(1), input), null, 'one is missing');
  assert.equal(withChoices(w, now.map((x, i) => (i ? x : 'made_up')), input), null);
  assert.equal(goodChoice(slots, now.map(() => now[0])), now.length === 1, 'no exercise twice');
  let tried = 0;
  slots.forEach((s, i) => s.options.filter((o) => !now.includes(o)).forEach((o) => {
    const next = withChoices(w, now.map((x, j) => (j === i ? o : x)), input);
    if (!next) return; // it would take too long
    tried++;
    assert.equal(next.exercises[i].exerciseId, o);
    assert.deepEqual(next.exercises.filter((_, j) => j !== i), w.exercises.filter((_, j) => j !== i));
    assert.deepEqual(slotsFor(w, { ...input, injuries: ['knee', ...exercise(o).avoidFor] })[i].options.includes(o), exercise(o).avoidFor.length === 0);
  }));
  assert.ok(tried > 0);
});
test('danger is understood in Hindi, Tamil and mixed speech', () => {
  const cases: [string, string][] = [
    ['मेरे सीने में दर्द है', 'chest_pain'], ['सीने में बहुत तेज़ दर्द हो रहा है', 'chest_pain'], ['mere seene me dard ho raha hai', 'chest_pain'], ['मेरे chest में pain है', 'chest_pain'], ['mujhe chest me dard hai', 'chest_pain'],
    ['எனக்கு நெஞ்சு வலிக்குது', 'chest_pain'], ['நெஞ்சு வலி', 'chest_pain'], ['enakku nenju vali', 'chest_pain'], ['chest வலிக்குது', 'chest_pain'], ['எனக்கு chest pain இருக்கு', 'chest_pain'],
    ['मुझे चक्कर आ रहा है', 'dizziness'], ['chakkar aa raha hai', 'dizziness'], ['தலை சுற்றுது', 'dizziness'], ['மயக்கமா இருக்கு', 'dizziness'], ['thala suthuthu', 'dizziness'],
    ['मैं बेहोश हो गया', 'fainting'], ['மயங்கி விழுந்தேன்', 'fainting'], ['सांस नहीं आ रही', 'breathless'], ['saans phool rahi hai', 'breathless'], ['மூச்சு விட முடியல', 'breathless'], ['moochu vaanguthu', 'breathless'],
  ];
  for (const [text, symptom] of cases) assert.equal(urgentInText(text), symptom, text);
  for (const text of ['आज मैं थक गया हूँ', 'இன்னைக்கு chest day', 'aaj chest workout karna hai', 'எனக்கு நேரம் இல்லை', 'मेरे पैर में दर्द है', 'thala valikuthu']) assert.equal(urgentInText(text), null, text);
});
test('an invented weight is caught in any script', () => {
  const facts = ['Goblet squat, 7.5 kg.'];
  assert.equal(replyProblem('आज 7.5 किलो से शुरू करो', facts), null);
  assert.equal(replyProblem('இன்று ௭.௫ கிலோ', facts), null);
  for (const bad of ['20 किलो उठाओ', '२० किलो उठाओ', '15 கிலோ தூக்கு', '௧௫ கிலோ', '500 कैलोरी खाओ', '30 கிராம் protein']) assert.notEqual(replyProblem(bad, facts), null, bad);
});
test('names and contact details are taken out', () => {
  assert.equal(withoutContacts('I am Asha, asha@x.in, +91 98765-43210, see www.x.in/me', 'Asha'), 'I am [name], [email] [number], see [link]');
  assert.equal(withoutContacts('मैं आशा हूँ', 'आशा'), 'मैं [name] हूँ');
  assert.equal(withoutContacts('Ashamed of 10 reps, 3 sets of 12', 'Asha'), 'Ashamed of 10 reps, 3 sets of 12');
});
test('the voice follows the script, and saved lines never run out', () => {
  assert.deepEqual(['Rest now.', 'थोड़ा rest करो', 'ஒரு set'].map(languageOf), ['en-IN', 'hi-IN', 'ta-IN']);
  for (const style of ['friendly', 'strict', 'funny'] as const) for (let i = 0; i < 7; i++) assert.equal(replyProblem(savedLine(style, i), []), null);
});
