// Fixed helpers for speech and privacy. No AI here.
import type { CoachStyle } from './lines.ts';

const SCRIPTS: [string, RegExp][] = [
  ['hi-IN', /[\u0900-\u097F]/], ['ta-IN', /[\u0B80-\u0BFF]/], ['te-IN', /[\u0C00-\u0C7F]/], ['kn-IN', /[\u0C80-\u0CFF]/], ['ml-IN', /[\u0D00-\u0D7F]/],
  ['bn-IN', /[\u0980-\u09FF]/], ['gu-IN', /[\u0A80-\u0AFF]/], ['pa-IN', /[\u0A00-\u0A7F]/], ['od-IN', /[\u0B00-\u0B7F]/],
];
// The voice to use. Mixed speech counts as the Indian language in it, because those voices also know English words.
export const languageOf = (text: string) => SCRIPTS.find(([, script]) => script.test(text))?.[0] ?? 'en-IN';

// The languages exercise steps can be read in, besides English.
export const STEP_LANGUAGES = [
  { code: 'hi-IN', name: 'हिन्दी', english: 'Hindi' }, { code: 'ta-IN', name: 'தமிழ்', english: 'Tamil' }, { code: 'te-IN', name: 'తెలుగు', english: 'Telugu' }, { code: 'kn-IN', name: 'ಕನ್ನಡ', english: 'Kannada' },
  { code: 'ml-IN', name: 'മലയാളം', english: 'Malayalam' }, { code: 'mr-IN', name: 'मराठी', english: 'Marathi' }, { code: 'bn-IN', name: 'বাংলা', english: 'Bengali' }, { code: 'gu-IN', name: 'ગુજરાતી', english: 'Gujarati' },
  { code: 'pa-IN', name: 'ਪੰਜਾਬੀ', english: 'Punjabi' }, { code: 'od-IN', name: 'ଓଡ଼ିଆ', english: 'Odia' },
] as const;
// The languages the coach can speak during a workout.
export const LANGUAGES = [['en-IN', 'English'], ...STEP_LANGUAGES.map((l) => [l.code, l.name] as const)] as const;
export type Language = 'en-IN' | (typeof STEP_LANGUAGES)[number]['code'];
export const isLanguage = (x: unknown): x is Language => LANGUAGES.some(([id]) => id === x);

// Takes out what could identify someone before anything is sent to the AI service.
export function withoutContacts(text: string, name = ''): string {
  let out = text.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]').replace(/(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/\+?\d(?:[\s().-]*\d){7,}/g, '[number]');
  const plain = name.trim();
  if (plain.length > 1) out = out.replace(new RegExp(`(?<![\\p{L}\\p{M}])${plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'giu'), '[name]');
  return out;
}

// Said when the AI is slow or cannot be reached. Written by hand.
const SAVED: Record<CoachStyle, string[]> = {
  friendly: ['One easy set is a good start. The rest can follow.', 'Slow and steady reps count more than heavy ones.', 'A short workout still counts. Do what you can today.'],
  strict: ['Start with the first set. Then do the next one.', 'Control every rep. Do not rush.', 'Keep to the plan. One set at a time.'],
  funny: ['One set now. The emails will still be there.', 'Start small. Even the coffee machine needs a warm-up.', 'One rep at a time. That is the whole secret.'],
};
export const savedLine = (style: CoachStyle, turn: number) => SAVED[style][Math.abs(Math.trunc(turn)) % SAVED[style].length];
