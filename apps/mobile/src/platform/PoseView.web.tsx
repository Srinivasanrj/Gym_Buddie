import type { Landmark } from '@coachmate/pose';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { makeLandmarker } from './pose.web';
import type { PoseViewProps } from './PoseView';

// The live camera in a browser. Bodies are found in the page. No picture leaves it, and nothing is recorded.
export const hasPoseCamera = true;
export type { Facing, PoseViewProps } from './PoseView';

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const PROBLEMS: Record<string, string> = {
  NotAllowedError: 'The camera is blocked. Allow it next to the web address, then try again.',
  NotFoundError: 'No camera was found on this device.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};
export const explain = (e: unknown) => (e instanceof Error ? PROBLEMS[e.name] ?? e.message : String(e));

let engine: ReturnType<typeof makeLandmarker> | null = null; // kept between sets: loading takes seconds
const load = () => { engine ??= makeLandmarker(2); engine.catch(() => { engine = null; }); return engine; };
export const openCamera = (facing: 'front' | 'back') => {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('The camera only works on localhost or an https address.');
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing === 'front' ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
};

// With two people in view, stays with the one nearest to where the user was. At first, the largest.
const hip = (p: Landmark[]) => (p[23].x + p[24].x) / 2, tall = (p: Landmark[]) => Math.abs((p[27].y + p[28].y) / 2 - (p[11].y + p[12].y) / 2);
const mine = (all: Landmark[][], x: number | null) => all.reduce((a, b) => ((x === null ? tall(b) > tall(a) : Math.abs(hip(b) - x) < Math.abs(hip(a) - x)) ? b : a));

export function PoseView(props: PoseViewProps) {
  const { active, facing } = props, video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });
  useEffect(() => {
    if (!active) return;
    let stopped = false, request = 0, lastTime = -1, at: number | null = null, lastSeen = 0, stream: MediaStream | null = null;
    const v = video.current!, c = canvas.current!, ctx = c.getContext('2d')!;
    const fail = (e: unknown) => { if (stopped) return; stopped = true; console.error(e); latest.current.onProblem(explain(e)); };
    (async () => {
      const loading = load();
      const opened = await openCamera(facing);
      if (stopped) { opened.getTracks().forEach((t) => t.stop()); return; }
      stream = opened;
      stream.getVideoTracks()[0].onended = () => fail(new Error('The camera was disconnected.'));
      v.srcObject = stream;
      await v.play();
      // Laptop cameras report no direction. They face the user.
      v.style.transform = c.style.transform = (stream.getVideoTracks()[0].getSettings().facingMode ?? 'user') === 'user' ? 'scaleX(-1)' : '';
      const { landmarker, delegate } = await loading;
      if (stopped) return;
      latest.current.onEngine?.(`browser, full model, ${delegate}, ${v.videoWidth}x${v.videoHeight}`);
      const step = () => {
        if (stopped) return;
        try {
          if (v.readyState >= 2 && v.currentTime !== lastTime) {
            lastTime = v.currentTime;
            if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
            const began = performance.now(), found = landmarker.detectForVideo(v, began).landmarks as Landmark[][];
            if (began - lastSeen > 2000) at = null;
            const pose = found.length ? mine(found, at) : null;
            draw(ctx, pose);
            if (pose) { at = hip(pose); lastSeen = began; latest.current.onFrame(pose, c.width / c.height, began / 1000, performance.now() - began, found.length); }
          }
          request = requestAnimationFrame(step);
        } catch (e) { fail(e); }
      };
      step();
    })().catch(fail);
    return () => { stopped = true; cancelAnimationFrame(request); stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); v.srcObject = null; ctx.clearRect(0, 0, c.width, c.height); };
  }, [active, facing]);
  const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' } as const;
  return <><video ref={video} playsInline muted style={fill} /><canvas ref={canvas} style={fill} /></>;
}

function draw(ctx: CanvasRenderingContext2D, pose: Landmark[] | null) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!pose) return;
  ctx.lineWidth = Math.max(4, w / 140); ctx.lineCap = 'round'; ctx.strokeStyle = '#DDF35B';
  for (const [a, b] of BONES) {
    if (Math.min(pose[a].visibility, pose[b].visibility) < 0.5) continue;
    ctx.beginPath(); ctx.moveTo(pose[a].x * w, pose[a].y * h); ctx.lineTo(pose[b].x * w, pose[b].y * h); ctx.stroke();
  }
}

export const cameraAllowed = async () => { try { return (await navigator.permissions.query({ name: 'camera' as PermissionName })).state === 'granted'; } catch { return false; } };
export async function askCamera(): Promise<'granted' | 'denied' | 'blocked'> {
  try { (await openCamera('front')).getTracks().forEach((t) => t.stop()); return 'granted'; } catch (e) {
    if (e instanceof Error && e.name === 'NotAllowedError') return 'denied';
    throw new Error(explain(e));
  }
}
