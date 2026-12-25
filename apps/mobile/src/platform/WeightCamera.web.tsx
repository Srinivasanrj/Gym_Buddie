import { useEffect, useLayoutEffect, useRef } from 'react';
import { loadReader, readTexts } from './ocr.web';
import { explain, openCamera } from './PoseView.web';
import type { WeightCameraProps } from './WeightCamera';

// Looks for the number on a dumbbell, in the page. Only the box in the middle is read, and no picture is kept.
export type { WeightCameraProps } from './WeightCamera';
const BOX = 0.7, SIDE = 640;

export function WeightCamera(props: WeightCameraProps) {
  const { active, facing } = props, video = useRef<HTMLVideoElement>(null), frame = useRef<HTMLCanvasElement>(null), latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });
  useEffect(() => {
    if (!active) return;
    let stopped = false, stream: MediaStream | null = null;
    const v = video.current!, c = frame.current!;
    const fail = (e: unknown) => { if (stopped) return; stopped = true; console.error(e); latest.current.onProblem(explain(e)); };
    (async () => {
      const loading = loadReader();
      loading.catch(() => {}); // reported below, once the camera is open
      const opened = await openCamera(facing);
      if (stopped) { opened.getTracks().forEach((t) => t.stop()); return; }
      stream = opened;
      stream.getVideoTracks()[0].onended = () => fail(new Error('The camera was disconnected.'));
      v.srcObject = stream;
      await v.play();
      v.style.transform = (stream.getVideoTracks()[0].getSettings().facingMode ?? 'user') === 'user' ? 'scaleX(-1)' : '';
      const w = v.videoWidth, h = v.videoHeight, side = Math.min(w, h) * BOX, ctx = c.getContext('2d')!;
      c.width = w; c.height = h; ctx.strokeStyle = '#DDF35B'; ctx.lineWidth = Math.max(4, w / 200);
      ctx.beginPath(); ctx.roundRect((w - side) / 2, (h - side) / 2, side, side, side / 12); ctx.stroke();
      await loading;
      if (stopped) return;
      latest.current.onReady();
      const cut = document.createElement('canvas'), pen = cut.getContext('2d', { willReadFrequently: true })!;
      cut.width = cut.height = SIDE;
      while (!stopped) {
        pen.drawImage(v, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIDE, SIDE);
        const texts = await readTexts(pen.getImageData(0, 0, SIDE, SIDE));
        if (stopped) return;
        latest.current.onRead(texts, performance.now() / 1000);
        await new Promise((r) => setTimeout(r, 60)); // leaves the page time to draw
      }
    })().catch(fail);
    return () => { stopped = true; stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); v.srcObject = null; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); };
  }, [active, facing]);
  const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' } as const;
  return <><video ref={video} playsInline muted style={fill} /><canvas ref={frame} style={fill} /></>;
}
