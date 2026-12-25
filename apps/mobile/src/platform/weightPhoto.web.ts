import type { Text } from '@coachmate/pose';
import { readTexts } from './ocr.web';

// Reads the text in a photo from this computer. The photo stays in the page and is never uploaded.
export async function readPhoto(): Promise<Text[] | null> {
  const file = await new Promise<File | null>((done) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.onchange = () => done(input.files?.[0] ?? null); input.oncancel = () => done(null); input.click();
  });
  if (!file) return null;
  const picture = await createImageBitmap(file), small = Math.min(1, 1600 / Math.max(picture.width, picture.height)), c = document.createElement('canvas');
  c.width = Math.round(picture.width * small); c.height = Math.round(picture.height * small);
  const pen = c.getContext('2d')!;
  pen.drawImage(picture, 0, 0, c.width, c.height); picture.close();
  return readTexts(pen.getImageData(0, 0, c.width, c.height));
}
