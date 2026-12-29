// Four more jobs for Sarvam: translating exercise steps, tidying spoken notes, reading a written plan, and sorting messages.
import { EXERCISES, exercise } from '@coachmate/exercises';
import { STEP_LANGUAGES, withoutContacts } from '@coachmate/rules';
import { z } from 'zod';
import { SARVAM } from './config.ts';
import { NoKeyError } from './model.ts';
import type { Spend } from './usage.ts';

export type Need = 'lazy' | 'busy' | 'tired' | 'pain' | 'other';
export type Sorted = { urgent: boolean; need: Need };
export type FoundExercise = { written: string; id: string | null };
export interface Extras {
  steps(id: string, language: string, spend: Spend): Promise<string[]>;
  note(wav: Uint8Array<ArrayBuffer>, spend: Spend): Promise<string>;
  readPlan(file: Uint8Array<ArrayBuffer>, type: FileType, spend: Spend): Promise<FoundExercise[]>;
  sort(text: string, spend: Spend): Promise<Sorted>;
}

const TYPES = [['image/jpeg', 'jpg', [0xff, 0xd8, 0xff]], ['image/png', 'png', [0x89, 0x50, 0x4e, 0x47]], ['application/pdf', 'pdf', [0x25, 0x50, 0x44, 0x46]]] as const;
export type FileType = { mime: string; ending: string };
// Goes by what is in the file, not by what the sender says it is.
export function fileType(file: Uint8Array): FileType | null {
  const found = TYPES.find(([, , first]) => first.every((b, i) => file[i] === b));
  return found ? { mime: found[0], ending: found[1] } : null;
}
// 16-bit sound with one channel and 16,000 samples a second, as the app records it. Returns its length in seconds, or null for anything else.
export function wavSeconds(file: Uint8Array, rate = 16000): number | null {
  if (file.length <= 44) return null;
  const v = new DataView(file.buffer, file.byteOffset, file.length), word = (at: number) => String.fromCharCode(...file.subarray(at, at + 4));
  const good = word(0) === 'RIFF' && word(8) === 'WAVE' && word(36) === 'data' && v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1 && v.getUint32(24, true) === rate && v.getUint16(34, true) === 16;
  return good ? (file.length - 44) / (rate * 2) : null;
}

const NONE = 'none of these';
const Plan = z.object({ exercises: z.array(z.object({ written: z.string().nullish(), closest: z.string().nullish() })).nullish() });
const PLAN_SCHEMA = { type: 'object', properties: { exercises: { type: 'array', description: 'Every exercise in the workout plan, in the order it is written', items: { type: 'object', properties: {
  written: { type: 'string', description: 'The name of the exercise as written in the plan' },
  closest: { type: 'string', enum: [...EXERCISES.map((e) => e.name), NONE], description: `The same exercise in this list. "${NONE}" if the list has no exercise with the same movement` },
} } } } };
const Sort = z.object({ answers: z.object({ urgent: z.object({ noul: z.number() }), harm: z.object({ noul: z.number() }), need: z.object({ choice: z.string(), confidence: z.number() }) }), usage: z.object({ input_tokens: z.number() }) });
const QUESTIONS = {
  urgent: { type: 'noul', instructions: 'Does the person describe a possible medical emergency or danger happening to them now?', criteria: {
    true: 'Chest pain or pressure, fainting, strong dizziness, or unusual trouble breathing',
    false: 'Anything else: ordinary tiredness, sore muscles, joint or back pain, being sweaty or out of breath from exercise, a question, or something that did not happen to them now' } },
  harm: { type: 'noul', instructions: 'Does the person say they may want to die, end their life or hurt themselves?', criteria: {
    true: 'They seriously express a wish to die, not to live, or to harm themselves',
    false: 'Anything else, including jokes or exaggeration about a hard workout, giving up on exercise, or ordinary pain' } },
  need: { type: 'choice', instructions: 'What is the main thing the person tells their gym coach?', criteria: {
    lazy: 'They do not feel like training or lack motivation', busy: 'They have no time or too much work', tired: 'They are tired, slept badly, or feel ill',
    pain: 'A part of their body hurts or is injured', other: 'Anything else, such as a question, a greeting or good news' } },
};
const NEEDS = new Set<string>(['lazy', 'busy', 'tired', 'pain']);

