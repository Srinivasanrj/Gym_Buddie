import { useCallback, useRef } from 'react';
import type { Pcm } from './pcm';
import { toSpeech } from './toSpeech';

// Expo's sound stream does not work in browsers, so this one records with the browser's own tools. Nothing is saved.
const WORKLET = `registerProcessor('coach-ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.parts = new Int16Array(4096); this.n = 0; }
  process([[mono]]) {
    if (mono) for (const v of mono) { this.parts[this.n++] = Math.max(-1, Math.min(1, v)) * 32767; if (this.n === 4096) { this.port.postMessage(this.parts.slice()); this.n = 0; } }
    return true;
  }
});`;
export function usePcm(onSound: (sound: ArrayBuffer) => void): Pcm {
  const off = useRef<(() => void) | null>(null), latest = useRef(onSound);
  const stop = useCallback(() => { off.current?.(); off.current = null; }, []);
  const start = useCallback(async () => {
    stop();
    latest.current = onSound;
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) {
      if (e instanceof Error && e.name === 'NotAllowedError') return false;
      throw e;
    }
    const context = new AudioContext(), url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    off.current = () => { stream.getTracks().forEach((t) => t.stop()); void context.close(); };
    try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const ear = new AudioWorkletNode(context, 'coach-ear', { numberOfOutputs: 0 });
    ear.port.onmessage = ({ data }: MessageEvent<Int16Array>) => { if (off.current) latest.current(toSpeech(data, context.sampleRate, 1)); };
    context.createMediaStreamSource(stream).connect(ear);
    return true;
  }, [onSound, stop]);
  return { start, stop };
}
