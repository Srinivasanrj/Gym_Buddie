import * as Speech from 'expo-speech';

let current = 0;      // the utterance being spoken, or 0
let next = 0;

// Corrections interrupt; everything else waits for silence and is dropped if there is none.
export function speak(text: string, important: boolean) {
  if (current && !important) return;
  const id = ++next, wasSpeaking = current !== 0;
  current = id;
  const done = () => { if (current === id) current = 0; };
  const start = () => { if (current === id) Speech.speak(text, { language: 'en-US', rate: 1.05, onDone: done, onStopped: done, onError: done }); };
  if (wasSpeaking) Speech.stop().then(start, start);
  else start();
}

export function hush() {
  current = 0;
  Speech.stop().catch(() => {});
}
