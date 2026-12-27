import { ExpoSpeechRecognitionModule as Mic, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';
import { COACH_URL } from '../ai';
import { usePcm } from '../platform/pcm';
import { hush } from '../platform/voice';

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is turned off for this app. You can allow it in your settings, or type instead.',
  'service-not-allowed': 'This device cannot turn speech into text. Please type instead.',
  'language-not-supported': 'This device cannot understand English speech yet. Please type instead.',
  network: 'Speech needs the internet on this device. Please type instead.',
  busy: 'The microphone is busy. Try again in a moment.',
};
export const NOTHING = 'I did not hear anything. Try again, or type instead.';
const available = () => { try { return Mic.isRecognitionAvailable(); } catch { return false; } };
const OPEN = 4000, QUIET = 12_000; // milliseconds to connect, and to wait for the first word

// Listens only after a tap, until the user stops talking. The sound itself is never saved.
// sarvam: the user agreed to it. It understands Hindi, Tamil, English and mixed speech. Without it, the device listens, in English.
export function useMic(onHeard: (text: string) => void, onProblem: (text: string) => void, sarvam: boolean) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [deviceCan] = useState(available);
  const last = useRef(''), socket = useRef<WebSocket | null>(null), online = sarvam && COACH_URL !== null;
  const hears = useCallback((sound: ArrayBuffer) => { if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(sound); }, []);
  const pcm = usePcm(hears), { stop: silence } = pcm;

  const done = (text: string) => { last.current = ''; setListening(false); setHeard(''); if (text) onHeard(text); };
  useSpeechRecognitionEvent('result', (e) => { last.current = e.results[0]?.transcript ?? ''; setHeard(last.current); });
  useSpeechRecognitionEvent('error', (e) => { if (e.error !== 'aborted') { last.current = ''; onProblem(PROBLEMS[e.error] ?? NOTHING); } });
  useSpeechRecognitionEvent('end', () => done(last.current.trim()));
  useEffect(() => () => { const s = socket.current; socket.current = null; s?.close(); silence(); try { Mic.abort(); } catch { /* it was not listening */ } }, [silence]);

  const onDevice = async () => {
    if (!deviceCan) { setListening(false); return onProblem('I cannot listen right now. Please type instead.'); }
    if (!(await Mic.requestPermissionsAsync()).granted) { setListening(false); return onProblem(PROBLEMS['not-allowed']); }
    try { Mic.start({ lang: 'en-US', interimResults: true, continuous: false }); setListening(true); } catch (e) { console.error(e); setListening(false); onProblem(PROBLEMS['service-not-allowed']); }
  };
  const start = async () => {
    if (listening) return;
    hush(); last.current = ''; setHeard('');
    if (!online) return onDevice();
    setListening(true);
    const s = new WebSocket(`${COACH_URL!.replace(/^http/, 'ws')}/listen`);
    let words = '', opened = false, over = false;
    s.binaryType = 'arraybuffer';
    socket.current = s;
    const finish = (then: () => void) => { if (over) return; over = true; clearTimeout(slow); clearTimeout(quiet); silence(); s.close(); if (socket.current !== s) return; socket.current = null; then(); };
    // If Sarvam cannot be reached, the device listens instead. Words that were already understood are never thrown away.
    const failed = () => finish(() => { if (words) done(words); else void onDevice(); });
    const slow = setTimeout(() => { if (!opened) failed(); }, OPEN), quiet = setTimeout(() => { if (!words) finish(() => { done(''); onProblem(NOTHING); }); }, OPEN + QUIET);
    s.onopen = async () => {
      opened = true;
      try { if (!await pcm.start()) finish(() => { done(''); onProblem(PROBLEMS['not-allowed']); }); else if (over) silence(); } catch (e) { console.error(e); finish(() => { done(''); onProblem(PROBLEMS.busy); }); }
    };
    s.onmessage = ({ data }) => {
      const m = JSON.parse(String(data)) as { type: 'partial' | 'final' | 'error'; text?: string };
      if (m.type === 'error') return failed();
      words = m.text ?? ''; setHeard(words);
      if (m.type === 'final') finish(() => done(words));
    };
    s.onerror = failed;
    s.onclose = () => finish(() => { if (words) done(words); else if (opened) { done(''); onProblem(NOTHING); } else void onDevice(); });
  };
  return {
    canListen: online || deviceCan, listening, heard, start,
    // Stops at once and throws away what was heard.
    cancel: () => { const s = socket.current; socket.current = null; last.current = ''; s?.close(); silence(); try { Mic.abort(); } catch { /* it was not listening */ } setListening(false); setHeard(''); },
    stop: () => { const s = socket.current; if (s?.readyState === WebSocket.OPEN) { silence(); s.send(JSON.stringify({ event: 'end' })); } else if (s) { socket.current = null; s.close(); silence(); setListening(false); setHeard(''); } else Mic.stop(); },
  };
}
