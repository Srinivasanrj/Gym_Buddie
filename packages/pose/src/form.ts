// Notices wrong form in a squat and names the mistake. Runs on the device, from the same body points as the counting.
// The first good reps of a set show how this person moves from this camera angle. Later reps are compared with them, because
// fixed limits called most good squats wrong. See docs/FORM_ALGORITHM.md for how it was tested.
import { LOST_AFTER, type Landmark } from './engine.ts';
import { FORM_MODEL } from './formModel.ts';

export type FormFault = 'CHEST_DROPPING' | 'SHALLOW_SQUAT' | 'KNEES_INSIDE' | 'KNEES_FORWARD' | 'LIFTED_HEELS' | 'TORSO_TO_SIDE' | 'HIPS_SAGGING' | 'HIPS_HIGH';
export type FormView = 'front' | 'diag' | 'side';
// Each mistake has one weight for every measurement. Above 0 it is called a mistake.
export type FormModel = { cuts: [number, number]; views: Record<FormView, { fault: FormFault; weights: number[]; bias: number }[]> };
export const FORM_CUES: Record<FormFault, string> = {
  CHEST_DROPPING: 'Keep your chest up', SHALLOW_SQUAT: 'Go a little deeper', KNEES_INSIDE: 'Push your knees out', KNEES_FORWARD: 'Sit back into your hips', LIFTED_HEELS: 'Keep your heels down', TORSO_TO_SIDE: 'Stay centred, do not lean to one side',
  HIPS_SAGGING: 'Lift your hips and tighten your core', HIPS_HIGH: 'Lower your hips into a straight line',
};
export const FORM_FIXED = 'Yes! That is the one.';
export const FORM_PHRASES: string[] = [...Object.values(FORM_CUES).map((c) => `${c}.`), FORM_FIXED];

type P = { x: number; y: number };
type Frame = { t: number; p: P[]; high: number };
export type FormRep = { from: number; to: number; features: number[]; width: number };
const DEG = 180 / Math.PI, NEEDS = [[11, 12], [23, 24], [25, 26], [27, 28]];
const len = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y), mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const bend = (a: P, b: P, c: P) => { const x = a.x - b.x, y = a.y - b.y, u = c.x - b.x, v = c.y - b.y; return Math.abs(Math.atan2(x * v - y * u, x * u + y * v)) * DEG; };
export function percentile(list: readonly number[], share: number): number {
  const s = [...list].sort((a, b) => a - b), at = (s.length - 1) * share, low = Math.floor(at);
  return s[low] + ((s[low + 1] ?? s[low]) - s[low]) * (at - low);
}

// What is measured in every picture. All lengths are in trunk lengths, so distance and height do not matter.
function measures(p: P[], trunk: number): number[] {
  const sh = mid(p[11], p[12]), hip = mid(p[23], p[24]), knees = len(p[25], p[26]), ankles = len(p[27], p[28]) + 1e-9, shin = (k: number, a: number) => Math.atan2(Math.abs(p[k].x - p[a].x), p[a].y - p[k].y) * DEG;
  const left = shin(25, 27), right = shin(26, 28), toeL = Math.abs(p[25].x - p[31].x) / trunk, toeR = Math.abs(p[26].x - p[32].x) / trunk;
  return [
    (bend(p[23], p[25], p[27]) + bend(p[24], p[26], p[28])) / 2, Math.atan2(Math.abs(sh.x - hip.x), hip.y - sh.y) * DEG, Math.atan2(p[11].y - p[12].y, len(p[11], p[12])) * DEG,
    knees / ankles, knees / trunk, ankles / trunk, len(p[23], p[24]) / trunk, (p[29].y - p[31].y + p[30].y - p[32].y) / 2 / trunk,
    (left + right) / 2, left - right, (toeL + toeR) / 2, toeL - toeR, (sh.x - hip.x) / trunk, (hip.y - (p[25].y + p[26].y) / 2) / trunk, len(p[11], p[12]) / trunk,
  ];
}

// Finds each squat from how far the shoulders come down, which looks alike from every side.
export class RepWatcher {
  private frames: Frame[] = []; private value: number | null = null; private last: number | null = null; private good = -Infinity;
  private down: number | null = null; private deepest = 0;
  frame(landmarks: readonly Landmark[] | null, aspect: number, t: number): FormRep | null {
    const dt = this.last === null ? 0 : t - this.last;
    if (dt < 0) return null;
    this.last = t;
    const seen = landmarks && NEEDS.every((pair) => pair.some((i) => landmarks[i].visibility >= 0.5));
    if (!seen) { if (t - this.good > LOST_AFTER) this.reset(); return null; }
    this.good = t;
    const p = landmarks.map((l) => ({ x: l.x * aspect, y: l.y })), raw = mid(p[27], p[28]).y - mid(p[11], p[12]).y;
    this.value = this.value === null ? raw : this.value + (raw - this.value) * (1 - Math.exp(-dt / 0.08));
    this.frames.push({ t, p, high: this.value });
    while (this.frames[0].t < t - 12) this.frames.shift();
    const recent = this.frames.filter((f) => f.t > (this.down ?? t) - 3), tall = percentile(recent.map((f) => f.high), 0.9), drop = 1 - this.value / tall;
    if (this.down === null) { if (drop > 0.07) { this.down = t; this.deepest = drop; } return null; }
    this.deepest = Math.max(this.deepest, drop);
    if (t - this.down > 9) { this.down = null; return null; }
    if (drop > Math.max(0.02, this.deepest * 0.05)) return null; // nearly upright again
    const from = this.down - 0.35, long = t - this.down, deep = this.deepest;
    this.down = null;
    return deep < 0.1 || long < 0.5 ? null : this.sum(this.frames.filter((f) => f.t >= from), from, t);
  }
  private reset() { this.frames = []; this.value = null; this.down = null; }
  private sum(frames: Frame[], from: number, to: number): FormRep | null {
    if (frames.length < 8) return null;
    const trunk = percentile(frames.map(({ p }) => len(mid(p[11], p[12]), mid(p[23], p[24]))), 0.5) + 1e-9, all = frames.map((f) => measures(f.p, trunk));
    const edge = Math.max(2, Math.floor(frames.length / 10)), low = frames.map((f, i) => [f.high, i]).sort((a, b) => a[0] - b[0]).slice(0, Math.max(3, Math.floor(frames.length / 5))).map(([, i]) => i);
    const features = all[0].flatMap((_, k) => {
      const m = all.map((a) => a[k]), start = percentile([...m.slice(0, edge), ...m.slice(-edge)], 0.5), bottom = percentile(low.map((i) => m[i]), 0.5);
      return [start, bottom, bottom - start, percentile(m, 0.05), percentile(m, 0.95)];
    });
    return { from, to, features, width: features[70] }; // 70: how wide the shoulders look when standing, which shows the camera angle
  }
}

