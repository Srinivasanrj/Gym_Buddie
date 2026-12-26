// Turns recorded sound into what the speech service expects: one channel, 16,000 samples a second.
export function toSpeech(sound: Int16Array, rate: number, channels: number): ArrayBuffer {
  const step = (rate / 16000) * channels, from = rate / 16000, length = Math.floor(sound.length / step), out = new Int16Array(length);
  if (step === 1) return sound.slice().buffer;
  for (let i = 0; i < length; i++) {
    // Averages everything that falls into one new sample, which also removes tones that are too high for it.
    const first = Math.floor(i * from), last = Math.max(first + 1, Math.floor((i + 1) * from));
    let sum = 0;
    for (let j = first; j < last; j++) for (let c = 0; c < channels; c++) sum += sound[j * channels + c] ?? 0;
    out[i] = Math.round(sum / ((last - first) * channels));
  }
  return out.buffer;
}

// Puts a WAV header in front of that sound, so it is a normal sound file.
export function toWav(parts: readonly ArrayBuffer[], rate = 16000): ArrayBuffer {
  const size = parts.reduce((n, p) => n + p.byteLength, 0), out = new Uint8Array(44 + size), v = new DataView(out.buffer);
  const word = (at: number, text: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, text.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + size, true); word(8, 'WAVE'); word(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, size, true);
  let at = 44;
  for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; }
  return out.buffer;
}
