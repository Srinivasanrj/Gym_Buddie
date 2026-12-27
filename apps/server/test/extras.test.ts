import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { exercise } from '@coachmate/exercises';
import { toWav } from '../../mobile/src/platform/wav.ts';
import { aiModel } from '../src/agent.ts';
import { sarvam as sarvamChat } from '../src/ai.ts';
import { actionFor, answer, tidy } from '../src/coach.ts';
import { replyIn, rightTongue, tongueOf } from '../src/language.ts';
import { facts } from '../src/prompt.ts';
import { extras, fileType, wavSeconds, type Extras, type Sorted } from '../src/extras.ts';
import { NoKeyError, type CoachModel } from '../src/model.ts';
import { coachServer } from '../src/server.ts';
import { rupees, type Used } from '../src/usage.ts';

// A stand-in for Sarvam: gives the next answer for each address, and remembers what was sent.
function sarvam(answers: [string, unknown, number?][]) {
  const sent: { path: string; body: unknown }[] = [], used: Used[] = [];
  const x = extras('test', { wait: 1, fetcher: (async (url, init) => {
    const path = new URL(String(url)).pathname; sent.push({ path, body: init?.body });
    assert.equal(new Headers(init?.headers).get('api-subscription-key'), 'test');
    const i = answers.findIndex(([p]) => p === path); assert.ok(i >= 0, `${path} was not expected`);
    const [[, body, status = 200]] = answers.splice(i, 1);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch });
  return { x, sent, used, spend: (u: Used) => { used.push(u); } };
}
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]), second = toWav([new ArrayBuffer(32000)]);