export const viewOf = (width: number, [side, front]: readonly [number, number]): FormView => (width < side ? 'side' : width > front ? 'front' : 'diag');
export const LEARN = 2; // reps that show how this person squats
const LEAN = 6, LEAN_MORE = 11; // which measurement is the lean at the bottom, and how many degrees more than usual is too far. No good rep in the test recordings went past 10.3
const TURNED = 0.25, ALIKE = 0.12; // the shoulders look this much wider or narrower, alike in two reps in a row: the user or the camera has turned. One odd rep is more likely a mistake
export type FormNews = { rep: FormRep; learned: number; fault: FormFault | null; say: string | null };

// Decides what is said about a mistake.
export class Nudge {
  private told: FormFault | null = null; private quiet = 0; private before: FormFault | null = null;
  // Only a mistake in two reps in a row is spoken about: one odd rep is often a mistake of the camera.
  // One short cue. The same one is not repeated on the very next rep, so there is time to fix it.
  next(fault: FormFault | null): string | null {
    const again = !!this.before;
    this.before = fault;
    this.quiet++;
    if (fault && again && (fault !== this.told || this.quiet > 1)) { this.told = fault; this.quiet = 0; return `${FORM_CUES[fault]}.`; }
    if (!fault && !again && this.told) { this.told = null; return FORM_FIXED; }
    return null;
  }
  reset() { this.told = null; }
}

export class FormCoach {
  readonly faults: (FormFault | null)[] = []; // one for each rep that was judged
  private readonly watch = new RepWatcher(); private readonly model: FormModel;
  private own: FormRep[] = []; private odd: FormRep | null = null; private readonly nudge = new Nudge();
  constructor(model: FormModel = FORM_MODEL) { this.model = model; }

  frame(landmarks: readonly Landmark[] | null, aspect: number, t: number): FormNews | null {
    const rep = this.watch.frame(landmarks, aspect, t);
    return rep && this.judge(rep);
  }
  judge(rep: FormRep): FormNews {
    // Another camera angle needs new reps to compare with.
    const turned = this.own.length === LEARN && Math.abs(rep.width - (this.own[0].width + this.own[1].width) / 2) > TURNED, before = this.odd;
    this.odd = turned ? rep : null;
    if (turned && before && Math.abs(rep.width - before.width) < ALIKE) { this.own = [before]; this.odd = null; this.nudge.reset(); }
    if (this.own.length < LEARN) { this.own.push(rep); return { rep, learned: this.own.length, fault: null, say: null }; }
    const usual = rep.features.map((_, k) => this.own.reduce((n, r) => n + r.features[k], 0) / this.own.length);
    let fault: FormFault | null = null, most = 0;
    for (const d of this.model.views[viewOf(this.own[0].width, this.model.cuts)]) {
      const over = d.weights.reduce((n, w, k) => n + w * (rep.features[k] - usual[k]), d.bias);
      if (over > most) { most = over; fault = d.fault; }
    }
    // The training recordings have no example of this one, so it is a plain rule. From the front it cannot be seen.
    if (viewOf(this.own[0].width, this.model.cuts) !== 'front' && rep.features[LEAN] - usual[LEAN] > LEAN_MORE) fault = 'CHEST_DROPPING';
    this.faults.push(fault);
    return { rep, learned: LEARN, fault, say: this.nudge.next(fault) };
  }
}

// For the report after the workout. null when no rep was judged.
export function formLine(all: readonly (FormFault | null)[]): string | null {
  const faults = all.map((f, i) => (all[i - 1] || all[i + 1] ? f : null)); // a single odd rep is let go here too
  if (!faults.length) return null;
  const count = new Map<FormFault, number>();
  for (const f of faults) if (f) count.set(f, (count.get(f) ?? 0) + 1);
  const [top] = [...count].sort((a, b) => b[1] - a[1]), good = faults.filter((f) => !f).length;
  return `Form: ${good} of ${faults.length} checked reps looked good.${top ? ` Work on this: ${FORM_CUES[top[0]].toLowerCase()}.` : ''}`;
}
