import type { FoundSong } from '@coachmate/rules';
import { z } from 'zod';

// Finds out which song a few seconds of sound belong to, with AudD (docs.audd.io). The key stays on this server.
export type SongFinder = (wav: Uint8Array<ArrayBuffer>) => Promise<FoundSong | null>;
const Answer = z.object({
  status: z.string(), error: z.object({ error_code: z.number() }).nullish(),
  // No match comes as null or as an empty list.
  result: z.union([z.array(z.unknown()), z.object({ title: z.string(), artist: z.string(), album: z.string().nullish(), release_date: z.string().nullish(), apple_music: z.object({ genreNames: z.array(z.string()).nullish() }).nullish() })]).nullish(),
});
// These names are spoken, and shown to the chat AI, so they are kept short and on one line.
const name = (text: string | null | undefined, max = 80) => text?.replace(/[\p{Cc}"<>{}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() || null;
export const songFinder = (token: string, url = 'https://api.audd.io/', fetcher: typeof fetch = fetch): SongFinder => async (wav) => {
  const form = new FormData();
  form.set('api_token', token); form.set('return', 'apple_music'); form.set('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
  const res = await fetcher(url, { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
  const { status, error, result } = Answer.parse(await res.json());
  if (status !== 'success') throw new Error(`The song service answered with error ${error?.error_code ?? res.status}.`);
  if (!result || Array.isArray(result)) return null;
  const title = name(result.title), artist = name(result.artist), year = Number(result.release_date?.slice(0, 4));
  return title && artist ? { title, artist, album: name(result.album), genre: name(result.apple_music?.genreNames?.find((g) => g !== 'Music'), 30), year: year > 1900 ? year : null } : null;
};
