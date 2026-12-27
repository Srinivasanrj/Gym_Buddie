// Sarvam's voice and ears. The key stays here: the app only ever talks to this server.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_PHRASES } from '@coachmate/pose';
import { BUDDY_PHRASES, GUIDE_PHRASES, languageOf, type Persona } from '@coachmate/rules';
import { WebSocket } from 'ws';
import { SARVAM } from './config.ts';
import type { Translate } from './reelvoice.ts';
import type { Spend } from './usage.ts';

const KEEP = fileURLToPath(new URL('../data/voice/', import.meta.url));
const COMMON = new Set([...CAMERA_PHRASES, ...GUIDE_PHRASES, ...BUDDY_PHRASES]);

export type Speaker = { stored(text: string, language?: string, persona?: Persona): Promise<Uint8Array | null>; speak(text: string, spend: Spend, language?: string, persona?: Persona): Promise<ReadableStream<Uint8Array>> };
// language: the one the user picked. An English line is put into it first, by Sarvam Translate.
export function speaker(key: string, { fetcher = fetch, dir = KEEP, translate }: { fetcher?: typeof fetch; dir?: string; translate?: Translate } = {}): Speaker {
  const place = (text: string, asked?: string, persona: Persona = 'bro') => { const language = asked ?? languageOf(text), model = SARVAM.models.speak, voice = SARVAM.voices[persona]; return { language, model, voice, file: join(dir, `${createHash('sha256').update(JSON.stringify([model, voice, language, text])).digest('hex')}.mp3`) }; };
  return {
    // Only the app's own fixed phrases are ever kept. What the coach says to a person is not.
    stored: async (text, asked, persona) => (COMMON.has(text) ? readFile(place(text, asked, persona).file).catch(() => null) : null),
    async speak(text, spend, asked, persona) {
      const { language, model, voice, file } = place(text, asked, persona);
      const words = translate && language !== 'en-IN' && languageOf(text) === 'en-IN' && /[a-z]/i.test(text) ? await translate(text, language, spend) : text;
      const res = await fetcher(`${SARVAM.api}/text-to-speech/stream`, {
        method: 'POST', headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(SARVAM.timeouts.speak * 4),
        body: JSON.stringify({ text: words, language_code: language, model, speaker: voice, output_audio_codec: 'mp3', speech_sample_rate: 24000, output_audio_bitrate: '64k' }),
      });
      if (!res.ok || !res.body) { await res.body?.cancel(); throw new Error(`Speech failed: ${res.status}`); }
      spend({ model, characters: words.length });
      if (!COMMON.has(text)) return res.body;
      const parts: Uint8Array[] = [];
      return res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(part, out) { parts.push(part); out.enqueue(part); },
        async flush() { try { await mkdir(dir, { recursive: true }); await writeFile(file, Buffer.concat(parts)); } catch (e) { console.error('A phrase was not saved:', e); } },
      }));
    },
  };
}

export type Heard = { type: 'partial' | 'final'; text: string } | { type: 'error' };
// Passes sound on while the user talks, and words back as they are understood. One turn, then it closes. No sound is kept.
export function listen(app: WebSocket, key: string, spend: Spend, url = SARVAM.api.replace(/^http/, 'ws')) {
  const { mode, language, silenceMs, maxSeconds } = SARVAM.hear, RATE = 16_000, FRAME = 8_000;
  const query = new URLSearchParams({ model: SARVAM.models.hear, mode, language_code: language, encoding: 'linear16', sample_rate: String(RATE), endpointing: 'vad', silence_duration_ms: String(silenceMs) });
  const up = new WebSocket(`${url}/speech-to-text-realtime/ws?${query}`, { headers: { 'api-subscription-key': key }, handshakeTimeout: 5000 });
  let bytes = 0, ended = false, closed = false, waiting: string[] = [];
  const tell = (m: Heard) => { if (app.readyState === WebSocket.OPEN) app.send(JSON.stringify(m)); };
  const pass = (m: object) => { const line = JSON.stringify(m); if (up.readyState === WebSocket.OPEN) up.send(line); else if (up.readyState === WebSocket.CONNECTING) waiting.push(line); };
  const end = () => { if (!ended) { ended = true; pass({ event: 'end' }); } };
  const close = () => {
    if (closed) return;
    closed = true; waiting = [];
    if (bytes) spend({ model: SARVAM.models.hear, audioSeconds: bytes / 2 / RATE });
    app.close(); if (up.readyState === WebSocket.CONNECTING) up.terminate(); else up.close();
  };
  up.on('open', () => { for (const line of waiting) up.send(line); waiting = []; });
  up.on('message', (data) => {
    let m: { event?: string; text?: string; is_fatal?: boolean; code?: string };
    try { m = JSON.parse(String(data)); } catch { return; }
    if (m.event === 'transcript.partial' && m.text) tell({ type: 'partial', text: m.text });
    else if (m.event === 'transcript.final') { if (m.text?.trim()) { tell({ type: 'final', text: m.text.trim() }); end(); } }
    else if (m.event === 'session.end') close();
    else if (m.event === 'error') { console.error(`Listening failed: ${m.code}`); if (m.is_fatal) { tell({ type: 'error' }); close(); } }
  });
  up.on('error', (e) => { console.error(`Listening failed: ${e.message.slice(0, 200)}`); tell({ type: 'error' }); close(); });
  up.on('close', close);
  app.on('message', (data, binary) => {
    if (ended) return;
    if (!binary) return end();
    const sound = Buffer.concat(Array.isArray(data) ? data : [Buffer.from(data as Buffer)]);
    bytes += sound.length;
    for (let i = 0; i < sound.length; i += FRAME) pass({ event: 'audio_input', audio: sound.subarray(i, i + FRAME).toString('base64') });
    if (bytes > maxSeconds * RATE * 2) end();
  });
  app.on('close', close); app.on('error', close);
}
