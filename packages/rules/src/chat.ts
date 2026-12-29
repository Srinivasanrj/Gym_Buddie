// Fixed rules around the AI coach. They run before the language model, and again on what it writes.
import type { Done } from './agent.ts';
import { LIMITS } from '@coachmate/config';
import type { CoachStyle } from './lines.ts';
import type { DayMode } from './modes.ts';
import { onStop, type SymptomId } from './safety.ts';

// Errs on the side of caution: a false alarm costs one tap, a miss could cost far more.
const URGENT: [SymptomId, RegExp][] = [
  ['chest_pain', /\bchest\b(?:\s+(?:is|feels?|has|have|really|very|so|a|bit|area|muscles?|been|got|gets|getting|in))*\s+(?:pains?|painful|hurts?|hurting|tight\w*|pressure|ach\w+|sore|burn\w*|crush\w*|heavy|squeez\w*)|(?:pain\w*|pressure|tight\w*|squeez\w*|ache|aching|heaviness|burning)\s+(?:(?:in|on|across|around|of|feeling|my|the|a)\s+)*chest\b|heart attack/],
  ['fainting', /\bfaint(?:ed|ing|s)?\b|\bpass(?:ed|ing)?[\s-]out\b|\bblack(?:ed|ing)?[\s-]?out\b|lost consciousness|\bcollaps(?:ed|ing)\b/],
  ['dizziness', /\bdizz\w*|\bdizy\b|\blight[\s-]?head\w*|\bvertigo\b|room (?:is )?spinning|head (?:is )?spinning/],
  ['breathless', /(?:can'?t|cannot|can not|hard to|harder to|trouble|struggl\w+(?: to)?|difficult\w*(?: to)?|unable to|problems?)\s+(?:breath\w*|catch(?:ing)? my breath|get(?:ting)? (?:enough )?air)|short(?:ness)? of breath|\bbreathless\w*|gasping/],
];
// The same dangers in Hindi and Tamil, in their own script and as people type them in English letters.
const URGENT_INDIAN: [SymptomId, RegExp][] = [
  ['chest_pain', /(?:सीने|छाती|सीना)\s*(?:में|मे|पर)?\s*(?:\S+\s+){0,3}(?:दर्द|जकड़|जकड़|भारी|दबाव|जलन)|दिल का दौरा|हार्ट अटैक|(?:நெஞ்ச|நெஞ்சு|மார்ப)\S*\s*(?:\S+\s+){0,3}(?:வலி|அழுத்த|இறுக்க|பாரம்|எரிச்சல்)|நெஞ்சுவலி|மாரடைப்பு|ஹார்ட் அட்டாக்|\b(?:see?ne|sine|cha+ti|chh?a+ti|nenj\w*|nenchu\w*|ma+r[bp]u\w*|chest)\b(?:\s+\S+){0,4}?\s+(?:dard|jakdan|bhari|dabav|vali\w*|valik\w*|azhutham)\b|\bnenjuvali\w*|(?:सीने|छाती|chest|நெஞ்சு)\s*(?:\S+\s+){0,3}(?:pain|दर्द|வலி)|चेस्ट\s*(?:\S+\s+){0,2}(?:पेन|दर्द)|செஸ்ட்\s*(?:\S+\s+){0,2}(?:பெயின்|வலி)/],
  ['fainting', /बेहोश|மயங்கி|\bbehosh\w*|\bmayangi\w*/],
  ['dizziness', /चक्कर|மயக்க|தலை\s*சு(?:ற்று|த்து|த்தி|ற்றி)\S*|தலைச்?\s*சுற்ற|\bchakkar\b|\bmayakka?m\w*|\bthala(?:i)?\s*su(?:t|th|tr)\w*/],
  ['breathless', /(?:सांस|साँस|साांस)\s*(?:\S+\s+){0,2}(?:नहीं|नही|फूल|तकलीफ|दिक्कत|मुश्किल|घुट|रुक)|दम घुट|மூச்சு?\S*\s*(?:\S+\s+){0,2}(?:திணற|வாங்க|வரல|வரவில்லை|முட்ட|முடிய|கஷ்ட|சிரம)|மூச்சுத்?திணற|\bsa+n?s\b(?:\s+\S+){0,3}?\s+(?:nahi\w*|nahin|phool\w*|ful\w*|taklee?f|dikkat|mushkil)|\bmoo?ch+u\b(?:\s+\S+){0,3}?\s+(?:thinar\w*|vaang\w*|varal\w*|mutt\w*|mudiy\w*|kashta\w*)/],
];
export function urgentInText(text: string): SymptomId | null {
  const t = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
  return [...URGENT, ...URGENT_INDIAN].find(([, pattern]) => pattern.test(t))?.[0] ?? null;
}
export const urgentReply = (symptom: SymptomId) => { const a = onStop(symptom); return `${a.title}. ${a.message}`; };

// What a button under a message does. Only the app carries these out, and only after a tap.
export type Step = 'start_today' | 'snooze' | 'start_lazy' | 'start_busy' | 'start_tired' | 'rest' | 'undo_rest' | 'home' | 'plan' | 'progress' | 'camera' | 'health';
export type ActionId = 'none' | 'camera' | 'health' | 'gym_time' | 'today' | 'lazy' | 'busy' | 'tired' | 'rested' | 'plan' | 'progress';
export const ACTIONS: Record<ActionId, readonly { step: Step; label: string }[]> = {
  none: [],
  camera: [{ step: 'camera', label: 'Open the camera' }],
  health: [{ step: 'health', label: 'Answer the health question' }],
  gym_time: [{ step: 'start_today', label: 'Yes, start now' }, { step: 'snooze', label: `Remind me in ${LIMITS.reminders.snoozeMinutes} minutes` }],
  today: [{ step: 'home', label: 'Go to today’s workout' }],
  lazy: [{ step: 'start_lazy', label: 'Start 10 minutes at home' }],
  busy: [{ step: 'start_busy', label: 'Start 3 quick minutes' }],
  tired: [{ step: 'start_tired', label: 'Start a light stretch' }, { step: 'rest', label: 'Rest today' }],
  rested: [{ step: 'undo_rest', label: 'Undo' }],
  plan: [{ step: 'plan', label: 'See my calendar' }],
  progress: [{ step: 'progress', label: 'See my progress' }],
};
// The only ones the language model may choose from.
export const AI_ACTIONS = ['none', 'today', 'lazy', 'busy', 'tired', 'plan', 'progress', 'camera', 'health'] as const satisfies readonly ActionId[];
export type CoachReply = Done & { reply: string; action: ActionId; urgent: boolean };
export const isAiAction = (x: unknown): x is (typeof AI_ACTIONS)[number] => (AI_ACTIONS as readonly unknown[]).includes(x);

export const MOODS: { mode: DayMode; text: string }[] = [{ mode: 'lazy', text: 'I’m lazy' }, { mode: 'busy', text: 'I’m busy' }, { mode: 'tired', text: 'I’m tired' }];
// Only short messages that say nothing else, so these work with no AI and no internet. Anything longer goes to the AI.
export function moodInText(text: string): DayMode | null {
  const t = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[.!,]/g, ' ').replace(/\s+/g, ' ').trim();
  const [, word] = /^(?:(?:i'?m|i am|im|i feel|feeling|just|so|too|very|really|a bit|a little|today|sorry) )*(lazy|busy|tired|exhausted)(?: (?:today|now|right now|tonight))?$/.exec(t) ?? [];
  return word === 'exhausted' ? 'tired' : (word as DayMode | undefined) ?? null;
}

// Hindi, Tamil and other Indian digits, read as ordinary ones.
const plainDigits = (text: string) => text.replace(/[\u0966-\u096F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F\u09E6-\u09EF\u0AE6-\u0AEF\u0A66-\u0A6F\u0B66-\u0B6F]/g, (d) => String((d.charCodeAt(0) - 0x66) % 0x80 % 10));
// Weights with their unit, so "7.5kg", "7,5 kg", "7.5 kilos" and "7.5 किलो" are the same thing.
const weightsIn = (text: string) => [...plainDigits(text).toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)\s*-?\s*((?:kgs?|kilos?|kilograms?|lbs?|pounds?)\b|किलो|किग्रा|केजी|கிலோ|கேஜி|पाउंड|பவுண்ட)/g)]
  .map(([, n, unit]) => `${Number(n.replace(',', '.'))}${/^(?:k|कि|के|கி|கே)/.test(unit) ? 'kg' : 'lb'}`);
// null when the reply may be shown, otherwise the rule it broke.
export function replyProblem(text: string, facts: readonly string[]): string | null {
  const reply = plainDigits(text);
  if (!reply.trim()) return 'empty';
  if (reply.trim().split(/\s+/).length > LIMITS.chat.replyMaxWords) return 'too long';
  const known = new Set(facts.flatMap(weightsIn));
  if (weightsIn(reply).some((w) => !known.has(w))) return 'a weight the rules did not give';
  if (/\d\s*(?:mg|mcg|µg|g|grams?|iu|scoops?)\b|\d\s*(?:मिलीग्राम|ग्राम|மில்லிகிராம்|கிராம்)/i.test(reply)) return 'an amount to take';
  if (/\d\s*(?:k?cals?|calories)\b|\d\s*(?:कैलोरी|கலோரி)/i.test(reply)) return 'a calorie target';
  return null;
}

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
const alike = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length / Math.max(a.size, b.size);
// Leaves out whole sentences the coach has already said, in the same or nearly the same words. Safety advice always stays, and there is always something left to say.
const KEEP = /doctor|physio|emergency|stop|pain|डॉक्टर|दर्द|மருத்துவ|வலி/i;
export function freshWords(reply: string, before: readonly string[]): string {
  const parts = (text: string) => text.trim().split(/(?<=[.!?।])\s+/), old = before.flatMap(parts).map(wordsOf).filter((w) => w.size > 2);
  const kept = parts(reply).filter((s) => { const w = wordsOf(s); return w.size < 3 || KEEP.test(s) || !old.some((o) => alike(w, o) >= 0.7); });
  return kept.some((s) => wordsOf(s).size > 1) ? kept.join(' ') : reply.trim();
}

export type FactInput = {
  purpose?: string | null; // why the user trains, in their own words
  goal: string; experience: string; units: string; injuries: string[]; equipment: string[]; gentle: boolean; unasked?: boolean; free?: boolean; // unasked: no health answer yet. free: no training days are known
 
  weekday: string; today: string; week: { done: number; planned: number }; next: string | null; recent: string[]; weights: string[]; causes: string[]; notes?: string[];
};
// Everything the AI service is told about the user. The user can read this exact list first.
// Left out on purpose: name, age, height, body weight, measurements, photos and health answers.
export function coachFacts(f: FactInput): string[] {
  return [
    `Goal: ${f.goal}. Experience: ${f.experience}. Units: ${f.units}.`,
    f.purpose ? `Why they train, in their own words: ${f.purpose}` : null,
    `Equipment at home: ${f.equipment.join(', ') || 'none'}.`,
    f.injuries.length ? `Areas to protect: ${f.injuries.join(', ')}.` : null,
    f.gentle ? (f.unasked ? 'Only easy mobility for now, until the user has answered the health question in the app.' : 'Only easy mobility for now, until a doctor approves strength training.') : null,
    `Today is ${f.weekday}. ${f.today}`,
    `This week: ${f.week.done} of ${f.week.planned} workouts done.`,
    f.next ? `Next workout: ${f.next}.` : null,
    ...f.recent.map((r) => `Recent workout: ${r}`),
    ...f.weights.map((w) => `Weight rule: ${w}`),
    ...f.causes.map((c) => `Reason the user gave for a hard day: ${c}`),
    ...(f.notes ?? []).map((n) => `The user's own note after a workout, not a weight rule. ${n}`),
  ].filter((x) => x !== null);
}

export type QuickQuestion = 'today' | 'week' | 'weight';
export const QUESTIONS: { id: QuickQuestion; text: string }[] = [
  { id: 'today', text: 'What should I do today?' }, { id: 'week', text: 'How is my week going?' }, { id: 'weight', text: 'Why this weight?' },
];
// Answered on the phone from saved data, with no AI and no internet.
export function quickAnswer(id: QuickQuestion, f: Pick<FactInput, 'today' | 'week' | 'weights' | 'next' | 'free'>, style: CoachStyle): { reply: string; action: ActionId } {
  if (id === 'today') return { reply: f.today, action: f.free ? 'camera' : 'today' };
  if (id === 'weight') return f.weights.length ? { reply: f.weights[0], action: 'none' } : { reply: 'Log a workout with weights first. After that I can explain each weight I suggest.', action: 'plan' };
  const { done, planned } = f.week, next = f.next ? ` Next: ${f.next}.` : '';
  if (!done) return { reply: `No workouts yet this week, and that is okay. There is no catching up to do.${next}`, action: 'plan' };
  const praise = { friendly: 'Love to see it.', strict: 'Keep it steady.', funny: 'Your bed is getting jealous.' }[style];
  return { reply: `${done} of ${planned} ${planned === 1 ? 'workout' : 'workouts'} done this week. ${praise}${next}`, action: 'progress' };
}
// When the AI, not a fixed word list, noticed that the user may be in danger.
export const URGENT_UNSURE = 'This may need help right now. Call your local emergency number, or ask someone near you to stay with you. Do not train today.';
