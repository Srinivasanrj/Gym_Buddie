import { languageOf, sentences, softVoice, type Language, type Persona } from '@coachmate/rules';
import { createAudioPlayer, preload, setAudioModeAsync, type AudioPlayer, type AudioSource } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { askServer, COACH_URL } from '../ai';
import { findPhrase, keepPhrase } from './phrases';
import { elsewhere, lower, restore, silence, speakElsewhere } from './quieter';
import { PACK } from './voicePack';
import { PACK as BESTIE } from './voicePackBestie';

// One person talks, never a mix. With the AI allowed, that is Sarvam's voice for every line, from the chat to the count.
// Without it, or once Sarvam cannot be reached, it is the recorded voice that comes with the app, and it stays that until the next page.
// In the chat, a line that this voice cannot say is only shown. The device's own voice is the last resort in a workout, where nobody reads.
let owner: { workout: string | null; language: Language } | null = null; // null: Sarvam may not be used
let lost = false; // Sarvam could not be reached on this page
const kept = new Map<string, string>(); // phrases that are ready to play
// The app's own lines are English. The server puts them into the user's language before they are spoken.
const inLanguage = (text: string) => (owner && owner.language !== 'en-IN' && languageOf(text) === 'en-IN' ? owner.language : undefined);
const keyOf = (text: string) => { const l = inLanguage(text), key = l ? `${l}|${text}` : text; return persona === 'bestie' ? `bestie|${key}` : key; };
let persona: Persona | null = null; // whose voice it is
export function setVoicePersona(who: Persona | null): void { if (who === persona) return; hush(); persona = who; findSoftVoice(); }
// The recorded sentences that make up this line, or null if one of them is missing.
export function recorded(text: string): number[] | null {
  const pack = persona === 'bestie' ? BESTIE : PACK;
  if (text in pack) return [pack[text]];
  const parts = sentences(text);
  return parts.length && parts.every((p) => p in pack) ? parts.map((p) => pack[p]) : null;
}
let turn = 0, player: AudioPlayer | null = null;
// The user's music goes down while the buddy talks. It waits a moment before it comes back, so it does not jump between two lines.
let later: ReturnType<typeof setTimeout> | undefined;
const watching = new Set<(talks: boolean) => void>();
// For music that plays inside the app. Gives back how to stop watching.
export const onBuddyTalks = (tell: (talks: boolean) => void) => { watching.add(tell); return () => { watching.delete(tell); }; };
const musicDown = (deviceVoice: boolean) => { clearTimeout(later); later = undefined; lower(deviceVoice); watching.forEach((tell) => tell(true)); };
const musicUp = () => { clearTimeout(later); later = setTimeout(() => { restore(); watching.forEach((tell) => tell(false)); }, 700); };