test('steps are translated once, and a missing step is never hidden', async () => {
  const s = sarvam([['/translate', { translated_text: 'ஒன்று\nஇரண்டு\nமூன்று' }]]);
  assert.deepEqual(await s.x.steps('plank', 'ta-IN', s.spend), ['ஒன்று', 'இரண்டு', 'மூன்று']);
  await s.x.steps('plank', 'ta-IN', s.spend);
  assert.equal(s.sent.length, 1);
  assert.equal(JSON.parse(String(s.sent[0].body)).input, exercise('plank').steps.join('\n'));
  assert.equal(s.used.length, 1);
  const short = sarvam([['/translate', { translated_text: 'one\ntwo' }], ['/translate', { translated_text: 'a\nb\nc' }]]);
  await assert.rejects(short.x.steps('plank', 'hi-IN', short.spend), /missing/);
  assert.deepEqual(await short.x.steps('plank', 'hi-IN', short.spend), ['a', 'b', 'c'], 'a failure is not remembered');
});
test('a spoken note comes back tidy, without contact details', async () => {
  const s = sarvam([['/v2/dictate', { text: ' Felt good. Call me on 98765 43210. ', usage: { audio_duration_s: 6 } }]]);
  assert.equal(await s.x.note(second, s.spend), 'Felt good. Call me on [number].');
  assert.deepEqual(s.used, [{ model: 'dictate', audioSeconds: 6 }]);
  assert.equal(rupees(s.used[0]), 0.05);
  const form = s.sent[0].body as FormData;
  assert.ok((JSON.parse(String(form.get('vocabulary'))) as { word: string }[]).some((v) => v.word === 'Goblet squat'));
});
test('a written plan is waited for, and only exercises the app knows get an id', async () => {
  const job = '/doc-ai/v1/job/j_1-a', s = sarvam([['/doc-ai/v1/job/extract', { job_id: 'j_1-a' }], [`${job}/status`, { status: 'running' }], [`${job}/status`, { status: 'completed', usage: { pages_succeeded: 1 } }],
    [`${job}/results`, { result: { exercises: [{ written: 'Goblet sqt', closest: 'Goblet squat' }, { written: 'Barbell deadlift', closest: 'none of these' }, { written: 'X', closest: 'made up' }, { written: null }] } }]]);
  assert.deepEqual(await s.x.readPlan(jpg, fileType(jpg)!, s.spend), [{ written: 'Goblet sqt', id: 'goblet-squat' }, { written: 'Barbell deadlift', id: null }, { written: 'X', id: null }]);
  assert.deepEqual([s.used, rupees(s.used[0])], [[{ model: 'sarvam-vision-v1', pages: 1 }], 1]);
  const bad = sarvam([['/doc-ai/v1/job/extract', { job_id: 'j' }], ['/doc-ai/v1/job/j/status', { status: 'failed' }]]);
  await assert.rejects(bad.x.readPlan(jpg, fileType(jpg)!, bad.spend));
  await assert.rejects(sarvam([['/doc-ai/v1/job/extract', { job_id: '../../x' }]]).x.readPlan(jpg, fileType(jpg)!, () => {}), 'a strange job name is never used in an address');
  await assert.rejects(sarvam([['/doc-ai/v1/job/extract', {}, 401]]).x.readPlan(jpg, fileType(jpg)!, () => {}), NoKeyError);
});
const sorted = (urgent: number, harm: number, choice: string, confidence: number) => ({ answers: { urgent: { noul: urgent }, harm: { noul: harm }, need: { choice, confidence } }, usage: { input_tokens: 500 } });
test('messages are sorted, and an unsure mood does not count', async () => {
  const s = sarvam([['/v2/systemone', sorted(0.1, 0.1, 'busy', 0.9)], ['/v2/systemone', sorted(0.1, 0.1, 'busy', 0.4)], ['/v2/systemone', sorted(0.8, 0.1, 'pain', 0.9)], ['/v2/systemone', sorted(0.1, 0.9, 'other', 0.9)]]);
  const list: Sorted[] = []; for (let i = 0; i < 4; i++) list.push(await s.x.sort('x', s.spend));
  assert.deepEqual(list, [{ urgent: false, need: 'busy' }, { urgent: false, need: 'other' }, { urgent: true, need: 'pain' }, { urgent: true, need: 'other' }]);
  assert.equal(rupees(s.used[0]), 0.002);
});
test('Prism can stop a reply or change its button, and the chat works without it', async () => {
  const ask = { style: 'friendly', facts: [], messages: [{ role: 'user', parts: [{ type: 'text', text: 'hello' }] }] };
  const coach = (action: 'lazy' | 'none'): CoachModel => ({ reply: async () => ({ reply: 'Start slowly.', action, urgent: false }) }), as = (x: Sorted): Extras['sort'] => async () => x;
  assert.deepEqual((await answer(ask, coach('lazy'), undefined, as({ urgent: true, need: 'other' }))).body, { source: 'safety_rule', symptom: null });
  assert.deepEqual((await answer(ask, { reply: async () => { throw new Error('down'); } }, undefined, as({ urgent: true, need: 'other' }))).body, { source: 'safety_rule', symptom: null }, 'danger is answered even when the chat is down');
  assert.deepEqual((await answer(ask, coach('lazy'), undefined, as({ urgent: false, need: 'pain' }))).body, { source: 'ai', reply: 'Start slowly.', action: 'none' });
  assert.deepEqual((await answer(ask, coach('none'), undefined, as({ urgent: false, need: 'busy' }))).body, { source: 'ai', reply: 'Start slowly.', action: 'busy' });
  assert.deepEqual((await answer(ask, coach('lazy'), undefined, async () => { throw new Error('down'); })).body, { source: 'ai', reply: 'Start slowly.', action: 'lazy' });
  assert.equal(actionFor('progress', { urgent: false, need: 'pain' }), 'progress');
});
test('files are known by what is in them', () => {
  assert.equal(fileType(jpg)?.mime, 'image/jpeg');
  assert.equal(fileType(new TextEncoder().encode('%PDF-1.7'))?.ending, 'pdf');
  assert.equal(fileType(new TextEncoder().encode('<html>')), null);
  assert.equal(wavSeconds(second), 1);
  assert.equal(wavSeconds(jpg), null);
});
test('over the network: only known exercises, languages, sounds and files get through', async () => {
  const fake: Extras = { steps: async () => ['a'], note: async () => 'My chest hurts', readPlan: async () => [{ written: 'Plank', id: 'plank' }], sort: async () => ({ urgent: false, need: 'other' }) };
  const server = coachServer({ extras: fake }, { origins: [], perPerson: 50, perDay: 100 }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const go = async (path: string, body: string | Uint8Array<ArrayBuffer>) => { const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method: 'POST', body }); return [r.status, await r.json()]; };
  const bad = [400, { error: 'bad_request' }];
  try {
    assert.deepEqual(await go('/steps', '{"exercise":"plank","language":"ta-IN"}'), [200, { steps: ['a'] }]);
    for (const x of ['{"exercise":"my own text","language":"ta-IN"}', '{"exercise":"plank","language":"fr-FR"}', 'null']) assert.deepEqual(await go('/steps', x), bad);
    assert.deepEqual(await go('/note', second), [200, { text: 'My chest hurts', symptom: 'chest_pain' }]);
    assert.deepEqual(await go('/note', jpg), bad);
    assert.deepEqual(await go('/note', toWav([new ArrayBuffer(32000 * 31)])), bad);
    assert.deepEqual(await go('/import', jpg), [200, { exercises: [{ written: 'Plank', id: 'plank' }] }]);
    assert.deepEqual(await go('/import', '<html>'), bad);
  } finally { server.close(); server.closeAllConnections(); }
});
test('the coach is told which language to answer in', () => {
  for (const x of ['I slept badly', 'my knee is sore', 'hi', 'Push me harder']) assert.match(replyIn(x), /^English only/, x);
  assert.match(replyIn('aaj gym jaane ka mann nahi hai'), /^Hindi mixed with English.*only English letters/);
  assert.match(replyIn('innaiku romba tired ah irukku'), /^Tamil mixed with English.*only English letters/);
  assert.match(replyIn('आज काय करू?'), /^Marathi/);
  assert.match(replyIn('आज क्या करूँ?'), /^Hindi, in Devanagari/);
  assert.match(replyIn('আজ কী করব?'), /^Bengali/);
});
test('regional languages typed in English letters are told apart, and Hindi is never the guess', () => {
  const of = (text: string, ...before: string[]) => { const t = tongueOf(text, before); return t.kind === 'letters' ? t.name ?? 'unsure' : t.kind; };
  for (const [text, want] of [['kal gym jaun kya, mann nahi hai', 'Hindi'], ['naalaiku leg day pannalama?', 'Tamil'], ['ivvala workout cheyyali ani ledu', 'Telugu'], ['ivattu gym ge hogbeku, swalpa novu', 'Kannada'],
    ['innu enikku gym pokan vayya', 'Malayalam'], ['mala aaj gym la jaycha nahi', 'Marathi'], ['ajke gym jete bhalo lagche na', 'Bengali'], ['aaje mane gym javu nathi', 'Gujarati'], ['ajj mainu gym nahi jaana', 'Punjabi'], ['aji mote gym jiba darkar', 'Odia'],
    ['aaj gym', 'unsure'], ['gym poidam vaanga makkale', 'unsure'], ['what is on the menu today', 'english'], ['Show me my plan', 'english'], ['squats?', 'english']]) assert.equal(of(text), want, text);
  // The newest message decides. Only a word that fits every language keeps the one before.
  assert.equal(of('ok what about tomorrow?', 'kal gym jaun kya, mann nahi hai'), 'english');
  assert.equal(of('ok', 'hi', 'naalaiku leg day pannalama?'), 'Tamil');
  assert.equal(of('ok thanks'), 'english');
  assert.equal(of('aaj gym', 'ajke gym jete bhalo lagche na'), 'Bengali');
});
test('a reply in the wrong language is asked for once more', async () => {
  assert.equal(rightTongue('Kal ka plan app mein dekh lo.', tongueOf('what about tomorrow?')), false);
  assert.equal(rightTongue('Aaj rest kar lo, kal gym jaana hai.', tongueOf('naalaiku leg day pannalama?')), false);
  assert.equal(rightTongue('Seri, naalaiku leg day pannalam!', tongueOf('naalaiku leg day pannalama?')), true);
  const sent: string[] = [], replies = ['Kal ka plan app mein dekh lo.', 'Tomorrow is open. Want a plan?'];
  const model = aiModel(sarvamChat('test', (async (_url: unknown, init?: RequestInit) => { sent.push(String(init?.body)); return new Response(JSON.stringify({ id: '1', object: 'chat.completion', created: 1, model: 'x', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: replies[sent.length - 1] } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { headers: { 'Content-Type': 'application/json' } }); }) as typeof fetch)('x'));
  const { reply } = await model.reply({ style: 'friendly', facts: [], messages: [{ role: 'user', text: 'kal gym jaun kya, mann nahi hai' }, { role: 'coach', text: 'Kal dekhte hain.' }, { role: 'user', text: 'ok what about tomorrow?' }] });
  assert.equal(reply, 'Tomorrow is open. Want a plan?'); assert.equal(sent.length, 2);
  assert.match(JSON.parse(sent[1]).messages.at(-1).content, /wrong language[^]*English only/);
  assert.match(JSON.parse(sent[0]).messages.at(-1).content, /ok what about tomorrow\?[^]*English only/);
});
test('the coach is told when there is nothing to praise yet', () => {
  const told = (...known: string[]) => facts({ style: 'funny', facts: known, messages: [{ role: 'user', text: 'hi' }] }).includes('No finished workouts are known yet.');
  assert.equal(told('Goal: muscle.', 'This week: 0 of 3 workouts done.'), true);
  assert.equal(told('This week: 2 of 3 workouts done.'), false);
  assert.equal(told('This week: 0 of 3 workouts done.', 'Recent workout: Friday, Full body: Squat 10.'), false);
});
test('short gym requests in English are read as English', () => {
  for (const x of ['only got 5 minutes, abs', 'quick chest pump pls', 'i can only do 12 min workout skip warmup', 'legs, 20 min']) assert.equal(tongueOf(x).kind, 'english', x);
  assert.deepEqual(tongueOf('chest workout venum, 20 minutes'), { kind: 'letters', name: 'Tamil' });
});
test('a loose button name at the end of a reply is taken off, and real sentences stay', () => {
  for (const [x, want] of [['That is solid. See their progress.', 'That is solid.'], ['Want to see the rest of the plan? progress', 'Want to see the rest of the plan?'], ['Which feels better? Choose rest.', 'Which feels better?'],
    ['Let’s go! See you today.', 'Let’s go! See you today.'], ['Take it easy and rest.', 'Take it easy and rest.'], ['progress', 'progress']]) assert.equal(tidy(x), want);
});
test('a broken answer is asked for up to twice more', async () => {
  const run = async (contents: string[]) => {
    let calls = 0;
    const model = aiModel(sarvamChat('test', (async () => { const content = contents[Math.min(calls++, contents.length - 1)]; return new Response(JSON.stringify({ id: '1', object: 'chat.completion', created: 1, model: 'x', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { headers: { 'Content-Type': 'application/json' } }); }) as typeof fetch)('x'));
    const reply = await model.reply({ style: 'friendly', facts: [], messages: [{ role: 'user', text: 'hi' }] }).then((r) => r.reply, () => 'failed');
    return [reply, calls];
  };
  const good = 'Hello.', cut = ' ';
  assert.deepEqual(await run([good]), ['Hello.', 1]);
  assert.deepEqual(await run([cut, good]), ['Hello.', 2]);
  assert.deepEqual(await run([cut, cut, good]), ['Hello.', 3]);
  assert.deepEqual(await run([cut]), ['failed', 3]);
});
