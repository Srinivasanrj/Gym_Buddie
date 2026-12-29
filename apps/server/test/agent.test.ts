import test from 'node:test';
import assert from 'node:assert/strict';
import { joinMemory, NOTES, readMemory } from '@coachmate/rules';
import { aiModel } from '../src/agent.ts';
import { sarvam } from '../src/ai.ts';
import { answer } from '../src/coach.ts';
import { honest } from '../src/honest.ts';
import { sessionMaker, type SessionMaker } from '../src/session.ts';

type Call = [name: string, input: object];
// A stand-in for Sarvam: each step is either words or tool calls.
function agent(steps: (string | Call[])[], make?: SessionMaker) {
  const sent: { messages: { role: string; content: string }[]; tool_choice?: string; tools?: { function: { name: string } }[] }[] = [];
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    const step = steps[Math.min(sent.length, steps.length) - 1], words = typeof step === 'string';
    const message = words ? { role: 'assistant', content: step } : { role: 'assistant', content: null, tool_calls: step.map(([name, input], i) => ({ id: `c${sent.length}${i}`, type: 'function', function: { name, arguments: JSON.stringify(input) } })) };
    return new Response(JSON.stringify({ id: '1', object: 'chat.completion', created: 1, model: 'x', choices: [{ index: 0, finish_reason: words ? 'stop' : 'tool_calls', message }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return { sent, model: aiModel(sarvam('test', fetcher)('x'), make) };
}
const options = { gym: ['goblet-squat', 'push-up'], home: ['push-up'] };
const wire = (text: string, facts: string[] = [], more: object = { options }) => ({ style: 'friendly', facts, messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text }] }], ...more });
const push = { title: 'Push Day', inDays: 0, place: 'gym' as const, minutes: 30, exercises: [{ id: 'push-up', sets: 3, amount: 10, rest: 60 }] };

