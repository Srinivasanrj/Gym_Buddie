import type { Landmark } from '@coachmate/pose';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';

// Everything comes from the app's own address: see scripts/get-pose.mjs.
const HOME = `${process.env.EXPO_BASE_URL ?? ''}/pose`;
// Metro cannot bundle this library, so the browser imports it directly. The npm package is only for types.
const browserImport = new Function('url', 'return import(url)') as (url: string) => Promise<typeof import('@mediapipe/tasks-vision')>;

type On = 'GPU' | 'CPU';
// Without a graphics chip, browsers imitate one. That is slower than using the processor directly.
const REAL_GPU = `(canvas) => { const gl = canvas.getContext('webgl2'), info = gl && gl.getExtension('WEBGL_debug_renderer_info'); const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''; if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl && !/swiftshader|llvmpipe|basic render/i.test(name); }`;
const options = (people: number, delegate: On, home = HOME) => ({ baseOptions: { modelAssetPath: `${home}/pose_landmarker_full.task`, delegate }, runningMode: 'VIDEO' as const, numPoses: people });

export async function makeLandmarker(people: number, only?: On): Promise<{ landmarker: PoseLandmarker; delegate: On }> {
  const { FilesetResolver, PoseLandmarker } = await browserImport(`${HOME}/vision_bundle.mjs`), files = await FilesetResolver.forVisionTasks(HOME);
  const make = async (delegate: On) => ({ delegate, landmarker: await PoseLandmarker.createFromOptions(files, options(people, delegate)) });
  return only ? make(only) : make('GPU').catch(() => make('CPU'));
}

// The first body takes seconds, because the graphics chip has to prepare. A simple drawn person gets that done before the camera opens.
const WARM = `(finder) => {
  const c = new OffscreenCanvas(640, 360), g = c.getContext('2d'), skin = '#c68a63';
  const blank = () => { g.fillStyle = '#ccc7bd'; g.fillRect(0, 0, 640, 360); };
  const line = (color, width, x, y, ...rest) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < rest.length; i += 2) g.lineTo(rest[i], rest[i + 1]); g.stroke(); };
  const oval = (color, x, y, w, h) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, w, h, 0, 0, 7); g.fill(); };
  blank(); g.lineCap = 'round';
  line('#22314f', 26, 308, 190, 304, 255, 303, 315); line('#22314f', 26, 333, 190, 337, 255, 338, 315); line('#222', 14, 303, 326, 294, 331); line('#222', 14, 338, 326, 347, 331);
  line(skin, 14, 287, 105, 274, 150, 270, 192); line(skin, 14, 354, 105, 367, 150, 371, 192); g.fillStyle = '#b3402f'; g.fillRect(284, 88, 73, 108); line(skin, 16, 320, 86, 320, 74);
  oval(skin, 320, 55, 17, 22); oval('#2b1a10', 320, 42, 18, 13); oval('#2b1a10', 313, 55, 2.2, 2.2); oval('#2b1a10', 327, 55, 2.2, 2.2); g.fillRect(314, 66, 12, 2);
  finder.detectForVideo(c, 1); blank(); finder.detectForVideo(c, 2); finder.detectForVideo(c, 3);
}`;

// Runs beside the page, so the picture and the buttons never wait for it.
// Looking for two people takes much longer than following one. So one is followed, and now and then it looks for a second.
// While there is a second person, both are looked for in every picture.
const WORKER = `
let one, two, looked = -1e9, crowd = -1e9, every = 1000;
onmessage = async ({ data }) => {
  try {
    if (data.home) {
      if (data.delegate === 'GPU' && !(${REAL_GPU})(new OffscreenCanvas(1, 1))) throw new Error('No graphics chip');
      const { FilesetResolver, PoseLandmarker } = await import(data.home + '/vision_bundle.mjs'), files = await FilesetResolver.forVisionTasks(data.home);
      one = await PoseLandmarker.createFromOptions(files, data.one); two = await PoseLandmarker.createFromOptions(files, data.two);
      if (data.delegate === 'CPU') every = 2000; else for (const finder of [one, two]) (${WARM})(finder);
      return postMessage({ ready: true });
    }
    const { picture, t } = data, began = performance.now(), busy = t - crowd < every;
    let all = busy ? [] : one.detectForVideo(picture, t).landmarks;
    if (busy || (all.length && t - looked >= every)) {
      const both = two.detectForVideo(picture, t).landmarks;
      looked = t;
      if (both.length > 1) crowd = t;
      if (busy || both.length > 1) all = both;
    }
    picture.close();
    postMessage({ all: all.map((p) => p.map(({ x, y, visibility }) => ({ x, y, visibility }))), ms: performance.now() - began });
  } catch (e) { postMessage({ problem: String(e && e.message || e) }); }
};`;

export type Finder = { engine: string; find: (v: HTMLVideoElement, t: number) => Promise<{ all: Landmark[][]; ms: number }> };
const WIDTH = 640; // the model itself looks at far smaller pictures

async function beside(delegate: On): Promise<Finder> {
  const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })), worker = new Worker(url);
  type Answer = { ready?: true; all: Landmark[][]; ms: number; problem?: string };
  const ask = (message: object, move: Transferable[] = []) => new Promise<Answer>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<Answer>) => { if (data.problem) fail(new Error(data.problem)); else done(data); };
    worker.onerror = (e) => fail(new Error(e.message || 'The body finder stopped.'));
    worker.postMessage(message, move);
  });
  const home = location.origin + HOME;
  try { await ask({ home, delegate, one: options(1, delegate, home), two: options(2, delegate, home) }); } catch (e) { worker.terminate(); throw e; } finally { URL.revokeObjectURL(url); }
  return {
    engine: `${delegate}, in the background`,
    find: async (v, t) => {
      const w = Math.min(WIDTH, v.videoWidth), picture = await createImageBitmap(v, { resizeWidth: w, resizeHeight: Math.round((w * v.videoHeight) / v.videoWidth) });
      return ask({ picture, t }, [picture]);
    },
  };
}
async function inPage(delegate: On): Promise<Finder> {
  const { landmarker } = await makeLandmarker(2, delegate);
  return { engine: delegate, find: async (v, t) => { const began = performance.now(), all = landmarker.detectForVideo(v, t).landmarks as Landmark[][]; return { all, ms: performance.now() - began }; } };
}
// Older browsers cannot use the graphics chip in the background, but can in the page.
export async function makeFinder(): Promise<Finder> {
  let last: unknown;
  for (const make of [() => beside('GPU'), () => inPageWithChip(), () => beside('CPU'), () => inPage('CPU')]) try { return await make(); } catch (e) { last = e; }
  throw last;
}
const inPageWithChip = async () => { if (!(new Function(`return ${REAL_GPU}`)() as (c: HTMLCanvasElement) => boolean)(document.createElement('canvas'))) throw new Error('No graphics chip'); return inPage('GPU'); };
