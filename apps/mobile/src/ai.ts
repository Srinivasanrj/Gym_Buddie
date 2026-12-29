import Constants from 'expo-constants';
import type { CustomDraft, Persona, SymptomId } from '@coachmate/rules';
import { readFriend, readMade } from './friend.ts';

// The address of the coach server. It is not a secret: the AI key stays on the server.
// During development it is the computer that runs the app's dev server.
const devHost = __DEV__ ? (Constants.expoConfig?.hostUri ?? 'localhost').split(':')[0] : null;
export const COACH_URL: string | null = process.env.EXPO_PUBLIC_COACH_URL || (devHost ? `http://${devHost}:8787` : null);

// Asks the coach server for something, and gives up after a while. A workout never waits for this.
type Options = { workout?: string | null; seconds: number };
export const askServer = <T>(path: '/plan' | '/summary' | '/speak' | '/steps' | '/caption' | '/dub', body: object, options: Options) => post<T>(path, JSON.stringify(body), 'application/json', options);
// A sound or a picture the user chose to send.
export const sendFile = <T>(path: '/note' | '/import' | '/song', bytes: Uint8Array<ArrayBuffer>, type: string, options: Options) => post<T>(path, bytes, type, options);
async function post<T>(path: string, body: string | Uint8Array<ArrayBuffer>, type: string, { workout, seconds }: Options): Promise<T> {
  if (!COACH_URL) throw new Error('There is no coach server.');
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), seconds * 1000);
  try {
    const res = await fetch(`${COACH_URL}${path}`, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': type, ...(workout && { 'X-Workout': workout }) }, body });
    if (!res.ok) throw new Error(`The coach server answered ${res.status}.`);
    return await res.json() as T;
  } finally { clearTimeout(timer); }
}

// One line in the coach's own English voice.
export async function speakLine(text: string, workout: string): Promise<Blob> {
  const { id } = await askServer<{ id: string }>('/speak', { text }, { workout, seconds: 10 }), res = await fetch(`${COACH_URL}/audio/${id}.mp3`);
  if (!res.ok) throw new Error(`The sound was not ready: ${res.status}`);
  return res.blob();
}
// The same line, dubbed into another language by Content Studio. It takes a while, so the server is asked again and again.
export async function getDub(text: string, language: string, workout: string, stopped: () => boolean): Promise<Blob> {
  const { id } = await askServer<{ id: string }>('/dub', { text, language }, { workout, seconds: 20 });
  for (const end = Date.now() + 300_000; Date.now() < end && !stopped(); await new Promise((r) => setTimeout(r, 3000))) {
    const res = await fetch(`${COACH_URL}/dub/${id}`);
    if (res.status === 200) return res.blob();
    if (res.status !== 202) throw new Error(`The dub failed: ${res.status}`);
  }
  throw new Error('The dub took too long.');
}

// A workout the buddy makes for what the user just said. null: it made none. The app checks it before it is saved.
export async function askWorkout(text: string, facts: string[], options: { gym: string[]; home: string[] }, persona: Persona | null, seconds: number): Promise<{ danger: true; symptom: SymptomId | null } | { danger: false; made: CustomDraft | null }> {
  const res = await fetch(`${COACH_URL}/chat`, { method: 'POST', signal: AbortSignal.timeout(seconds * 1000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ style: 'funny', persona, facts, options, messages: [{ id: '0', role: 'user', parts: [{ type: 'text', text }] }] }) });
  if (!res.ok) throw new Error(`The coach server answered ${res.status}.`);
  const stream = await res.text(), made = readMade(stream);
  if (made) return { danger: false, made };
  const got = readFriend(stream);
  return got.danger ? got : { danger: false, made: null };
}

// One spoken turn with the coach. The server sends its answer as an AI SDK chat stream, here read in one go.
export type FriendTurn = { role: 'user' | 'assistant'; text: string };
export async function askFriend(turns: FriendTurn[], facts: string[], persona: Persona | null): Promise<ReturnType<typeof readFriend>> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 13_000);
  try {
    const res = await fetch(`${COACH_URL}/chat`, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ style: 'funny', persona, facts, messages: turns.map((t, i) => ({ id: String(i), role: t.role, parts: [{ type: 'text', text: t.text }] })) }) });
    if (!res.ok) throw new Error(`The coach server answered ${res.status}.`);
    return readFriend(await res.text());
  } finally { clearTimeout(timer); }
}
