import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { captionModel, sarvam } from '../src/ai.ts';
import { caption, summary } from '../src/coach.ts';
import { reelVoice } from '../src/reelvoice.ts';
import { coachServer, type Parts } from '../src/server.ts';
import { rupees, type Used } from '../src/usage.ts';
import { speaker } from '../src/voice.ts';

type Sent = { url: string; method: string; headers: Headers; body: any };
// A stand-in for Sarvam, answering the way its documentation says.
function fake(answers: (s: Sent) => unknown) {
  const sent: Sent[] = [], used: Used[] = [];
  const fetcher = (async (url, init) => {
    const s = { url: String(url), method: init?.method ?? 'GET', headers: new Headers(init?.headers as Record<string, string>), body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body };
    sent.push(s);
    const a = answers(s);
    return a instanceof Response ? a : new Response(JSON.stringify(a), { headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return { sent, used, fetcher, spend: (u: Used) => { used.push(u); }, all: reelVoice('secret', { fetcher, every: 1 }) };
}

const dubber = (upload = 'https://store.example/up', state = 'completed') => fake((s) => (s.url.endsWith('/dubbing/jobs') ? { data: { job_id: 'd1', upload_url: upload } } : s.method === 'PUT' ? new Response('') : s.url.endsWith('/start') ? {}
  : s.url.endsWith('/live-status') ? { data: { status: state } } : s.url.includes('/export-status') ? { data: { exports: [{ export_type: 'audio', status: 'completed', download_url: 'https://store.example/down' }] } } : s.url === 'https://store.example/down' ? new Response('WAVE') : new Response('MP3')));
test('the coach’s fixed lines are spoken in the language the user picked', async () => {
  const f = fake((s) => (s.url.endsWith('/translate') ? { translated_text: '10 రెప్స్. విశ్రాంతి తీసుకోండి.' } : new Response('SOUND')));
  const v = speaker('secret', { fetcher: f.fetcher, dir: 'nowhere', translate: f.all.translate });
  assert.equal(await new Response(await v.speak('Something new for you.', f.spend, 'te-IN')).text(), 'SOUND');
  assert.deepEqual([f.sent[0].body.target_language_code, f.sent[0].body.model, f.sent[1].body.text, f.sent[1].body.language_code, f.sent[1].body.model, f.sent[1].body.speaker], ['te-IN', 'sarvam-translate:v1', '10 రెప్స్. విశ్రాంతి తీసుకోండి.', 'te-IN', 'bulbul:v3', 'ishita']);
  await (await v.speak('7', f.spend, 'hi-IN')).cancel();
  assert.deepEqual([f.sent.length, f.sent[2].body.text, f.sent[2].body.model], [3, '7', 'bulbul:v4-flash'], 'a number needs no translation');
});
test('Dubbing: only sound is sent, the key never goes to the file store, and odd addresses are refused', async () => {
  const f = dubber();
  assert.equal(Buffer.from(await f.all.dub(Buffer.from('MP3'), 7.2, 'od-IN', f.spend)).toString(), 'WAVE');
  assert.deepEqual([f.sent[0].body.target_langs, f.sent[0].body.export_options, f.sent[0].body.voice_cloning], [['or-IN'], ['audio'], false]);
  for (const s of f.sent.filter((x) => x.url.startsWith('https://store.example'))) assert.equal(s.headers.get('api-subscription-key'), null);
  assert.deepEqual(f.used, [{ model: 'dubbing', dubSeconds: 8 }]);
  assert.ok(Math.abs(rupees(f.used[0]) - 8 / 60 * 40) < 1e-9);
  await assert.rejects(dubber('http://10.0.0.1/x').all.dub(Buffer.from('x'), 1, 'hi-IN', () => {}), /safe address/);
  await assert.rejects(dubber(undefined, 'failed').all.dub(Buffer.from('x'), 1, 'hi-IN', () => {}), /failed/);
});
test('Token Factory: captions are checked in English first, then translated', async () => {
  const reply = (text: string) => ({ id: '1', object: 'chat.completion', created: 1, model: 'x', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ caption: text }) } }], usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } });
  const make = (text: string) => { const f = fake((s) => (s.url.endsWith('/translate') ? { translated_text: 'अनुवाद' } : reply(text))); return { f, write: captionModel(sarvam('secret', f.fetcher)('glm5.3-flash')) }; };
  const good = make('Ten squats with 10 kg.'), facts = ['Goblet squat: 10 kg, 10 reps'];
  assert.deepEqual((await caption({ facts, language: 'hi-IN' }, good.write, good.f.spend, good.f.all.translate)).body, { caption: 'अनुवाद' });
  assert.deepEqual([good.f.sent[0].body.model, good.f.sent[1].body.input], ['glm5.3-flash', 'Ten squats with 10 kg.']);
  const bad = make('I lifted 60 kg.');
  assert.deepEqual([(await caption({ facts, language: 'hi-IN' }, bad.write, bad.f.spend, bad.f.all.translate)).body, bad.f.sent.length], [{ error: 'unusable' }, 1], 'an invented weight is never translated');
  assert.equal((await caption({ facts: [] }, good.write)).status, 400);
  assert.ok(Math.abs(rupees({ model: 'glm5.3-flash', input: 1_000_000, output: 1_000_000 }) - 58.5) < 1e-9);
  const words = await summary({ style: 'friendly', facts, language: 'ta-IN' }, { plan: async () => [], summary: async () => 'Good work.' }, () => {}, async () => { throw new Error('offline'); });
  assert.deepEqual(words.body, { summary: 'Good work.' }, 'without a translation the English words stay');
});
test('over the network: dubs, wrong requests and daily limits', async () => {
  const f = dubber(), parts: Parts = { voice: speaker('secret', { fetcher: f.fetcher, dir: 'nowhere' }), reel: f.all };
  const server = coachServer(parts, { origins: ['http://localhost:8091'], perPerson: 100, perDay: 1000 }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, post = (path: string, body: any) => fetch(url + path, { method: 'POST', body });
  try {
    assert.equal((await post('/note', Buffer.alloc(1_200_000))).status, 400, 'a sound that is too big still gets an answer');
    assert.equal((await post('/import', '')).status, 400);
    assert.equal((await post('/speak', JSON.stringify({ text: 'Hi', language: 'xx' }))).status, 400);
    for (const bad of [{ text: 'Hi', language: 'en-IN' }, { text: '', language: 'hi-IN' }, { text: 'x'.repeat(301), language: 'hi-IN' }]) assert.equal((await post('/dub', JSON.stringify(bad))).status, 400);
    const { id } = await (await post('/dub', JSON.stringify({ text: 'My best rep today.', language: 'hi-IN' }))).json() as { id: string };
    let got = await fetch(`${url}/dub/${id}`);
    for (let i = 0; i < 100 && got.status === 202; i++) { await new Promise((r) => setTimeout(r, 5)); got = await fetch(`${url}/dub/${id}`); }
    assert.deepEqual([got.status, await got.text(), (await fetch(`${url}/dub/${id}`)).status], [200, 'WAVE', 404]);
    let last = 0;
    for (let i = 0; i < 10; i++) last = (await post('/dub', JSON.stringify({ text: 'Again.', language: 'hi-IN' }))).status;
    assert.equal(last, 429, 'the eleventh dub of a day is refused');
  } finally { server.close(); server.closeAllConnections(); }
});
