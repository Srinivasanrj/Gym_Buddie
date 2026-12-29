// Says which exercise someone is doing, from the last 3 seconds of body positions. Runs on the device.
// Two small networks trained for this app. The proven one knows 10 exercises and is used in workouts. The bigger one knows 39. The camera test uses it, and workouts use it for exercises the first one does not know. See "Exercise model" in the README.
import * as PROVEN_MODEL from './exerciseModel.ts';
import * as ALL_MODEL from './exerciseModelAll.ts';
import type { ExerciseId, Landmark } from './engine.ts';

export const KINDS = ['none', 'squat', 'pushup', 'press', 'lunge', 'row', 'situp', 'triceps', 'curl', 'raise', 'jack',
  'legPress', 'legCurl', 'legExtension', 'chestPress', 'pulldown', 'cableRow', 'deadlift', 'bench', 'bridge', 'plank', 'calf', 'pullup', 'dip', 'pushdown', 'rearFly', 'frontRaise', 'fly', 'twist', 'climber',
  'deadBug', 'snowAngel', 'kneeLift', 'march', 'walk', 'neckTurn', 'backTurn', 'hipStretch', 'pullApart', 'deskPushup'] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_NAMES: Record<Exclude<Kind, 'none'>, string> = {
  squat: 'Squat', pushup: 'Push-up', press: 'Shoulder press', lunge: 'Lunge', row: 'Dumbbell row',
  situp: 'Sit-up', triceps: 'Triceps extension', curl: 'Bicep curl', raise: 'Side raise', jack: 'Jumping jack',
  legPress: 'Leg press', legCurl: 'Leg curl', legExtension: 'Leg extension', chestPress: 'Chest press machine', pulldown: 'Lat pulldown', cableRow: 'Seated cable row', deadlift: 'Deadlift', bench: 'Bench press', bridge: 'Glute bridge', plank: 'Plank',
  calf: 'Calf raise', pullup: 'Pull-up', dip: 'Dip', pushdown: 'Triceps pushdown', rearFly: 'Rear fly', frontRaise: 'Front raise', fly: 'Chest fly', twist: 'Russian twist', climber: 'Mountain climber',
  deadBug: 'Dead bug', snowAngel: 'Reverse snow angel', kneeLift: 'Seated knee lift', march: 'March in place', walk: 'Walking', neckTurn: 'Neck turn', backTurn: 'Seated back turn', hipStretch: 'Hip stretch', pullApart: 'Band pull-apart', deskPushup: 'Desk push-up',
} satisfies Record<ExerciseId, string> & Record<string, string>;

// Checked on real people. The others were learned from 3D animations, and the last ten from movements made from the app's own exercise steps.
const PROVEN: readonly Kind[] = KINDS.slice(0, 11);
export const proven = (kind: Kind | null) => kind !== null && PROVEN.includes(kind);

const POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const FRAMES = 45, RATE = 15, INPUTS = POINTS.length * 3;
const BIGGEST_GAP = 0.6; // seconds without a picture before the last 3 seconds are not used
const FIRST_LOOK = 1; // seconds of movement before the first look. The time before that counts as standing still

// Base64 to bytes, without relying on what a browser or phone offers.
function unpack(text: string): Uint8Array {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', value = new Uint8Array(128), size = text.replace(/=+$/, '').length, out = new Uint8Array(Math.floor((size * 3) / 4));
  for (let i = 0; i < 64; i++) value[letters.charCodeAt(i)] = i;
  for (let i = 0, bits = 0, held = 0, at = 0; i < size; i++) {
    held = ((held << 6) | value[text.charCodeAt(i)]) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[at++] = (held >> bits) & 255; }
  }
  return out;
}
type Layer = { inputs: number; outputs: number; width: number; step: number; weights: Float32Array; bias: Float32Array };
const loaded = new Map<object, Layer[]>();
// Weights are kept as whole numbers from -127 to 127, with one scale for each output, to keep the app small.
function load(model: typeof PROVEN_MODEL | typeof ALL_MODEL): Layer[] {
  const ready = loaded.get(model);
  if (ready) return ready;
  const bytes = unpack(model.WEIGHTS);
  const view = new DataView(bytes.buffer);
  let at = 0;
  const layers = model.LAYERS.map(([inputs, outputs, width, step]) => {
    const scale = new Float32Array(outputs), bias = new Float32Array(outputs), each = inputs * width, weights = new Float32Array(outputs * each);
    for (let o = 0; o < outputs; o++, at += 4) scale[o] = view.getFloat32(at, true);
    for (let o = 0; o < outputs; o++, at += 4) bias[o] = view.getFloat32(at, true);
    for (let i = 0; i < weights.length; i++, at++) weights[i] = view.getInt8(at) * scale[Math.floor(i / each)];
    return { inputs, outputs, width, step, weights, bias };
  });
  loaded.set(model, layers);
  return layers;
}

