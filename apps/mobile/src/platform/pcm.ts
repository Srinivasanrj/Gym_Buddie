import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { useCallback, useRef } from 'react';
import { toSpeech } from './toSpeech';

// The microphone as plain sound: 16-bit, one channel, 16,000 samples a second. Nothing is saved.
export type Pcm = { start: () => Promise<boolean>; stop: () => void }; // start: false when the microphone is not allowed
export function usePcm(onSound: (sound: ArrayBuffer) => void): Pcm {
  const on = useRef(false);
  const { stream } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'int16', onBuffer: (b) => { if (on.current) onSound(toSpeech(new Int16Array(b.data), b.sampleRate, b.channels)); } });
  const start = useCallback(async () => {
    if (!(await requestRecordingPermissionsAsync()).granted) return false;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'duckOthers' });
    on.current = true;
    await stream.start();
    return true;
  }, [stream]);
  const stop = useCallback(() => {
    if (!on.current) return;
    on.current = false; stream.stop();
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
  }, [stream]);
  return { start, stop };
}
