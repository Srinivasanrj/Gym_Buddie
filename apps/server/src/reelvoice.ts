// The coach's own lines in another language, and the dubbed voice of a reel. The key stays here, and nothing is kept.
import { SARVAM } from './config.ts';
import type { Spend } from './usage.ts';

export type Translate = (text: string, language: string, spend: Spend) => Promise<string>;
export type ReelVoice = { translate: Translate; dub(sound: Uint8Array, seconds: number, language: string, spend: Spend): Promise<Uint8Array> };
type Json = Record<string, any>;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function reelVoice(key: string, { fetcher = fetch, every = 2000 }: { fetcher?: typeof fetch; every?: number } = {}): ReelVoice {
  const call = async (what: string, path: string, timeout: number, body?: object): Promise<Json> => {
    const res = await fetcher(`${SARVAM.api}${path}`, { method: body ? 'POST' : 'GET', headers: { 'api-subscription-key': key, ...(body && { 'Content-Type': 'application/json' }) }, signal: AbortSignal.timeout(timeout), ...(body && { body: JSON.stringify(body) }) });
    if (!res.ok) { await res.body?.cancel(); throw new Error(`${what} failed: ${res.status}`); }
    return await res.json() as Json;
  };
  // Asks again until there is an answer or the time is up.
  const until = async <T>(what: string, limit: number, look: () => Promise<T | null>): Promise<T> => {
    for (const end = Date.now() + limit; Date.now() < end; await pause(every)) { const got = await look(); if (got !== null) return got; }
    throw new Error(`${what} took too long`);
  };
  // Files are only ever sent to, or read from, the safe addresses Sarvam gives.
  const safe = (url: unknown) => { if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('Not a safe address'); return url; };

  return {
    async translate(text, language, spend) {
      const { translated_text: out } = await call('Translation', '/translate', SARVAM.timeouts.translate, { input: text, source_language_code: 'en-IN', target_language_code: language, model: SARVAM.models.translate, mode: 'formal' });
      spend({ model: SARVAM.models.translate, characters: text.length });
      if (typeof out !== 'string' || !out.trim()) throw new Error('Translation was empty');
      return out.trim();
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
