// Puts recorded pieces of 16-bit sound, one channel, normally 16,000 samples a second, into one WAV file.
export function toWav(parts: readonly ArrayBuffer[], rate = 16000): Uint8Array<ArrayBuffer> {
  const size = parts.reduce((n, p) => n + p.byteLength, 0), out = new Uint8Array(44 + size), v = new DataView(out.buffer);
  const word = (at: number, text: string) => { for (let i = 0; i < text.length; i++) out[at + i] = text.charCodeAt(i); };
  word(0, 'RIFF'); v.setUint32(4, 36 + size, true); word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, size, true);
  let at = 44;
  for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; }
  return out;
}