test('the agent saves what it was told with a tool, and the app gets it', async () => {
  const { model, sent } = agent([[['remember', { name: 'arun', purpose: 'a wedding in March', sore: ['knee'] }]], 'Nice, Arun!']);
  const { body } = await answer(wire('arun, wedding in march, my knee is bad'), model);
  assert.deepEqual(body, { source: 'ai', reply: 'Nice, Arun!', action: 'none', memory: { name: 'Arun', purpose: 'a wedding in March', sore: ['knee'] } });
  assert.deepEqual(sent[0].tools!.map((t) => t.function.name), ['emergency', 'show_button', 'just_talk', 'remember', 'make_workout', 'change_buddy']);
  assert.deepEqual(sent.map((x) => x.tool_choice), ['required', 'auto'], 'it decides what to do before it speaks');
});
test('a workout is made with a tool, without exercises for a part the user just said hurts, and never twice', async () => {
  const asked: { gym: string[] }[] = [], make: SessionMaker = async (a) => { asked.push(a.options); return { sessions: [push] }; };
  const { model } = agent([[['remember', { sore: ['knee'] }], ['make_workout', { days: 1, minutes: 12, warm_up: 'skip', request: 'push' }]], ' ', 'Your 12 min push day is up, not 30 minutes!'], make);
  const { body } = await answer(wire('push workout, my knee hurts a bit'), model);
  assert.deepEqual([(body as { sessions: unknown[] }).sessions, (body as { reply: string }).reply], [[{ ...push, minutes: 12, fit: true, warmUp: false }], 'Your 12 min push day is up, not !']);
  assert.equal(asked.length, 1); assert.equal(asked[0].gym.includes('goblet-squat'), false);
});
test('before the health question is answered, no workout is made and the question is offered', async () => {
  const { model } = agent([[['make_workout', { days: 1, minutes: 0, warm_up: 'not_said', request: 'legs' }]], 'One quick health question first.'], async () => { throw new Error('must not run'); });
  const { body } = await answer(wire('legs', ['Only easy mobility for now, until the user has answered the health question in the app.']), model);
  assert.deepEqual(body, { source: 'ai', reply: 'One quick health question first.', action: 'health' });
});
test('danger found by the agent gives the fixed advice, and on the camera page it cannot save or make anything', async () => {
  const { model, sent } = agent([[['emergency', {}]], 'Hmm']);
  assert.deepEqual((await answer(wire('me duele el pecho', [], {}), model)).body, { source: 'safety_rule', symptom: null });
  assert.deepEqual(sent[0].tools!.map((t) => t.function.name), ['emergency', 'show_button']); assert.equal(sent.length, 1);
});
test('the first message of a new chat comes from the agent, and options must be real exercises', async () => {
  const { model, sent } = agent(['Hey, I am your gym buddy. What do I call you?']);
  assert.equal((await answer(wire(NOTES.opened), model)).status, 200); assert.match(sent[0].messages.at(-1)!.content, /has just opened a new chat[^]*ask what to call them[^]*English/);
  await answer(wire(NOTES.opened, ['Name: Sam.']), model); assert.match(sent[1].messages.at(-1)!.content, /this is Sam\. Greet them by name/);
  assert.equal((await answer(wire('hi', [], { options: { gym: ['rm -rf'], home: [] } }), model)).status, 400);
});
test('only possible things are remembered', () => {
  assert.equal(readMemory({ name: '<b>', goal: 'fame', minutes: 900, gymTime: '25:00' }), null);
  assert.deepEqual(readMemory({ name: ' sam ', days: ['monday', 'sunday', 'noday'], minutes: 30, gymTime: '19:00', sore: ['knee'], healed: ['knee', 'hip'] }), { name: 'Sam', sore: ['knee'], healed: ['hip'], days: [0, 6], minutes: 30, gymTime: '19:00' });
  assert.deepEqual(joinMemory({ name: 'Sam', sore: ['knee'] }, { name: 'Max', sore: ['hip'] }), { name: 'Max', sore: ['knee', 'hip'] });
});
test('an answer without the decision before it is asked for again', async () => {
  const { model, sent } = agent(['Got it!', [['remember', { name: 'Sam' }]], 'Hey Sam!']);
  const { body } = await answer(wire('sam'), model);
  assert.deepEqual([(body as { reply: string }).reply, (body as { memory: object }).memory, sent.length], ['Hey Sam!', { name: 'Sam' }, 3]);
});
test('a finished workout is kept when the model only adds blank space until it is cut off', async () => {
  let calls = 0;
  const text = `${JSON.stringify({ days: 1, sessions: [push] }).slice(0, -1)}${' \n'.repeat(50)}`;
  const model = sarvam('test', (async () => { calls++; return new Response(JSON.stringify({ id: '1', object: 'chat.completion', created: 1, model: 'x', choices: [{ index: 0, finish_reason: 'length', message: { role: 'assistant', content: text } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { headers: { 'Content-Type': 'application/json' } }); }) as typeof fetch)('x');
  assert.deepEqual(await sessionMaker(model)({ style: 'friendly', facts: [], options, messages: [{ role: 'user', text: 'push' }] }), { sessions: [push] }); assert.equal(calls, 1);
});
test('what the user named is kept, also when the workout maker forgets it, and an impossible one is told', async () => {
  const texts: string[] = [], make: SessionMaker = async (a) => { texts.push(a.messages.at(-1)!.text); return { sessions: [{ ...push, place: 'home' }] }; };
  const both = { gym: ['push-up', 'reverse-lunge', 'plank'], home: ['push-up', 'reverse-lunge', 'plank'] };
  const { model, sent } = agent([[['make_workout', { days: 1, minutes: 0, warm_up: 'not_said', request: 'lunges and plank and leg press', exercises: [{ id: 'reverse-lunge', sets: 4 }, { id: 'plank', reps: 45 }, { id: 'leg-press' }], only: true, reps: 12 }]], 'Done.'], make);
  const { body } = await answer(wire('lunges 4 sets of 12, plank 45 seconds, leg press', [], { options: both }), model), [s] = (body as { sessions: { exercises: { id: string; sets: number; amount: number }[] }[] }).sessions;
  assert.deepEqual(s.exercises.map((e) => [e.id, e.sets, e.amount]), [['reverse-lunge', 4, 12], ['plank', 3, 45]]);
  assert.match(texts[0], /only these exercises: reverse-lunge, plank, leg-press, 12 reps/); assert.match(JSON.stringify(sent[1].messages), /Leg press: not possible/);
});
test('the buddy never says that it opens the camera: the sentence goes, and the button is there', async () => {
  const said = async (steps: Parameters<typeof agent>[0], more?: object, facts: string[] = []) => { const { body } = await answer(wire('ok go', facts, more), agent(steps).model); const { reply, action } = body as { reply: string; action: string }; return [reply, action]; };
  assert.deepEqual(await said([[['show_button', { button: 'camera' }]], "Let's go! I'm opening the camera right now."]), ["Let's go!", 'camera']);
  assert.deepEqual(await said([[['just_talk', {}]], 'Say less, opening the camera now!']), ['Ready?', 'camera'], 'the button comes, also when it forgot it');
  assert.deepEqual(await said([[['just_talk', {}]], 'Want me to open the camera and start counting with you?']), ['Ready?', 'camera']);
  assert.deepEqual(await said([[['just_talk', {}]], 'I\u2019m opening the camera.']), ['Ready?', 'camera']);
  assert.deepEqual(await said([[['just_talk', {}]], "I'm opening the camera."], undefined, ['Only easy mobility for now, until the user has answered the health question in the app.']), ['Ready?', 'health']);
  for (const text of ['The camera counts your reps.', 'Keep your phone still so the camera sees you.', 'I can count with the camera. You start it.', "Let's start with squats.", 'Open the camera when you are ready.']) assert.deepEqual(honest(text), { text, claimed: false });
  assert.equal(honest('Chalo! Main camera khol raha hoon.').text, 'Chalo!');
});
test('a sore joint is answered, and is not an emergency', async () => {
  const sore = agent([[['emergency', { sign: 'only_joint_or_muscle_pain' }]], 'Stop that exercise for now, and see a physio if it stays.']);
  assert.deepEqual((await answer(wire('my knee hurts'), sore.model)).body, { source: 'ai', reply: 'Stop that exercise for now, and see a physio if it stays.', action: 'none' });
  const danger = agent([[['emergency', { sign: 'chest_pain' }]], 'Hmm']);
  assert.deepEqual((await answer(wire('me duele el pecho'), danger.model)).body, { source: 'safety_rule', symptom: null });
});
test('a number of sets or reps that the AI forgot is taken from what the user wrote', async () => {
  const make: SessionMaker = async () => ({ sessions: [{ ...push, exercises: [{ id: 'push-up', sets: 2, amount: 8, rest: 60 }, { id: 'reverse-lunge', sets: 2, amount: 8, rest: 60 }] }] }), both = { gym: ['push-up', 'reverse-lunge', 'plank'], home: ['push-up', 'reverse-lunge', 'plank'] };
  const run = async (said: string[], more: object, request = 'a workout') => {
    const body = { ...wire('x', [], { options: both }), messages: said.map((text, i) => ({ id: String(i), role: 'user', parts: [{ type: 'text', text }] })) };
    const r = (await answer(body, agent([[['make_workout', { days: 1, minutes: 0, warm_up: 'not_said', request, ...more }]], 'Done.'], make).model)).body as { sessions: { exercises: { id: string; sets: number; amount: number }[] }[] };
    return r.sessions[0].exercises.map((e) => [e.sets, e.amount]);
  };
  const two = { exercises: [{ id: 'push-up' }, { id: 'reverse-lunge' }], only: true };
  assert.deepEqual(await run(['push-ups and lunges only, 3 sets of 12'], two), [[3, 12], [3, 12]]);
  assert.deepEqual(await run(['push-ups 3x12'], { exercises: [{ id: 'push-up' }], only: false }), [[3, 12], [2, 8]], 'only for the one they named');
  assert.deepEqual(await run(['push-ups 3 sets of 12'], { ...two, sets: 4, reps: 15 }), [[4, 15], [4, 15]], 'the AI heard it itself');
  assert.deepEqual(await run(['push-ups, 3 sets of 12', 'no pain at all'], two, 'push-ups, 3 sets of 12'), [[3, 12], [3, 12]], 'said before the health question');
  assert.deepEqual(await run(['make me something'], {}, '5 sets of 20 reps'), [[2, 8], [2, 8]], 'never a number that only the AI wrote');
});
