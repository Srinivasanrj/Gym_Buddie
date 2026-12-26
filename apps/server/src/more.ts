// Sarvam's other services, each with one job in the app. The key stays here, and nothing a person sends is kept.
import { EXERCISES } from '@coachmate/exercises';
import { ACTION_MEANINGS, AI_ACTIONS, isAiAction, withoutContacts, type ActionId } from '@coachmate/rules';
import { SARVAM } from './config.ts';
import type { Spend } from './usage.ts';

export type Translate = (text: string, language: string, spend: Spend) => Promise<string>;
export type Decide = (text: string, spend: Spend) => Promise<ActionId | null>;
export type More = {
  translate: Translate; decide: Decide;
  note(sound: Uint8Array, spend: Spend): Promise<string>;
  scan(photo: Uint8Array, spend: Spend): Promise<string[]>;
  dub(sound: Uint8Array, seconds: number, language: string, spend: Spend): Promise<Uint8Array>;
};
type Json = Record<string, any>;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function more(key: string, { fetcher = fetch, every = 2000 }: { fetcher?: typeof fetch; every?: number } = {}): More {
  const call = async (what: string, path: string, timeout: number, body?: object | FormData): Promise<Json> => {
    const form = body instanceof FormData;
    const res = await fetcher(`${SARVAM.api}${path}`, { method: body ? 'POST' : 'GET', headers: { 'api-subscription-key': key, ...(body && !form && { 'Content-Type': 'application/json' }) }, signal: AbortSignal.timeout(timeout), ...(body && { body: form ? body : JSON.stringify(body) }) });
    if (!res.ok) { await res.body?.cancel(); throw new Error(`${what} failed: ${res.status}`); }
    return await res.json() as Json;
  };
  // Asks again until there is an answer or the time is up.
  const until = async <T>(what: string, limit: number, look: () => Promise<T | null>): Promise<T> => {
    for (const end = Date.now() + limit; Date.now() < end; await pause(every)) { const got = await look(); if (got !== null) return got; }
    throw new Error(`${what} took too long`);
  };
  const file = (form: FormData, bytes: Uint8Array, type: string, name: string) => form.set('file', new Blob([new Uint8Array(bytes)], { type }), name);
  // Files are only ever sent to, or read from, the safe addresses Sarvam gives.
  const safe = (url: unknown) => { if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('Not a safe address'); return url; };

  return {
    // Mayura: the app's own lines, in everyday words.
    async translate(text, language, spend) {
      const { translated_text: out } = await call('Translation', '/translate', SARVAM.timeouts.translate, { input: text, source_language_code: 'en-IN', target_language_code: language, model: SARVAM.models.translate, mode: 'modern-colloquial', numerals_format: 'international' });
      spend({ model: SARVAM.models.translate, characters: text.length });
      if (typeof out !== 'string' || !out.trim()) throw new Error('Translation was empty');
      return out.trim();
    },
    // Prism: which button fits. It only answers when it is sure enough. It never decides about safety.
    async decide(text, spend) {
      const { answers, usage } = await call('Decision', '/v2/systemone', SARVAM.timeouts.decide, { model: SARVAM.models.decide, state: withoutContacts(text), questions: { button: { type: 'choice', instructions: 'A user wrote this to the coach in a gym app. Which button helps them most?', criteria: Object.fromEntries(AI_ACTIONS.map((a) => [a, ACTION_MEANINGS[a]])) } } });
      spend({ model: SARVAM.models.decide, input: usage?.input_tokens ?? 0 });
      const { choice, confidence } = answers?.button ?? {};
      return isAiAction(choice) && confidence >= SARVAM.sureEnough ? choice : null;
    },
    // Dictate: a spoken note as clean text, with the app's exercise names spelled right.
    async note(sound, spend) {
      const form = new FormData();
      file(form, sound, 'audio/wav', 'note.wav');
      form.set('language_code', 'auto'); form.set('mode', 'codemix'); form.set('style', JSON.stringify({ preset: 'clean' }));
      form.set('vocabulary', JSON.stringify(EXERCISES.map((e) => ({ word: e.name }))));
      const { text, transcript, usage } = await call('Dictation', '/v2/dictate', SARVAM.timeouts.note, form);
      spend({ model: SARVAM.models.note, audioSeconds: usage?.audio_duration_s ?? 0 });
      return String(text || transcript || '').trim();
    },
    // Document AI: the exercise names on a photo of a plan. Names of people are not asked for.
    async scan(photo, spend) {
      const form = new FormData(), limit = SARVAM.timeouts.scan;
      file(form, photo, 'image/jpeg', 'plan.jpg');
      form.set('schema', JSON.stringify({ type: 'object', properties: { exercises: { type: 'array', description: 'Every gym exercise in the workout plan, in order', items: { type: 'object', properties: { name: { type: 'string', description: 'Name of the exercise in English, for example Goblet squat' } } } } } }));
      form.set('instructions', 'Read only exercise names. Leave out names of people, dates, sets, reps and weights.');
      form.set('auto_orient', 'true');
      const { job_id: id } = await call('Reading the plan', '/doc-ai/v1/job/extract', 30_000, form), at = `/doc-ai/v1/job/${encodeURIComponent(String(id))}`;
      spend({ model: SARVAM.models.scan, pages: 1 });
      await until('Reading the plan', limit, async () => {
        const { status } = await call('Reading the plan', `${at}/status`, 15_000);
        if (status === 'failed' || status === 'rejected') throw new Error(`Reading the plan ended as ${status}`);
        return status === 'completed' || status === 'partially_completed' ? true : null;
      });
      const { result } = await call('Reading the plan', `${at}/results`, 15_000), rows = Array.isArray(result?.exercises) ? result.exercises as Json[] : [];
      return rows.flatMap((r) => (typeof r?.name === 'string' && r.name.trim() ? [r.name.trim().slice(0, 80)] : [])).slice(0, 40);
    },
    // Content Studio: the coach's voice of a reel in another language. Only sound goes there, never the video.
    async dub(sound, seconds, language, spend) {
      const wanted = language === 'od-IN' ? 'or-IN' : language; // dubbing has its own code for Odia
      const { data: job } = await call('Dubbing', '/dubbing/jobs', 30_000, { src_lang: 'en-IN', target_langs: [wanted], export_options: ['audio'], voice_cloning: false, voice_id: SARVAM.dubVoice, num_speakers: 1, register: 'modern-colloquial', job_name: 'gym-buddie-reel' });
      const put = await fetcher(safe(job?.upload_url), { method: 'PUT', headers: { 'Content-Type': 'audio/mpeg', 'x-ms-blob-type': 'BlockBlob' }, body: new Uint8Array(sound), signal: AbortSignal.timeout(30_000) });
      if (!put.ok) throw new Error(`Dubbing upload failed: ${put.status}`);
      const at = `/dubbing/jobs/${encodeURIComponent(String(job.job_id))}`;
      await call('Dubbing', `${at}/start`, 30_000, {});
      spend({ model: SARVAM.models.dub, dubSeconds: Math.ceil(seconds) });
      const url = await until('Dubbing', SARVAM.timeouts.dub, async () => {
        const { data } = await call('Dubbing', `${at}/live-status`, 15_000);
        if (['failed', 'deleted', 'partial_failure'].includes(data?.status)) throw new Error(`Dubbing ended as ${data.status}`);
        if (data?.status !== 'completed') return null;
        const { data: files } = await call('Dubbing', `${at}/export-status?limit=20`, 15_000);
        const ready = (files?.exports as Json[] | undefined)?.find((e) => e.export_type === 'audio' && e.status === 'completed');
        return ready ? safe(ready.download_url) : null;
      });
      const res = await fetcher(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Dubbing download failed: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