// The user's music gets quieter while the buddy talks, whichever voice it is.
export const overMusic = () => { setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', allowsRecording: false }).catch(() => {}); };
export function setVoiceOwner(who: typeof owner): void {
  if (who && !owner) overMusic();
  owner = COACH_URL ? who : null; lost = false;
}

export function hush(): void {
  turn++; musicUp(); silence();
  try { player?.pause(); player?.remove(); } catch { /* it had already ended */ }
  player = null;
  try { if (Platform.OS !== 'web' || window.speechSynthesis.speaking || window.speechSynthesis.pending) void Speech.stop(); } catch { /* no voice on this device */ }
}
// A browser stays silent until the page has been touched once.
export const mayTalk = () => Platform.OS !== 'web' || navigator.userActivation?.hasBeenActive !== false;
let soft: string | undefined;
// A count must come at once, so those sounds are loaded before the first rep.
export const findSoftVoice = () => {
  for (let n = 1; n <= 12; n++) { const sound = recorded(String(n)); if (sound) Promise.resolve(preload(sound[0])).catch(() => {}); } // in browsers it gives nothing back
  Speech.getAvailableVoicesAsync().then((all) => { soft = softVoice(all, persona); }, () => {}); };
function own(text: string, onEnd?: () => void) {
  const language = languageOf(text), english = language === 'en-IN', mine = turn;
  let over = false;
  const end = () => { if (over || mine !== turn) return; over = true; clearTimeout(late); musicUp(); onEnd?.(); };
  const late = setTimeout(end, 4000 + text.length * 120); // some devices never say that they have finished
  // Slower and a little higher sounds friendlier.
  // On an iPhone, a voice with a sound session of its own makes the music quieter, and gives it back afterwards.
  musicDown(true);
  try { Speech.speak(text, { useApplicationAudioSession: false, language: english ? 'en-US' : language, voice: english ? soft : undefined, rate: 0.95, pitch: persona === 'bro' ? 0.95 : 1.08, onDone: end, onError: end }); } catch (e) { console.warn('No voice on this device', e); end(); }
}
const START = 5000; // milliseconds a sound may take to start
// Plays the sounds one after the other.
function play(sounds: AudioSource[], instead: () => void, onEnd?: () => void) {
  musicDown(false);
  const mine = turn, far = elsewhere();
  if (!far) return playHere(sounds, instead, onEnd);
  far.then((yes) => {
    if (mine !== turn) return;
    if (!yes) return playHere(sounds, instead, onEnd);
    return speakElsewhere(sounds, () => mine === turn, () => { musicUp(); onEnd?.(); });
  }).catch((e) => { console.warn('The sound could not be played', e); if (mine === turn) { hush(); instead(); } });
}
function playHere([source, ...rest]: AudioSource[], instead: () => void, onEnd?: () => void) {
  const mine = turn;
  let started = false;
  const failed = () => { if (mine !== turn || started) return; hush(); instead(); };
  try {
    const p = createAudioPlayer(source, { updateInterval: 50 });
    player = p;
    p.addListener('playbackStatusUpdate', (s) => {
      if (s.currentTime > 0 || s.didJustFinish) started = true;
      if (s.didJustFinish && player === p) { player = null; p.remove(); if (rest.length) playHere(rest, () => { musicUp(); onEnd?.(); }, onEnd); else { musicUp(); onEnd?.(); } }
    });
    p.play();
    setTimeout(failed, START);
  } catch (e) { console.warn('The sound could not be played', e); failed(); }
}

// onEnd: once the line has been said, unless another one took its place.
// A new line always replaces the one before, so the voice never falls behind.
// chat: the words are on the screen as well, so it may take longer, and silence is better than another voice.
export function say(text: string, { chat = false, onEnd }: { chat?: boolean; onEnd?: () => void } = {}): void {
  hush();
  const mine = turn, last = () => { if (chat) onEnd?.(); else own(text, onEnd); };
  const house = () => { const pack = inLanguage(text) ? null : recorded(text); if (pack) play(pack, last, onEnd); else last(); };
  if (!owner || lost) return house();
  const ready = kept.get(keyOf(text)), failed = () => { if (mine !== turn) return; if (chat) return onEnd?.(); lost = true; house(); };
  if (ready) return play([{ uri: ready }], failed, onEnd);
  askServer<{ id: string }>('/speak', { text, language: inLanguage(text), persona: persona ?? undefined }, { workout: owner.workout, seconds: chat ? 8 : 4 })
    .then(({ id }) => { if (mine === turn) play([{ uri: `${COACH_URL}/audio/${id}.mp3` }], failed, onEnd); }, failed);
}

// Gets fixed phrases ready before they are needed. Stops at the first problem, and tries again next time.
export async function prepareVoice(phrases: readonly string[]): Promise<void> {
  const todo = [...new Set(phrases)].filter((p) => !kept.has(keyOf(p))), language = owner?.language;
  let stopped = false;
  const work = async () => {
    for (let text = todo.shift(); text !== undefined && owner && owner.language === language && !stopped; text = todo.shift()) {
      try {
        const key = keyOf(text), uri = await findPhrase(key) ?? await askServer<{ id: string }>('/speak', { text, language: inLanguage(text), persona: persona ?? undefined }, { workout: owner.workout, seconds: 8 }).then<string>(({ id }) => keepPhrase(key, `${COACH_URL}/audio/${id}.mp3`));
        kept.set(key, uri);
      } catch { stopped = true; }
    }
  };
  await Promise.all([work(), work(), work()]);
}
