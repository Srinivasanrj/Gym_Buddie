import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

// The coach's fixed phrases, kept as sound on this device, so they also work with no internet.
// Change the number after picking another voice on the server.
const KEPT = 'coach-voice-1';
const place = async (text: string) => new File(Paths.cache, KEPT, `${await digestStringAsync(CryptoDigestAlgorithm.SHA256, text)}.mp3`);
export async function findPhrase(text: string): Promise<string | null> { const f = await place(text); return f.exists && f.size > 0 ? f.uri : null; }
export async function keepPhrase(text: string, url: string): Promise<string> {
  const f = await place(text);
  new Directory(Paths.cache, KEPT).create({ intermediates: true, idempotent: true });
  return (await File.downloadFileAsync(url, f, { idempotent: true })).uri;
}
