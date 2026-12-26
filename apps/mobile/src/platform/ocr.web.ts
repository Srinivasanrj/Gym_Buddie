import { readPicture, type Models, type Picture, type Tensor, type Text } from '@coachmate/pose';

// PaddleOCR's models on ONNX Runtime, all from the app's own address: see scripts/get-pose.mjs. No picture leaves the page.
const HOME = `${process.env.EXPO_BASE_URL ?? ''}/ocr`;
type Ort = typeof import('onnxruntime-web/wasm');
const browserImport = new Function('url', 'return import(url)') as (url: string) => Promise<Ort>;

async function start(): Promise<Models> {
  const ort = await browserImport(`${HOME}/ort.wasm.min.mjs`);
  ort.env.wasm.wasmPaths = `${location.origin}${HOME}/`;
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
  const open = async (name: string) => {
    const s = await ort.InferenceSession.create(`${HOME}/${name}.onnx`);
    return async (input: Tensor): Promise<Tensor> => { const out = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input.data, input.dims) }))[s.outputNames[0]]; return { data: out.data as Float32Array, dims: [...out.dims] }; };
  };
  const find = await open('find'), read = await open('read'), res = await fetch(`${HOME}/letters.txt`);
  if (!res.ok) throw new Error('The number reader could not be loaded.');
  return { find, read, letters: (await res.text()).replace(/\n$/, '').split(/\r?\n/) };
}
let models: Promise<Models> | null = null; // kept: loading takes seconds
export const loadReader = () => { models ??= start(); models.catch(() => { models = null; }); return models; };
export const readTexts = async (p: Picture): Promise<Text[]> => readPicture(p, await loadReader());
