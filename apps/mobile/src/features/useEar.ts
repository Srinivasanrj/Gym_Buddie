import { loudness, VoiceGate } from '@coachmate/rules';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { COACH_URL } from '../ai';
import { usePcm } from '../platform/pcm';

const BEFORE = 0.6, EMPTY = 6000, AGAIN = 5000; // seconds of sound kept from before the first word, and milliseconds to wait for words, and after a problem

// Keeps the microphone on until it is stopped. The sound stays on the device until somebody talks; only then is it sent to be turned into text.
// coachTalks: the coach's own voice should not open the line.
export function useEar(onHeard: (text: string) => void, onWords: (text: string) => void, coachTalks: () => boolean, onTrouble: () => void) {
  const [on, setOn] = useState(false);
  const latest = useRef({ onHeard, onWords, coachTalks, onTrouble });
  useEffect(() => { latest.current = { onHeard, onWords, coachTalks, onTrouble }; });
  const now = useRef({ on: false, gate: new VoiceGate(), kept: [] as ArrayBuffer[], seconds: 0, socket: null as WebSocket | null, workout: null as string | null, notBefore: 0, tap: null as ((sound: ArrayBuffer) => void) | null });

  const open = useCallback(() => {
    const s = now.current, line = new WebSocket(`${COACH_URL!.replace(/^http/, 'ws')}/listen${s.workout ? `?workout=${s.workout}` : ''}`);
    let words = '', over = false, opened = false;
    line.binaryType = 'arraybuffer'; s.socket = line;
    const finish = (text: string, wait = 0) => {
      if (over) return;
      over = true; clearTimeout(empty); line.close();
      if (s.socket !== line) return;
      s.socket = null; s.kept = []; s.seconds = 0; s.notBefore = Date.now() + wait;
      latest.current.onHeard(text);
    };
    const empty = setTimeout(() => { if (!words) { s.gate.noise(0.02); finish(''); } }, EMPTY);
    line.onopen = () => { opened = true; for (const part of s.kept) line.send(part); s.kept = []; };
    line.onmessage = ({ data }) => {
      const m = JSON.parse(String(data)) as { type: 'partial' | 'final' | 'error'; text?: string };
      if (m.type === 'error') { if (!words) latest.current.onTrouble(); return finish(words, AGAIN); }
      words = m.text ?? '';
      if (m.type === 'final') finish(words); else if (s.socket === line) latest.current.onWords(words);
    };
    line.onerror = () => { if (!opened && s.socket === line) latest.current.onTrouble(); finish(words, AGAIN); };
    line.onclose = () => finish(words);
  }, []);

  const hears = useCallback((sound: ArrayBuffer) => {
    const s = now.current;
    s.tap?.(sound);
    if (!s.on) return;
    if (s.socket?.readyState === WebSocket.OPEN) return s.socket.send(sound);
    const seconds = sound.byteLength / 2 / 16_000;
    s.kept.push(sound); s.seconds += seconds;
    if (s.socket) return; // it is connecting: everything is kept until then
    while (s.seconds > BEFORE && s.kept.length > 1) s.seconds -= s.kept.shift()!.byteLength / 2 / 16_000;
    if (s.gate.hears(loudness(new Int16Array(sound)), seconds, latest.current.coachTalks()) && Date.now() >= s.notBefore) open();
  }, [open]);
  const { start: record, stop: silence } = usePcm(hears);

  const stop = useCallback(() => { const s = now.current, line = s.socket; s.on = false; s.socket = null; s.kept = []; s.seconds = 0; line?.close(); silence(); setOn(false); }, [silence]);
  // false: the microphone is not allowed, or it is in use.
  const start = useCallback(async (workout: string | null) => {
    const s = now.current;
    s.workout = workout;
    if (s.on) return true;
    s.on = true; s.gate = new VoiceGate();
    try { if (await record()) { if (s.on) setOn(true); else silence(); return true; } } catch (e) { console.warn('The microphone did not start', e); }
    s.on = false;
    return false;
  }, [record, silence]);
  useEffect(() => stop, [stop]);
  // Never in the background: it goes off with the page, and comes back with it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const s = now.current;
      if (!s.on) return;
      if (state !== 'active') { const line = s.socket; s.socket = null; s.kept = []; s.seconds = 0; line?.close(); silence(); } else record().then((yes) => { if (!yes) stop(); else if (!s.on) silence(); }, (e) => { console.warn('The microphone did not come back', e); stop(); });
    });
    return () => sub.remove();
  }, [record, silence, stop]);
  // A few seconds of what the microphone hears, to find out which song is on. It uses the open microphone, or opens it just for this. null: not allowed.
  const clip = useCallback(async (seconds: number): Promise<Int16Array | null> => {
    const s = now.current, parts: Int16Array[] = [];
    if (s.tap || (!s.on && !await record())) return null;
    s.tap = (sound) => { parts.push(new Int16Array(sound)); };
    await new Promise((done) => setTimeout(done, seconds * 1000));
    s.tap = null; if (!s.on) silence();
    const all = new Int16Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all.length < seconds * 8000 ? null : all;
  }, [record, silence]);
  const isOn = useCallback(() => now.current.on, []);
  return { on, start, stop, isOn, clip };
}
