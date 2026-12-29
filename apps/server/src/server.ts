import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isLanguage, isPersona, type Persona, URGENT_UNSURE, urgentInText, urgentReply, withoutContacts } from '@coachmate/rules';
import { createUIMessageStream, pipeUIMessageStreamToResponse } from 'ai';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Mixer } from './mixer.ts';
import type { Writer } from './ai.ts';
import { answer, caption, failed, plan, summary } from './coach.ts';
import { SARVAM } from './config.ts';
import { fileType, isStep, wavSeconds, type Extras } from './extras.ts';
import type { ReelVoice } from './reelvoice.ts';
import type { SongFinder } from './songs.ts';
import type { CoachModel, PlanModel } from './model.ts';
import { rupees, workoutId, type Entry, type Spend } from './usage.ts';
import type { Speaker } from './voice.ts';

export type Parts = { coach?: CoachModel; planner?: PlanModel; voice?: Speaker; extras?: Extras; reel?: ReelVoice; songs?: SongFinder; writer?: Writer; mixer?: Mixer; listen?: (app: WebSocket, spend: Spend) => void };
export type Options = { origins: string[]; perPerson: number; perDay: number; ipHeader?: string; now?: () => number; log?: (entry: Entry) => void };
const WINDOW = 10 * 60_000, DAY = 24 * 60 * 60_000, MAX_BYTES = 64_000, SPOKEN_MAX = 600, VOICE_TIMES = 15, WAITING = 200, MAX_NOTE = 1_000_000, MAX_LINE = 3_000_000, MAX_PLAN = 6_000_000, NOTE_SECONDS = 30, SONG_SECONDS = 12, SONGS_A_DAY = 300, DUB_MAX = 300;
type Dub = { sound: Uint8Array | null; failed: boolean };
const PATHS = ['/chat', '/plan', '/summary', '/speak', '/steps', '/note', '/import', '/caption', '/dub', '/song'], VOICE = ['/speak', '/steps', '/note', '/song'];

async function readBytes(req: IncomingMessage, max: number): Promise<Buffer<ArrayBuffer>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) { size += part.length; if (size > max * 4) throw new Error('far too big'); if (size <= max) parts.push(part); }
  // Read to the end but not kept, so the sender still gets a proper answer.
  if (size > max) throw new Error('too big');
  return Buffer.concat(parts);
}
const complain = (e: unknown) => console.error(e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : 'Unknown error');
const readJson = async (req: IncomingMessage): Promise<unknown> => JSON.parse((await readBytes(req, MAX_BYTES)).toString('utf8'));

