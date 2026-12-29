import type { AudioSource } from 'expo-audio';
import { Asset } from 'expo-asset';
import { COACH_URL } from '../ai';
import { toWav } from './wav';

// A browser cannot change the volume of other tabs or apps. The coach server can, when it runs on this same Windows computer. The user is never asked.
// Music in this same browser cannot be told apart from the voice. Then the whole browser goes down, and the server plays the voice.
const RENEW = 4000, SOON = 800, RATE = 24_000;
let works = COACH_URL !== null, here = false, broken = false, sounding = false, down: Promise<boolean> | null = null, beat: ReturnType<typeof setInterval> | undefined, line: Promise<unknown> = Promise.resolve();
async function post(path: string, body: string | Uint8Array<ArrayBuffer>, type: string, wait: number): Promise<{ outside?: boolean }> {
  const res = await fetch(`${COACH_URL}${path}`, { method: 'POST', headers: { 'Content-Type': type }, body, signal: AbortSignal.timeout(wait) });
  if (res.status === 404) works = false; // not on this computer
  if (!res.ok) throw new Error(`The volume stays: ${res.status}`);
  return await res.json() as { outside?: boolean };
}
// One after the other, so "up" never overtakes "down".
const order = (to: 'down' | 'up' | 'hush', inside = false) => { const next = line.then(() => post('/quieter', JSON.stringify({ to, inside }), 'application/json', SOON)); line = next.catch(() => {}); return next; };

export const lower = (deviceVoice: boolean) => {
  if (!works) return;
  const ask = () => order('down', deviceVoice || here || broken).then((x) => x.outside === true, () => false);
  down = ask(); clearInterval(beat); beat = setInterval(() => { void ask(); }, RENEW); // without news from here, the server brings the music back
};
export const restore = () => { clearInterval(beat); if (!down) return; down = null; order('up').catch(() => {}); };
// true: the voice has to come from the server. null: there is no such server, so nothing has to be waited for.
export const elsewhere = (): Promise<boolean> | null => (works ? down : null);
// The app's own player is on. It goes down by itself, so this browser stays as it is.
export const playsHere = (yes: boolean) => { here = yes; };
export const silence = () => { if (!sounding) return; sounding = false; order('hush').catch(() => {}); };

const address = (s: AudioSource) => (typeof s === 'number' ? Asset.fromModule(s).uri : typeof s === 'string' ? s : s?.uri ?? '');
export async function speakElsewhere(sounds: AudioSource[], still: () => boolean, onEnd: () => void): Promise<void> {
  try {
    const context = new OfflineAudioContext(1, 1, RATE);
    const parts = await Promise.all(sounds.map(async (s) => {
      const res = await fetch(address(s), { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`The voice did not come: ${res.status}`);
      const wave = (await context.decodeAudioData(await res.arrayBuffer())).getChannelData(0);
      return Int16Array.from(wave, (v) => Math.max(-1, Math.min(1, v)) * 32767).buffer;
    }));
    if (!still()) return;
    sounding = true;
    await post('/quieter/say', toWav(parts, RATE), 'audio/wav', 4000);
    if (!still()) { sounding = true; silence(); return; } // stopped while it was on its way
    setTimeout(() => { if (!still()) return; sounding = false; onEnd(); }, parts.reduce((n, p) => n + p.byteLength, 0) / 2 / RATE * 1000);
  } catch (e) { sounding = false; broken = true; throw e; }
}
