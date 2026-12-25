import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

export async function saveText(name: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  // The share sheet lets the user choose where the file goes. Our copy is then removed.
  try { await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your data' }); } finally { file.delete(); }
}
export function removeTemp(uri: string): void {
  try { const f = new File(uri); if (f.exists) f.delete(); } catch (e) { console.warn('A temporary photo could not be removed', e); }
}
