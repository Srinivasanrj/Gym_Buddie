// The coach's fixed phrases, kept as sound in this browser, so they also work with no internet.
// Change the number after picking another voice on the server.
const KEPT = 'coach-voice-1';
const at = (text: string) => `/coach-voice/${encodeURIComponent(text)}`;
export async function findPhrase(text: string): Promise<string | null> {
  const found = await (await caches.open(KEPT)).match(at(text));
  return found ? URL.createObjectURL(await found.blob()) : null;
}
export async function keepPhrase(text: string, url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The sound was not ready: ${res.status}`);
  const sound = await res.blob();
  await (await caches.open(KEPT)).put(at(text), new Response(sound, { headers: { 'Content-Type': 'audio/mpeg' } }));
  return URL.createObjectURL(sound);
}
