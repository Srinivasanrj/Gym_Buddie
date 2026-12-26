const LONGEST = 2000, MAX_PDF = 6_000_000;

// A photo or PDF of a written workout plan. Photos are drawn again, smaller, which also removes the place and time saved inside them.
export async function pickPlan(): Promise<Uint8Array<ArrayBuffer> | null> {
  const file = await new Promise<File | null>((done) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*,application/pdf'; input.onchange = () => done(input.files?.[0] ?? null); input.oncancel = () => done(null); input.click();
  });
  if (!file) return null;
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF) throw new Error('That PDF is too big. Try a photo of the page instead.');
    return new Uint8Array(await file.arrayBuffer());
  }
  let picture: ImageBitmap;
  try { picture = await createImageBitmap(file); } catch { throw new Error('That photo could not be read. Try a JPG or PNG.'); }
  const small = Math.min(1, LONGEST / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * small); canvas.height = Math.round(picture.height * small);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
  if (!blob) throw new Error('That photo could not be read. Try a JPG or PNG.');
  return new Uint8Array(await blob.arrayBuffer());
}
