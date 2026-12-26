import { languageOf, withoutContacts, type Language } from '@coachmate/rules';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { askServer, COACH_URL } from '../ai';
import { findPhrase, keepPhrase } from './phrases';

// Sarvam's voice when the user agreed to it and it is there in time. Otherwise the device's own voice, so nothing waits.
let owner: { name: string; workout: string | null; language: Language } | null = null; // null: only the device's voice
const kept = new Map<string, string>(); // phrases that are ready to play
// The app's own lines are English. The server puts them into the user's language before they are spoken.
const inLanguage = (text: string) => (owner && owner.language !== 'en-IN' && languageOf(text) === 'en-IN' ? owner.language : undefined);
const keyOf = (text: string) => { const l = inLanguage(text); return l ? `${l}|${text}` : text; };
let turn = 0, player: AudioPlayer | null = null;

export function setVoiceOwner(who: typeof owner): void {
  if (who && !owner) setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', allowsRecording: false }).catch(() => {});
  owner = COACH_URL ? who : null;
}

export function hush(): void {
  turn++;
  try { player?.pause(); player?.remove(); } catch { /* it had already ended */ }
  player = null;
  try { void Speech.stop(); } catch { /* no voice on this device */ }
}
function own(text: string) {
  const language = languageOf(text);
  try { Speech.speak(text, { language: language === 'en-IN' ? 'en-US' : language }); } catch (e) { console.warn('No voice on this device', e); }
}
const START = 3000; // milliseconds a sound may take to start
function play(uri: string, text: string) {
  const mine = turn;
  let started = false;
  const instead = () => { if (mine === turn && !started) { hush(); own(text); } };
  try {
    const p = createAudioPlayer({ uri }, { updateInterval: 100 });
    player = p;
    p.addListener('playbackStatusUpdate', (s) => {
      if (s.currentTime > 0 || s.didJustFinish) started = true;
      if (s.didJustFinish && player === p) { player = null; p.remove(); }
    });
    p.play();
    setTimeout(instead, START);
  } catch (e) { console.warn('The sound could not be played', e); instead(); }
}

// A new line always replaces the one before, so the voice never falls behind.
// wait: for a longer line, a short wait for Sarvam's voice is fine. Counting never waits.
export function say(text: string, { wait = false } = {}): void {
  hush();
  const ready = owner ? kept.get(keyOf(text)) : undefined, mine = turn;
  if (ready) return play(ready, text);
  // A line with the user's name in it is never sent.
  if (!owner || !wait || withoutContacts(text, owner.name) !== text) return own(text);
  askServer<{ id: string }>('/speak', { text, language: inLanguage(text) }, { workout: owner.workout, seconds: 2.5 })
    .then(({ id }) => { if (mine === turn) play(`${COACH_URL}/audio/${id}.mp3`, text); }, () => { if (mine === turn) own(text); });
}

// Gets fixed phrases ready before they are needed. Stops at the first problem, and tries again next time.
export async function prepareVoice(phrases: readonly string[]): Promise<void> {
  const todo = [...new Set(phrases)].filter((p) => !kept.has(keyOf(p))), language = owner?.language;
  let stopped = false;
  const work = async () => {
    for (let text = todo.shift(); text !== undefined && owner && owner.language === language && !stopped; text = todo.shift()) {
      if (withoutContacts(text, owner.name) !== text) continue;
      try {
        const key = keyOf(text), uri = await findPhrase(key) ?? await askServer<{ id: string }>('/speak', { text, language: inLanguage(text) }, { workout: owner.workout, seconds: 8 }).then<string>(({ id }) => keepPhrase(key, `${COACH_URL}/audio/${id}.mp3`));
        kept.set(key, uri);
      } catch { stopped = true; }
    }
  };
  await Promise.all([work(), work(), work()]);
}
