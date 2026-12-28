import test from 'node:test';
import assert from 'node:assert/strict';
import { joinMemory, NOTES, readMemory } from '@coachmate/rules';
import { aiModel } from '../src/agent.ts';
import { sarvam } from '../src/ai.ts';
import { answer } from '../src/coach.ts';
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
test('a sore joint is answered, and is not an emergency', async () => {
  const sore = agent([[['emergency', { sign: 'only_joint_or_muscle_pain' }]], 'Stop that exercise for now, and see a physio if it stays.']);
  assert.deepEqual((await answer(wire('my knee hurts'), sore.model)).body, { source: 'ai', reply: 'Stop that exercise for now, and see a physio if it stays.', action: 'none' });
  const danger = agent([[['emergency', { sign: 'chest_pain' }]], 'Hmm']);
  assert.deepEqual((await answer(wire('me duele el pecho'), danger.model)).body, { source: 'safety_rule', symptom: null });
});
