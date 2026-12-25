import type { PoseLandmarker } from '@mediapipe/tasks-vision';

// Everything comes from the app's own address: see scripts/get-pose.mjs.
const HOME = '/pose';
// Metro cannot bundle this library, so the browser imports it directly. The npm package is only for types.
const browserImport = new Function('url', 'return import(url)') as (url: string) => Promise<typeof import('@mediapipe/tasks-vision')>;

export async function makeLandmarker(people: number): Promise<{ landmarker: PoseLandmarker; delegate: 'GPU' | 'CPU' }> {
  const { FilesetResolver, PoseLandmarker } = await browserImport(`${HOME}/vision_bundle.mjs`), files = await FilesetResolver.forVisionTasks(HOME);
  const make = async (delegate: 'GPU' | 'CPU') => ({ delegate, landmarker: await PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${HOME}/pose_landmarker_full.task`, delegate }, runningMode: 'VIDEO', numPoses: people }) });
  return make('GPU').catch(() => make('CPU'));
}
