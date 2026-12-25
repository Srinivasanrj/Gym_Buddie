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