// Keeps nothing a person wrote or said: it is answered and forgotten. Request counts are held in memory, and amounts used are logged.
export function coachServer({ coach, planner, voice, extras, reel, songs, writer, mixer, listen }: Parts, { origins, perPerson, perDay, ipHeader, now = Date.now, log }: Options) {
  let seen = new Map<string, number>(), windowStart = now(), dayStart = now(), today = 0, characters = 0, seconds = 0, pages = 0, dubs = 0, lookups = 0;
  const lines = new Map<string, { text: string; workout: string; language?: string; persona?: Persona }>(); // waiting to be spoken, for the few moments until the app asks for the sound
  const dubbed = new Map<string, Dub>(); // finished sounds, until the app has fetched them
  const roll = () => {
    if (now() - windowStart > WINDOW) { seen = new Map(); windowStart = now(); }
    if (now() - dayStart > DAY) { today = characters = seconds = pages = dubs = lookups = 0; dayStart = now(); }
  };
  // Speech is many small requests, so it has its own, larger allowance and a limit on what it may cost in a day.
  const allowed = (who: string, kind: 'words' | 'voice' = 'words') => {
    roll();
    const id = `${kind} ${who}`, used = seen.get(id) ?? 0;
    if (used >= perPerson * (kind === 'voice' ? VOICE_TIMES : 1) || (kind === 'words' ? today >= perDay : characters >= SARVAM.perDay.characters || seconds >= SARVAM.perDay.audioMinutes * 60)) return false;
    seen.set(id, used + 1); if (kind === 'words') today++;
    return true;
  };
  const spender = (workout: string): Spend => (used) => { characters += used.characters ?? 0; seconds += used.audioSeconds ?? 0; pages += used.pages ?? 0; log?.({ at: new Date(now()).toISOString(), workout, ...used, rupees: rupees(used) }); };
  // Behind a host's front door every visitor has the same address, so the host passes the real one in a header.
  const person = (req: IncomingMessage) => { const given = ipHeader && req.headers[ipHeader]; return (typeof given === 'string' && given.trim()) || (req.socket.remoteAddress ?? '?'); };
  // A phone names this server itself as the origin of its socket.
  const known = (req: IncomingMessage) => { const { origin, host } = req.headers; return !origin || origins.includes(origin) || origin === `http://${host}` || origin === `https://${host}`; };

  const server = createServer(async (req, res) => {
    const { origin } = req.headers, who = person(req), send = (status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    res.setHeader('Vary', 'Origin'); res.setHeader('Cache-Control', 'no-store');
    if (origin && !origins.includes(origin)) return send(403, { error: 'bad_origin' });
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Workout'); }
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true });

    // The sound of a line that was just asked for. The address is random and works once, so no words end up in a web address.
    const id = req.method === 'GET' ? /^\/audio\/([0-9a-f-]{36})\.mp3$/.exec(req.url ?? '')?.[1] : undefined;
    if (id) {
      const line = lines.get(id);
      if (!line || !voice) return send(404, { error: 'not_found' });
      lines.delete(id);
      const head = () => res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cross-Origin-Resource-Policy': 'cross-origin' });
      try {
        const ready = await voice.stored(line.text, line.language, line.persona);
        if (ready) { head().end(ready); return; }
        const sound = await voice.speak(line.text, spender(line.workout), line.language, line.persona);
        head();
        const live = Readable.fromWeb(sound as import('node:stream/web').ReadableStream);
        live.on('error', () => {}); // when the listener has already left, a late error would stop the whole server
        try { await pipeline(live, res); } finally { live.destroy(); }
      } catch (e) {
        console.error(e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : 'Unknown speech error');
        if (!res.headersSent) send(502, { error: 'unavailable' }); else res.destroy();
      }
      return;
    }

    const wanted = req.method === 'GET' ? /^\/dub\/([0-9a-f-]{36})$/.exec(req.url ?? '')?.[1] : undefined;
    if (wanted) {
      const d = dubbed.get(wanted);
      if (!d) return send(404, { error: 'not_found' });
      if (d.failed) { dubbed.delete(wanted); return send(502, { error: 'unavailable' }); }
      if (!d.sound) return send(202, { ready: false });
      dubbed.delete(wanted);
      res.writeHead(200, { 'Content-Type': 'audio/wav' }).end(d.sound); return;
    }

    // Other sounds of this computer go down while the buddy talks. Only for a page on this same computer.
    if (req.method === 'POST' && (req.url === '/quieter' || req.url === '/quieter/say')) {
      if (!mixer || !/^(?:::1|(?:::ffff:)?127\.\d+\.\d+\.\d+)$/.test(req.socket.remoteAddress ?? '')) return send(404, { error: 'not_found' });
      try {
        if (req.url === '/quieter/say') {
          const file = await readBytes(req, MAX_LINE), length = wavSeconds(file, 24_000);
          if (length === null || length > 60) return send(400, { error: 'bad_request' });
          await mixer.say(file); return send(200, { ok: true });
        }
        const { to, inside } = (await readJson(req) ?? {}) as { to?: unknown; inside?: unknown };
        if (to === 'down') return send(200, { outside: await mixer.down(req.socket.remotePort ?? 0, inside === true) });
        if (to !== 'up' && to !== 'hush') return send(400, { error: 'bad_request' });
        await mixer[to](); return send(200, { ok: true });
      } catch (e) { complain(e); return send(503, { error: 'unavailable' }); }
    }

    if (req.method !== 'POST' || !PATHS.includes(req.url!)) return send(404, { error: 'not_found' });
    if (!allowed(who, VOICE.includes(req.url!) ? 'voice' : 'words')) return send(429, { error: 'busy' });
    if (req.url === '/note' || req.url === '/import') {
      const plan = req.url === '/import', spend = spender(workoutId(req.headers['x-workout']));
      let file: Buffer<ArrayBuffer>;
      try { file = await readBytes(req, plan ? MAX_PLAN : MAX_NOTE); } catch { return send(400, { error: 'bad_request' }); }
      const type = plan ? fileType(file) : null, length = plan ? null : wavSeconds(file);
      if (plan ? !type : length === null || length < 0.3 || length > NOTE_SECONDS) return send(400, { error: 'bad_request' });
      if (!extras) return send(503, { error: 'no_key' });
      if (plan && pages >= SARVAM.perDay.pages) return send(429, { error: 'busy' });
      try {
        if (type) return send(200, { exercises: await extras.readPlan(file, type, spend) });
        const text = await extras.note(file, spend);
        return send(200, { text, symptom: urgentInText(text) });
      } catch (e) { const { status, body } = failed(e); return send(status, body); }
    }
    // Which song is on. The sound is passed on once, and not kept here.
    if (req.url === '/song') {
      let file: Buffer<ArrayBuffer>;
      try { file = await readBytes(req, MAX_NOTE); } catch { return send(400, { error: 'bad_request' }); }
      const length = wavSeconds(file);
      if (length === null || length < 3 || length > SONG_SECONDS) return send(400, { error: 'bad_request' });
      if (!songs) return send(503, { error: 'no_key' });
      if (lookups >= SONGS_A_DAY) return send(429, { error: 'busy' });
      lookups++;
      try { return send(200, { song: await songs(file) }); } catch (e) { complain(e); return send(502, { error: 'unavailable' }); }
    }
    let input: unknown;
    try { input = await readJson(req); } catch { return send(400, { error: 'bad_request' }); }
    const workout = workoutId(req.headers['x-workout']), spend = spender(workout);
    if (req.url === '/speak') {
      const { text, language, persona } = (input ?? {}) as { text?: unknown; language?: unknown; persona?: unknown };
      if (typeof text !== 'string' || !text.trim() || text.length > SPOKEN_MAX || (language !== undefined && !isLanguage(language))) return send(400, { error: 'bad_request' });
      if (!voice) return send(503, { error: 'no_key' });
      if (lines.size >= WAITING) lines.delete(lines.keys().next().value!);
      const key = randomUUID();
      lines.set(key, { text: text.trim(), workout, language, persona: isPersona(persona) ? persona : undefined });
      return send(200, { id: key });
    }
    if (req.url === '/steps') {
      const { exercise, language } = (input ?? {}) as { exercise?: string; language?: string };
      if (!isStep(exercise, language)) return send(400, { error: 'bad_request' });
      if (!extras) return send(503, { error: 'no_key' });
      try { return send(200, { steps: await extras.steps(exercise!, language!, spend) }); } catch (e) { const { status, body } = failed(e); return send(status, body); }
    }
    if (req.url === '/dub') {
      const { text, language, persona } = (input ?? {}) as { text?: unknown; language?: unknown; persona?: unknown };
      if (typeof text !== 'string' || !text.trim() || text.length > DUB_MAX || !isLanguage(language) || language === 'en-IN') return send(400, { error: 'bad_request' });
      if (!voice || !reel) return send(503, { error: 'no_key' });
      if (dubs >= SARVAM.perDay.dubs) return send(429, { error: 'busy' });
      dubs++;
      const key = randomUUID(), d: Dub = { sound: null, failed: false }, line = withoutContacts(text.trim());
      if (dubbed.size >= WAITING) dubbed.delete(dubbed.keys().next().value!);
      dubbed.set(key, d);
      // Takes a minute or so, so the app gets a number now and asks again.
      void (async () => {
        const mp3 = new Uint8Array(await new Response(await voice.speak(line, spend, 'en-IN')).arrayBuffer());
        d.sound = await reel.dub(mp3, mp3.length / 8000, language, spend); // 64 kbit a second
      })().catch((e) => { complain(e); d.failed = true; });
      return send(202, { id: key });
    }
    if (req.url === '/caption') {
      if (!writer) return send(503, { error: 'no_key' });
      const { status, body } = await caption(input, writer, spend, reel?.translate);
      return send(status, body);
    }
    if (req.url !== '/chat') {
      if (!planner) return send(503, { error: 'no_key' });
      const { status, body } = await (req.url === '/plan' ? plan(input, planner, spend) : summary(input, planner, spend, reel?.translate));
      return send(status, body);
    }
    const { status, body } = await answer(input, coach ?? noCoach, spend, extras?.sort);
    if ('error' in body) return send(status, body);
    // Sent as an AI SDK chat stream, but only once the whole reply has passed the rules: unchecked words never leave the server.
    const { text, metadata } = body.source === 'ai' ? { text: body.reply, metadata: { source: body.source, action: body.action, memory: body.memory, sessions: body.sessions, persona: body.persona } }
      : { text: body.symptom ? urgentReply(body.symptom) : URGENT_UNSURE, metadata: { source: body.source, action: null, symptom: body.symptom } };
    await pipeUIMessageStreamToResponse({ response: res, stream: createUIMessageStream({ execute: ({ writer }) => {
      writer.write({ type: 'start', messageMetadata: metadata });
      writer.write({ type: 'text-start', id: 'reply' }); writer.write({ type: 'text-delta', id: 'reply', delta: text }); writer.write({ type: 'text-end', id: 'reply' });
      writer.write({ type: 'finish' });
    } }) });
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_BYTES });
  server.on('upgrade', (req, socket, head) => {
    const refuse = (why: string) => { socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`); };
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== '/listen') return refuse('404 Not Found');
    if (!known(req)) return refuse('403 Forbidden');
    if (!listen) return refuse('503 Service Unavailable');
    if (!allowed(person(req), 'voice')) return refuse('429 Too Many Requests');
    sockets.handleUpgrade(req, socket, head, (app) => listen(app, spender(workoutId(url.searchParams.get('workout')))));
  });
  return server;
}
// Even without a key, an emergency still gets the fixed advice.
const noCoach: CoachModel = { reply: async () => { const { NoKeyError } = await import('./model.ts'); throw new NoKeyError('SARVAM_API_KEY is not set.'); } };
