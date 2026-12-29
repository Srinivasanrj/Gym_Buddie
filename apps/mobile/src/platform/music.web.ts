import { isMusic, lookAtSound } from '@coachmate/rules';
import type { Heard } from './music';

// A browser does not say what else is playing, so the microphone listens for a few seconds. The sound is judged right here, and never kept.
export const needsMicrophone = true;
export async function hearMusic(seconds: number): Promise<Heard> {
  // The browser's own clean-up would take the music out.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const context = new AudioContext({ sampleRate: 16_000 });
  try {
    await context.resume();
    const parts: Float32Array[] = [], tap = `registerProcessor('music-ear', class extends AudioWorkletProcessor { process([[mono]]) { if (mono) this.port.postMessage(mono.slice()); return true; } });`;
    const url = URL.createObjectURL(new Blob([tap], { type: 'text/javascript' }));
    try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const ear = new AudioWorkletNode(context, 'music-ear', { numberOfOutputs: 0 });
    ear.port.onmessage = ({ data }: MessageEvent<Float32Array>) => { parts.push(data); };
    context.createMediaStreamSource(stream).connect(ear);
    await new Promise((done) => setTimeout(done, seconds * 1000));
    const sound = new Int16Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
    for (const p of parts) for (const v of p) sound[at++] = Math.max(-1, Math.min(1, v)) * 32767;
    return sound.length < 16_000 ? { playing: null, sound: null } : { playing: isMusic(lookAtSound(sound)), sound };
  } finally { stream.getTracks().forEach((t) => t.stop()); void context.close(); }
}
