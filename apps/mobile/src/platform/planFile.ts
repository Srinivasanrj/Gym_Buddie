import { getPhoto } from './photo';

// A photo of a written workout plan, made smaller. null means nothing was picked.
export async function pickPlan(): Promise<Uint8Array<ArrayBuffer> | null> {
  const photo = await getPhoto('library');
  if (!photo) return null;
  const text = atob(photo.slice(photo.indexOf(',') + 1)), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
