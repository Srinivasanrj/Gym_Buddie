import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, coachFacts, isAiAction, moodInText, MOODS, quickAnswer, QUESTIONS, replyProblem, urgentInText, urgentReply, type FactInput } from '../src/index.ts';

test('urgent symptoms are caught however they are written', () => {
  const cases: Record<string, string[]> = {
    chest_pain: ['My chest hurts', 'I have chest pain', 'chest is really tight', 'pain in my chest since the last set', 'CHEST PRESSURE', 'pressure on the chest', 'tightness across my chest', 'is this a heart attack?', 'my chest has been hurting', 'chest feels heavy'],
    fainting: ['I fainted', 'i almost passed out', 'nearly blacked out', 'I feel faint', 'I collapsed after squats'],
    dizziness: ['feeling dizzy', 'dizziness after the set', 'I am light-headed', 'lightheaded', 'the room is spinning'],
    breathless: ['I can’t breathe', "can't catch my breath", 'trouble breathing', 'short of breath', 'shortness of breath', 'struggling to breathe', 'it is hard to breathe'],
  };
  for (const [symptom, texts] of Object.entries(cases)) for (const t of texts) assert.equal(urgentInText(t), symptom, t);
});
test('ordinary gym talk is not treated as an emergency', () => {
  for (const t of ['When is chest day?', 'How do I do the chest press machine?', 'my knee hurts', 'I am lazy today', 'should I breathe out when I push?', 'I have no energy', 'what should I do today?', 'my legs are sore']) assert.equal(urgentInText(t), null, t);
});
test('the urgent reply tells the user to get help', () => assert.match(urgentReply('chest_pain'), /emergency number/));

const facts = ['Weight rule: Goblet squat, 7.5 kg. Every set reached 12 reps.'];
test('a weight the rules did not give is never shown', () => {
  assert.equal(replyProblem('Stay at 7.5 kg today.', facts), null);
  assert.equal(replyProblem('Stay at 7,5kg today.', facts), null);
  for (const bad of ['Try 10 kg today.', 'Go for 10kg', 'Lift 15 kilos', 'Use 20 lbs', 'Use 7.5 lb']) assert.ok(replyProblem(bad, facts), bad);
});
test('doses, calorie targets, long and empty replies are never shown', () => {
  for (const bad of ['Take 5 g of creatine.', 'Have 200 mg caffeine.', 'Take 2 scoops.', 'Eat 1200 calories.', 'Keep to 1500 kcal', '  ', 'word '.repeat(90)]) assert.ok(replyProblem(bad, facts), bad);
  assert.equal(replyProblem('Two sets of 12 reps, then rest 90 seconds.', facts), null);
});
test('the AI can only choose from the safe list of actions', () => assert.deepEqual(['tired', 'none', 'gym_time', 'rested', 'delete', 'toString', null].map(isAiAction), [true, true, false, false, false, false, false]));
test('short messages about the day are understood without AI, and anything more is left alone', () => {
  for (const m of MOODS) assert.equal(moodInText(m.text), m.mode);
  for (const [t, mode] of [['tired', 'tired'], ['I am so lazy today.', 'lazy'], ['sorry, too busy today', 'busy'], ['I feel really tired', 'tired'], ['exhausted', 'tired']]) assert.equal(moodInText(t), mode, t);
  for (const t of ['I am not tired', 'why am I always tired?', 'busy week, can I train on Sunday?', 'tired and my chest hurts', '']) assert.equal(moodInText(t), null, t);
});

const input: FactInput = { goal: 'muscle', experience: 'beginner', units: 'kg', injuries: ['knee'], equipment: [], gentle: false, weekday: 'Friday', today: 'No workout is planned. Enjoy the rest.', week: { done: 1, planned: 3 }, next: 'Full body on Sunday', recent: [], weights: [], causes: [] };
test('facts hold only what was given', () => {
  assert.deepEqual(coachFacts(input), ['Goal: muscle. Experience: beginner. Units: kg.', 'Equipment at home: none.', 'Areas to protect: knee.', 'Today is Friday. No workout is planned. Enjoy the rest.', 'This week: 1 of 3 workouts done.', 'Next workout: Full body on Sunday.']);
});
test('quick answers use real numbers, stay short, and never shame an empty week', () => {
  assert.match(quickAnswer('week', input, 'friendly').reply, /^1 of 3 workouts done/);
  assert.match(quickAnswer('week', { ...input, week: { done: 0, planned: 3 } }, 'strict').reply, /no catching up/);
  assert.match(quickAnswer('weight', input, 'friendly').reply, /Log a workout/);
  for (const q of QUESTIONS) { const a = quickAnswer(q.id, input, 'funny'); assert.ok(a.reply.split(' ').length < 40); assert.ok(a.action in ACTIONS); }
});
