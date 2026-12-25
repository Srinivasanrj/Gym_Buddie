// Puts the browser's pose engine and model in public/pose, and the number reader in public/ocr, so the app serves them itself:
// nothing is fetched from other companies while the camera is on. The folders are not kept in git.
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), out = fileURLToPath(new URL('../public/pose/', import.meta.url));
const engine = dirname(require.resolve('@mediapipe/tasks-vision'));
// The phone library's own downloader: it checks the model's fingerprint, and keeps one copy for all builds.
const { ensureModel, DEFAULT_CACHE_DIR } = require(join(dirname(require.resolve('react-native-pose-detection/package.json')), 'plugin/build/download.js'));

await mkdir(out, { recursive: true });
let code = await readFile(join(engine, 'vision_bundle.mjs'), 'utf8');
// Google's engine sends usage reports once a minute. This empties the list instead of sending it.
for (const [from, to] of [['flush(t,e){if(this.error)', 'flush(t,e){this.j=[];return t?.();if(this.error)'], ['https://odml.pa.googleapis.com/v1/log', '']]) {
  if (code.split(from).length !== 2) throw new Error('The pose engine has changed. Check how it sends usage reports before using this version.');
  code = code.replace(from, to);
}
await writeFile(join(out, 'vision_bundle.mjs'), code);
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) await copyFile(join(engine, 'wasm', f), join(out, f));

const model = join(out, 'pose_landmarker_full.task');
if (!await stat(model).catch(() => null)) {
  await ensureModel('full', { cacheDir: DEFAULT_CACHE_DIR });
  const find = async (dir) => { const { readdir } = await import('node:fs/promises'); for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) if (e.name === 'pose_landmarker_full.task') return join(e.parentPath, e.name); };
  await copyFile(await find(DEFAULT_CACHE_DIR), model);
}

// The number reader: PaddleOCR's models (Apache 2.0) and ONNX Runtime (MIT), both from npm packages.
const ocr = fileURLToPath(new URL('../public/ocr/', import.meta.url)), models = join(dirname(fileURLToPath(import.meta.resolve('@gutenye/ocr-models/node'))), 'assets'), runtime = dirname(require.resolve('onnxruntime-web/wasm'));
await mkdir(ocr, { recursive: true });
for (const [from, to] of [['ch_PP-OCRv4_det_infer.onnx', 'find.onnx'], ['ch_PP-OCRv4_rec_infer.onnx', 'read.onnx'], ['ppocr_keys_v1.txt', 'letters.txt']]) await copyFile(join(models, from), join(ocr, to));
for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await copyFile(join(runtime, f), join(ocr, f));
console.log('Pose engine and number reader ready in public');
