// The live camera in a browser. Pose detection runs in the page; video is never uploaded.
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { StageProps } from './stageProps.ts';

// Must match the @mediapipe/tasks-vision version in package.json.
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const PROBLEMS: Record<string, string> = {
  NotAllowedError: 'Camera access is blocked. Allow it from the address bar, then start again.',
  NotFoundError: 'No camera was found. Connect one, or try the demo.',
  NotReadableError: 'Another app is using the camera. Close it, then start again.',
};

// Metro cannot bundle this library, so the browser imports it directly. The npm package is only for types.
const browserImport = new Function('url', 'return import(url)') as (url: string) => Promise<typeof import('@mediapipe/tasks-vision')>;

let model: Promise<PoseLandmarker> | null = null; // kept between workouts
function loadModel() {
  model ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await browserImport(`${LIBRARY}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${LIBRARY}/wasm`);
    const make = (delegate: 'GPU' | 'CPU') =>
      PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 });
    return make('GPU').catch(() => make('CPU'));
  })();
  model.catch(() => { model = null; }); // allow another try after a failed download
  return model;
}

export function PoseStage(props: StageProps) {
  const { active, facing } = props;
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });

  useEffect(() => {
    if (!active) return;
    let stopped = false, request = 0, lastTime = -1;
    let stream: MediaStream | null = null;
    const v = video.current!, c = canvas.current!, ctx = c.getContext('2d')!;
    const fail = (e: unknown) => {
      if (stopped) return;
      console.error(e);
      const { name, message } = e instanceof Error ? e : { name: '', message: String(e) };
      latest.current.onProblem(PROBLEMS[name] ?? `The camera could not start: ${message}`);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('open this page on localhost or an HTTPS address.');
      const loading = loadModel();
      loading.catch(() => {}); // reported below; the camera prompt may still be open
      const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing === 'front' ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (stopped) return opened.getTracks().forEach((t) => t.stop());
      stream = opened;
      v.srcObject = stream;
      await v.play();
      // Desktop webcams report no direction; treat them as front cameras.
      const front = (stream.getVideoTracks()[0].getSettings().facingMode ?? 'user') === 'user';
      v.style.transform = c.style.transform = front ? 'scaleX(-1)' : '';
      const landmarker = await loading;
      if (stopped) return;
      latest.current.onReady();

      const step = () => {
        if (stopped) return;
        try {
          if (v.readyState >= 2 && v.currentTime !== lastTime) {
            lastTime = v.currentTime;
            if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
            const pose = landmarker.detectForVideo(v, performance.now()).landmarks[0];
            draw(ctx, pose, latest.current.color);
            if (pose) latest.current.onFrame(pose, c.width / c.height);
          }
          request = requestAnimationFrame(step);
        } catch (e) { fail(e); }
      };
      step();
    })().catch(fail);

    return () => {
      stopped = true;
      cancelAnimationFrame(request);
      stream?.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
      ctx.clearRect(0, 0, c.width, c.height);
    };
  }, [active, facing]);

  const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' } as const;
  return (
    <>
      <video ref={video} playsInline muted style={fill} />
      <canvas ref={canvas} style={fill} />
    </>
  );
}

function draw(ctx: CanvasRenderingContext2D, pose: { x: number; y: number; visibility: number }[] | undefined, color: string) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!pose) return;
  ctx.lineWidth = Math.max(4, w / 140);
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  for (const [a, b] of BONES) {
    if (Math.min(pose[a].visibility, pose[b].visibility) < 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(pose[a].x * w, pose[a].y * h);
    ctx.lineTo(pose[b].x * w, pose[b].y * h);
    ctx.stroke();
  }
}

// The browser asks for the camera itself when the workout opens it.
export const useCameraPermission = (_options?: { ask?: boolean }) =>
  ({ granted: true, canAskAgain: true, request: async () => ({ granted: true, canAskAgain: true }) });
