// A simulated person, used by the tests and by the app's demo mode.
import type { ExerciseId, Landmark, Point } from './engine.ts';

type Body = { shoulder: Point; elbow: Point; wrist: Point; hip: Point; knee: Point; ankle: Point };
const rad = (d: number) => (d * Math.PI) / 180;
const at = (p: Point, len: number, deg: number): Point => ({ x: p.x + len * Math.sin(rad(deg)), y: p.y + len * Math.cos(rad(deg)) }); // 0 = down, 90 = right

const REST = { squat: 175, pushup: 168, curl: 165, press: 78, lunge: 172, row: 165 };
const FULL = { squat: 88, pushup: 82, curl: 42, press: 170, lunge: 95, row: 80 };

// phase 0 = rest, 1 = full depth. fault: optional fault id from engine.js.
export function simulate(ex: ExerciseId, phase: number, { fault, aspect = 4 / 3 }: { fault?: string; aspect?: number } = {}): Landmark[] {
  const A = REST[ex] + (FULL[ex] - REST[ex]) * phase;
  const cx = aspect / 2;
  let l: Body, r: Body | undefined;
  if (ex === 'press') {
    const tilt = fault === 'tilt' ? 0.08 : 0;
    const arm = (dir: number, E: number): Body => {
      const shoulder = { x: cx + dir * 0.09 + tilt, y: 0.42 };
      const elbow = at(shoulder, 0.14, dir * E);
      return { shoulder, elbow, wrist: at(elbow, 0.14, 180), hip: { x: cx + dir * 0.06, y: 0.68 }, knee: { x: cx + dir * 0.06, y: 0.82 }, ankle: { x: cx + dir * 0.06, y: 0.95 } };
    };
    l = arm(1, A);
    r = arm(-1, fault === 'uneven' ? A - 40 * phase : A);
  } else if (ex === 'pushup') {
    const ankle = { x: cx - 0.42, y: 0.8 }, wrist = { x: cx + 0.3, y: 0.85 };
    const shoulder = { x: cx + 0.3, y: 0.85 - 0.3 * Math.sin(rad(A / 2)) };
    const elbow = { x: wrist.x - 0.15 * Math.cos(rad(A / 2)), y: (wrist.y + shoulder.y) / 2 };
    const off = fault === 'sag' ? 0.11 : fault === 'pike' ? -0.14 : 0;
    const on = (t: number, o: number): Point => ({ x: ankle.x + t * (shoulder.x - ankle.x), y: ankle.y + t * (shoulder.y - ankle.y) + o });
    l = { shoulder, elbow, wrist, ankle, hip: on(0.55, off), knee: on(0.28, off / 2) };
  } else {
    const foot = { x: cx, y: 0.92 };
    const bend = ex === 'curl' ? 0 : ex === 'row' ? 15 : 180 - A;
    const shin = ex === 'lunge' ? 0 : bend * 0.35;
    const knee = at(foot, 0.2, 180 - shin);
    const hip = at(knee, 0.2, 180 + (bend - shin));
    const torso = fault === 'chest' ? 62 * phase : fault === 'torso' ? 40 * phase : fault === 'swing' ? 26 * phase : ex === 'squat' ? 35 * phase : ex === 'row' ? 55 : 3;
    const shoulder = at(hip, 0.25, 180 - torso);
    const upper = ex === 'curl' ? (fault === 'elbow' ? 55 * phase : 5) : ex === 'row' ? -70 * phase : 10;
    const elbow = at(shoulder, 0.13, upper);
    const wrist = at(elbow, 0.13, upper + (ex === 'curl' || ex === 'row' ? 180 - A : 20));
    l = { shoulder, elbow, wrist, hip, knee, ankle: foot };
    if (ex === 'lunge') {
      const k2 = at(hip, 0.2, -bend * 0.15);
      r = { ...l, knee: k2, ankle: at(k2, 0.2, -bend * 1.15) };
    }
  }
  const left = l, right = r ?? l;
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const put = (i: number, p: Point) => { lm[i] = { x: p.x / aspect, y: p.y, visibility: 0.95 }; };
  (['shoulder', 'elbow', 'wrist'] as const).forEach((j, i) => { put(11 + 2 * i, left[j]); put(12 + 2 * i, right[j]); });
  (['hip', 'knee', 'ankle'] as const).forEach((j, i) => { put(23 + 2 * i, left[j]); put(24 + 2 * i, right[j]); });
  put(0, { x: (left.shoulder.x + right.shoulder.x) / 2 + (ex === 'pushup' ? 0.09 : 0), y: Math.min(left.shoulder.y, right.shoulder.y) - (ex === 'pushup' ? 0.03 : 0.1) });
  return lm;
}

// Rest, down, up: a smooth rep. t is seconds into the cycle.
export const repPhase = (t: number, seconds: number, depth = 1) => depth * (0.5 - 0.5 * Math.cos((2 * Math.PI * (t % seconds)) / seconds));
