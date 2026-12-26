import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { captionModel, sarvam } from '../src/ai.ts';
import { answer, caption, summary } from '../src/coach.ts';
import { more } from '../src/more.ts';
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
  return { sent, used, fetcher, spend: (u: Used) => { used.push(u); }, all: more('secret', { fetcher, every: 1 }) };
}
const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(60)]), jpg = Buffer.from([0xFF, 0xD8, 0xFF, 0]);

test('Mayura: the coach’s fixed lines are spoken in the language the user picked', async () => {
  const f = fake((s) => (s.url.endsWith('/translate') ? { translated_text: '10 రెప్స్. విశ్రాంతి తీసుకోండి.' } : new Response('SOUND')));
  const v = speaker('secret', { fetcher: f.fetcher, dir: 'nowhere', translate: f.all.translate });
  assert.equal(await new Response(await v.speak('Something new for you.', f.spend, 'te-IN')).text(), 'SOUND');
  assert.deepEqual([f.sent[0].body.target_language_code, f.sent[0].body.model, f.sent[1].body.text, f.sent[1].body.language_code, f.sent[1].body.model, f.sent[1].body.speaker], ['te-IN', 'mayura:v1', '10 రెప్స్. విశ్రాంతి తీసుకోండి.', 'te-IN', 'bulbul:v3', 'shubh']);
  await (await v.speak('7', f.spend, 'hi-IN')).cancel();
  assert.deepEqual([f.sent.length, f.sent[2].body.text, f.sent[2].body.model], [3, '7', 'bulbul:v4-flash'], 'a number needs no translation');
});
test('Prism: a sure answer picks the button, an unsure or broken one leaves the coach’s choice', async () => {
  const input = { style: 'friendly', facts: ['Goal: muscle.'], messages: [{ role: 'user', parts: [{ type: 'text', text: 'call me on 98765 43210, show my week' }] }] };
  const coach = { reply: async () => ({ reply: 'Here it is.', action: 'none' as const, urgent: false }) };
  const action = async (reply: unknown) => { const f = fake(() => reply), { body } = await answer(input, coach, f.spend, f.all.decide); return { action: (body as { action: string }).action, f }; };
  const sure = await action({ answers: { button: { type: 'choice', choice: 'plan', confidence: 0.9 } }, usage: { input_tokens: 200 } });
  assert.equal(sure.action, 'plan');
  assert.equal(sure.f.sent[0].url, 'https://api.sarvam.ai/v2/systemone');
  assert.equal(sure.f.sent[0].body.state, 'call me on [number], show my week');
  assert.deepEqual(sure.f.used, [{ model: 'sarvam-prism', input: 200 }]);
  assert.equal((await action({ answers: { button: { choice: 'plan', confidence: 0.4 } } })).action, 'none');
  assert.equal((await action({ answers: { button: { choice: 'delete', confidence: 1 } } })).action, 'none');
  assert.equal((await action(new Response('{}', { status: 503 }))).action, 'none');
});
test('Prism never softens danger', async () => {
  const f = fake(() => ({ answers: { button: { choice: 'today', confidence: 1 } } }));
  const { body } = await answer({ style: 'friendly', facts: [], messages: [{ role: 'user', parts: [{ type: 'text', text: 'I feel strange' }] }] }, { reply: async () => ({ reply: 'Go on', action: 'today', urgent: true }) }, f.spend, f.all.decide);
  assert.deepEqual(body, { source: 'safety_rule', symptom: null });
});
test('Dictate: sound goes up as a form, clean text comes back', async () => {
  const f = fake(() => ({ text: ' Goblet squat felt heavy. ', transcript: 'um goblet squat felt heavy', usage: { audio_duration_s: 6 } }));
  assert.equal(await f.all.note(wav, f.spend), 'Goblet squat felt heavy.');
  const form = f.sent[0].body as FormData;
  assert.deepEqual([f.sent[0].url, f.sent[0].headers.get('api-subscription-key'), f.sent[0].headers.get('content-type'), form.get('language_code'), (form.get('file') as File).size], ['https://api.sarvam.ai/v2/dictate', 'secret', null, 'auto', wav.length]);
  assert.ok(JSON.parse(String(form.get('vocabulary'))).some((w: { word: string }) => w.word === 'Goblet squat'));
  assert.deepEqual(f.used, [{ model: 'dictate', audioSeconds: 6 }]);
});
test('Document AI: waits for the job and reads the names; a failed job is an error', async () => {
  let looks = 0;
  const f = fake((s) => (s.url.endsWith('/extract') ? { job_id: 'j1' } : s.url.endsWith('/status') ? { status: ++looks < 3 ? 'processing' : 'completed' } : { result: { exercises: [{ name: 'Leg Press' }, { name: null }, { name: ' Plank ' }] } }));
  assert.deepEqual(await f.all.scan(jpg, f.spend), ['Leg Press', 'Plank']);
  assert.deepEqual([looks, f.used], [3, [{ model: 'document-ai-extract', pages: 1 }]]);
  const bad = fake((s) => (s.url.endsWith('/extract') ? { job_id: 'j1' } : { status: 'failed' }));
  await assert.rejects(bad.all.scan(jpg, bad.spend), /failed/);
});
const dubber = (upload = 'https://store.example/up', state = 'completed') => fake((s) => (s.url.endsWith('/dubbing/jobs') ? { data: { job_id: 'd1', upload_url: upload } } : s.method === 'PUT' ? new Response('') : s.url.endsWith('/start') ? {}
  : s.url.endsWith('/live-status') ? { data: { status: state } } : s.url.includes('/export-status') ? { data: { exports: [{ export_type: 'audio', status: 'completed', download_url: 'https://store.example/down' }] } } : s.url === 'https://store.example/down' ? new Response('WAVE') : new Response('MP3')));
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
test('over the network: notes, plans, dubs, wrong files and daily limits', async () => {
  const f = dubber(), parts: Parts = { voice: speaker('secret', { fetcher: f.fetcher, dir: 'nowhere' }), more: { ...f.all, note: async () => 'Felt good.', scan: async () => ['Plank'] } };
  const server = coachServer(parts, { origins: ['http://localhost:8091'], perPerson: 100, perDay: 1000 }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, post = (path: string, body: any) => fetch(url + path, { method: 'POST', body });
  try {
    assert.deepEqual([await (await post('/note', wav)).json(), await (await post('/scan', jpg)).json()], [{ text: 'Felt good.' }, { names: ['Plank'] }]);
    assert.deepEqual([(await post('/note', jpg)).status, (await post('/scan', wav)).status, (await post('/scan', '')).status, (await post('/note', Buffer.concat([wav, Buffer.alloc(1_200_000)]))).status], [400, 400, 400, 400]);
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
