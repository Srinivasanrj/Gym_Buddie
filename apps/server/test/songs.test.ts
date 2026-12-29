import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { coachServer } from '../src/server.ts';
import { songFinder, type SongFinder } from '../src/songs.ts';

const answers = (body: unknown, seen?: (form: FormData) => void) => songFinder('secret', 'http://x/', (async (_: unknown, init?: RequestInit) => { seen?.(init!.body as FormData); return Response.json(body); }) as typeof fetch);
const sound = new Uint8Array(4);
test('the song and its details are read, and names are made safe', async () => {
  let form: FormData | undefined;
  const got = await answers({ status: 'success', result: { title: 'Believer\n"now"', artist: 'Imagine Dragons', album: 'Evolve', release_date: '2017-06-23', apple_music: { genreNames: ['Music', 'Alternative'] } } }, (f) => { form = f; })(sound);
  assert.deepEqual(got, { title: 'Believer now', artist: 'Imagine Dragons', album: 'Evolve', genre: 'Alternative', year: 2017 });
  assert.equal(form!.get('api_token'), 'secret'); assert.equal(form!.get('return'), 'apple_music'); assert.ok(form!.get('file') instanceof Blob);
});
test('no match is not an error, and a refused key is', async () => {
  for (const result of [null, []]) assert.equal(await answers({ status: 'success', result })(sound), null);
  assert.equal((await answers({ status: 'success', result: { title: 'A', artist: 'B' } })(sound))!.album, null);
  await assert.rejects(answers({ status: 'error', error: { error_code: 900, error_message: 'bad' } })(sound), /900/);
});
function clip(seconds: number) { const b = Buffer.alloc(44 + seconds * 32000); b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(seconds * 32000, 40); return b; }
test('the server passes on only a short clip, and says when it cannot', async () => {
  const ask = async (songs: SongFinder | undefined, body: Uint8Array<ArrayBuffer>) => {
    const server = coachServer({ songs }, { origins: [], perPerson: 20, perDay: 100 }); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try { const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/song`, { method: 'POST', body }); return [res.status, await res.json()]; } finally { server.close(); }
  };
  const song = { title: 'A', artist: 'B', album: null, genre: null, year: null };
  assert.deepEqual(await ask(async () => song, clip(8)), [200, { song }]); assert.deepEqual(await ask(async () => null, clip(8)), [200, { song: null }]);
  assert.equal((await ask(async () => song, clip(20)))[0], 400); assert.equal((await ask(async () => song, Buffer.from('hello')))[0], 400);
  assert.equal((await ask(undefined, clip(8)))[0], 503); assert.equal((await ask(async () => { throw new Error('down'); }, clip(8)))[0], 502);
});
