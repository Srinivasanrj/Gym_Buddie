import type { Landmark, Timed } from '@coachmate/pose';
import { makeLandmarker } from './pose.web';

export const VIDEO_FPS = 15;
const pick = () => new Promise<File | null>((done) => {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'video/*';
  input.onchange = () => done(input.files?.[0] ?? null);
  input.oncancel = () => done(null);
  input.click();
});
const once = (v: HTMLVideoElement, event: string) => new Promise<void>((done, fail) => {
  v.addEventListener(event, () => done(), { once: true });
  v.addEventListener('error', () => fail(new Error('This browser cannot play that kind of video.')), { once: true });
});

// Finds the body in a video from this computer. The video stays in the page and is never uploaded.
export async function readVideo(onProgress: (share: number) => void): Promise<{ frames: Timed[]; aspect: number } | null> {
  const file = await pick();
  if (!file) return null;
  const url = URL.createObjectURL(file), v = document.createElement('video');
  const { landmarker } = await makeLandmarker(1);
  try {
    v.muted = true; v.preload = 'auto';
    const ready = once(v, 'loadeddata'); v.src = url; await ready;
    if (!Number.isFinite(v.duration)) throw new Error('The length of this video could not be read.');
    const frames: Timed[] = [], total = Math.floor(v.duration * VIDEO_FPS);
    for (let i = 1; i < total; i++) {
      const t = i / VIDEO_FPS, there = once(v, 'seeked');
      v.currentTime = t; await there;
      const [pose] = landmarker.detectForVideo(v, t * 1000).landmarks as Landmark[][];
      if (pose) frames.push({ landmarks: pose, t });
      onProgress(i / total);
    }
    return { frames, aspect: v.videoWidth / v.videoHeight };
  } finally { landmarker.close(); v.removeAttribute('src'); URL.revokeObjectURL(url); }
}
