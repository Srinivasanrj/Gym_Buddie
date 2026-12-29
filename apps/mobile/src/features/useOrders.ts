import { callsBuddy } from '@coachmate/rules';
import { ExpoSpeechRecognitionModule as Ear, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';

const available = () => { try { return Ear.isRecognitionAvailable(); } catch { return false; } };
// Listens for short orders all the time, like a smart speaker, with the device's own speech service. It needs no coach server.
// onOrder: true when it was an order. onCall: the user said "Buddy", so the music can make room for the rest.
export function useOrders(on: boolean, onOrder: (text: string) => boolean, onCall: () => void, onTrouble: () => void) {
  const [can] = useState(available), now = useRef({ on: false, running: false, done: false, called: false, fails: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined }), latest = useRef({ onOrder, onCall, onTrouble });
  useEffect(() => { latest.current = { onOrder, onCall, onTrouble }; });
  const listen = useCallback(() => {
    const s = now.current;
    if (!s.on || s.running) return;
    try { s.running = true; s.done = s.called = false; Ear.start({ lang: 'en-IN', interimResults: true, continuous: true }); } catch (e) { console.warn('It cannot listen for orders', e); s.running = false; }
  }, []);
  useSpeechRecognitionEvent('result', (e) => {
    const s = now.current, text = e.results[0]?.transcript?.trim() ?? '';
    if (!s.on || !text) return;
    s.fails = 0;
    if (!s.called && callsBuddy(text)) { s.called = true; latest.current.onCall(); }
    // The words grow while the user talks. An order counts once, and only when the sentence is over.
    if (e.isFinal) { s.called = false; latest.current.onOrder(text); }
  });
  useSpeechRecognitionEvent('error', (e) => { const s = now.current; if (!s.on) return; if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { s.on = false; latest.current.onTrouble(); } else if (e.error !== 'no-speech' && e.error !== 'aborted') s.fails++; });
  // Devices stop listening by themselves after a while, so it starts again. After problems it waits longer each time.
  useSpeechRecognitionEvent('end', () => { const s = now.current; s.running = false; if (s.on) { clearTimeout(s.timer); s.timer = setTimeout(listen, Math.min(30_000, 300 * 2 ** s.fails)); } });
  useEffect(() => {
    const s = now.current;
    if (!on || !can) return;
    let gone = false;
    Ear.requestPermissionsAsync().then(({ granted }) => { if (gone) return; if (!granted) return latest.current.onTrouble(); s.on = true; s.fails = 0; listen(); }, (e) => { console.warn('No permission to listen', e); if (!gone) latest.current.onTrouble(); });
    return () => { gone = true; const was = s.on; s.on = false; clearTimeout(s.timer); if (was) try { Ear.abort(); } catch { /* it was not listening */ } };
  }, [on, can, listen]);
  return can;
}