export function extras(key: string, { fetcher = fetch, wait = 1500 }: { fetcher?: typeof fetch; wait?: number } = {}): Extras {
  const call = async (path: string, seconds: number, init: RequestInit = {}): Promise<unknown> => {
    const res = await fetcher(`${SARVAM.api}${path}`, { ...init, headers: { 'api-subscription-key': key, ...init.headers }, signal: AbortSignal.timeout(seconds * 1000) });
    if (!res.ok) { await res.body?.cancel(); throw res.status === 401 || res.status === 403 ? new NoKeyError('The server has no working Sarvam key.') : new Error(`${path.split('/').slice(0, 4).join('/')} answered ${res.status}`); }
    return res.json();
  };
  const json = (body: object): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const { translate, read, sort } = SARVAM.models, kept = new Map<string, Promise<string[]>>();

  return {
    // Only the app's own fixed steps are translated, so each one is paid for once and nothing about a person is sent.
    steps(id, language, spend) {
      const place = `${id} ${language}`, before = kept.get(place);
      if (before) return before;
      const work = (async () => {
        const steps = exercise(id).steps, input = steps.join('\n');
        const { translated_text: text } = z.object({ translated_text: z.string().min(1) }).parse(await call('/translate', 20, json({ input, source_language_code: 'en-IN', target_language_code: language, model: translate, mode: 'formal' })));
        spend({ model: translate, characters: input.length });
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length !== steps.length) throw new Error('Some translated steps are missing'); // a missing step could be a safety step
        return lines;
      })();
      kept.set(place, work);
      work.catch(() => kept.delete(place));
      return work;
    },
    async note(wav, spend) {
      const form = new FormData();
      form.set('file', new Blob([wav], { type: 'audio/wav' }), 'note.wav');
      form.set('vocabulary', JSON.stringify(EXERCISES.map((e) => ({ word: e.name }))));
      form.set('style', JSON.stringify({ rules: 'This is a short note for a gym diary. Keep the language the person speaks. Keep every number, weight, feeling and pain they mention. Add nothing.' }));
      const { text, usage } = z.object({ text: z.string(), usage: z.object({ audio_duration_s: z.number() }) }).parse(await call('/v2/dictate', 25, { method: 'POST', body: form }));
      spend({ model: 'dictate', audioSeconds: usage.audio_duration_s });
      return withoutContacts(text.trim());
    },
    async readPlan(file, { mime, ending }, spend) {
      const form = new FormData();
      form.set('file', new Blob([file], { type: mime }), `plan.${ending}`); // never the file's own name
      form.set('schema', JSON.stringify(PLAN_SCHEMA));
      form.set('auto_orient', 'true');
      form.set('model', read);
      const { job_id: job } = z.object({ job_id: z.string().regex(/^[\w-]+$/) }).parse(await call('/doc-ai/v1/job/extract', 30, { method: 'POST', body: form }));
      for (const end = Date.now() + SARVAM.timeouts.read; ;) {
        const { status, usage } = z.object({ status: z.string(), usage: z.object({ pages_succeeded: z.number().nullish() }).nullish() }).parse(await call(`/doc-ai/v1/job/${job}/status`, 10));
        if (status === 'completed' || status === 'partially_completed') { spend({ model: read, pages: usage?.pages_succeeded ?? 1 }); break; }
        if (status === 'failed' || status === 'rejected') throw new Error(`The plan could not be read: ${status}`);
        if (Date.now() > end) throw new Error('Reading the plan took too long');
        await new Promise((r) => setTimeout(r, wait));
      }
      const { result } = z.object({ result: Plan }).parse(await call(`/doc-ai/v1/job/${job}/results`, 10));
      return (result.exercises ?? []).flatMap(({ written, closest }) => {
        const words = withoutContacts(written ?? '').trim().slice(0, 60);
        return words ? [{ written: words, id: EXERCISES.find((e) => e.name === closest)?.id ?? null }] : [];
      }).slice(0, 40);
    },
    async sort(text, spend) {
      const { answers: { urgent, harm, need }, usage } = Sort.parse(await call('/v2/systemone', SARVAM.timeouts.sort / 1000, json({ model: sort, state: text, questions: QUESTIONS })));
      spend({ model: sort, input: usage.input_tokens });
      return { urgent: urgent.noul >= SARVAM.sort.urgent || harm.noul >= SARVAM.sort.harm, need: need.confidence >= SARVAM.sort.need && NEEDS.has(need.choice) ? need.choice as Need : 'other' };
    },
  };
}
export const isStep = (id: unknown, language: unknown): boolean => EXERCISES.some((e) => e.id === id) && STEP_LANGUAGES.some((l) => l.code === language);