// input: FRAMES rows of INPUTS numbers. Returns how likely each of KINDS is, or only the proven ones.
export function classify(input: Float32Array, every = false): number[] {
  const all = load(every ? ALL_MODEL : PROVEN_MODEL), last = all[all.length - 1];
  let x = input, rows = FRAMES;
  for (const l of all.slice(0, -1)) {
    const size = l.inputs * l.width, next = Math.floor((rows - l.width) / l.step) + 1, y = new Float32Array(next * l.outputs);
    for (let r = 0; r < next; r++) for (let o = 0, w = 0; o < l.outputs; o++) {
      let sum = l.bias[o];
      for (let i = 0, from = r * l.step * l.inputs; i < size; i++) sum += l.weights[w++] * x[from + i];
      y[r * l.outputs + o] = sum > 0 ? sum : 0;
    }
    x = y; rows = next;
  }
  const n = last.inputs / 2, pooled = new Float32Array(last.inputs);
  for (let i = 0; i < n; i++) {
    let sum = 0, top = 0;
    for (let r = 0; r < rows; r++) { const v = x[r * n + i]; sum += v; if (v > top) top = v; }
    pooled[i] = sum / rows; pooled[n + i] = top;
  }
  const out = Array.from(last.bias, (b, o) => { let sum = b; for (let i = 0; i < last.inputs; i++) sum += last.weights[o * last.inputs + i] * pooled[i]; return sum; });
  const top = Math.max(...out), e = out.map((v) => Math.exp(v - top)), total = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / total);
}

type Seen = { t: number; xy: Float32Array; ok: Uint8Array };
// Looks are 0.2 seconds apart. What counts is the average of the last few. Once given, an answer stays for `hold` seconds, so one unsure look does not make it blink.
export const SURE = { share: 0.85, looks: 4, hold: 1 }, MAYBE = { share: 0.6, looks: 3 };
export class Recogniser {
  kind: Kind | null = null;      // what the user is doing now, once it is clear; null means "not sure"
  maybe: Kind | null = null;     // an early guess, often in the first rep. Shown marked as a guess. A set that was counted under it is saved under it
  private past: Seen[] = [];
  private looked = -Infinity;
  private sure = -Infinity;
  private guessed = -Infinity;
  private recent: number[][] = [];
  private readonly every: number;
  private readonly all: boolean;

  constructor(every = 0.2, all = false) { this.every = every; this.all = all; } // seconds between two looks, and whether to use the bigger network

  // Returns true when it took a new look.
  frame(landmarks: readonly Landmark[], aspect: number, t: number): boolean {
    const before = this.past[this.past.length - 1];
    if (before && t <= before.t) return false;
    if (before && t - before.t > BIGGEST_GAP) this.reset();
    const xy = new Float32Array(POINTS.length * 2), ok = new Uint8Array(POINTS.length);
    POINTS.forEach((p, i) => { const l = landmarks[p]; xy[2 * i] = l.x * aspect; xy[2 * i + 1] = l.y; ok[i] = l.visibility >= 0.5 || p === 23 || p === 24 ? 1 : 0; }); // everything is measured from the hips, so they are always used, as in training
    this.past.push({ t, xy, ok });
    const need = (FRAMES - 1) / RATE;
    while (this.past.length > 2 && this.past[1].t <= t - need) this.past.shift();
    if (this.past[0].t > t - FIRST_LOOK || t - this.looked < this.every) return false;
    this.looked = t;
    this.recent = [classify(this.input(t), this.all), ...this.recent].slice(0, SURE.looks);
    const kind = this.clear(SURE), maybe = this.clear(MAYBE);
    if (kind) { this.kind = kind; this.sure = t; } else if (t - this.sure > SURE.hold) this.kind = null;
    if (maybe) { this.maybe = maybe; this.guessed = t; } else if (t - this.guessed > SURE.hold) this.maybe = null;
    return true;
  }
  reset() { this.past = []; this.recent = []; this.looked = this.sure = this.guessed = -Infinity; this.kind = this.maybe = null; }

  private clear({ share, looks }: { share: number; looks: number }): Kind | null {
    if (this.recent.length < looks) return null;
    const total = this.recent[0].map((_, k) => this.recent.slice(0, looks).reduce((sum, shares) => sum + shares[k], 0)), most = Math.max(...total);
    return most / looks >= share ? KINDS[total.indexOf(most)] : null;
  }

  // The same preparation as in training: centred on the hips, in body sizes, with hidden points left out.
  private input(end: number): Float32Array {
    const n = POINTS.length, out = new Float32Array(FRAMES * INPUTS), xy = new Float32Array(FRAMES * n * 2);
    let at = 0, cx = 0, cy = 0, size = 0;
    for (let f = 0; f < FRAMES; f++) {
      const t = end - (FRAMES - 1 - f) / RATE;
      while (at < this.past.length - 2 && this.past[at + 1].t < t) at++;
      const a = this.past[at], b = this.past[Math.min(at + 1, this.past.length - 1)], k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0, near = k < 0.5 ? a : b;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const x = a.xy[2 * i] + (b.xy[2 * i] - a.xy[2 * i]) * k, y = a.xy[2 * i + 1] + (b.xy[2 * i + 1] - a.xy[2 * i + 1]) * k;
        xy[(f * n + i) * 2] = x; xy[(f * n + i) * 2 + 1] = y; out[f * INPUTS + i * 3 + 2] = near.ok[i];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      cx += (xy[(f * n + 7) * 2] + xy[(f * n + 8) * 2]) / 2; cy += (xy[(f * n + 7) * 2 + 1] + xy[(f * n + 8) * 2 + 1]) / 2;
      size += Math.hypot(x1 - x0, y1 - y0);
    }
    cx /= FRAMES; cy /= FRAMES; size = Math.max(size / FRAMES, 1e-3);
    for (let f = 0; f < FRAMES; f++) for (let i = 0; i < n; i++) if (out[f * INPUTS + i * 3 + 2]) {
      out[f * INPUTS + i * 3] = (xy[(f * n + i) * 2] - cx) / size;
      out[f * INPUTS + i * 3 + 1] = (xy[(f * n + i) * 2 + 1] - cy) / size;
    }
    return out;
  }
}
