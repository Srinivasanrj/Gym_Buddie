// Form checking and rep counting. No React Native APIs, so it can be tested in Node.
// Input: the 33 MediaPipe pose landmarks for each camera frame.

export type Point = { x: number; y: number };
export type Landmark = Point & { visibility: number };
export type ExerciseId = 'squat' | 'pushup' | 'curl' | 'press' | 'lunge' | 'row';
type Side = 'left' | 'right';
export type Joint = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle';
type Body = Record<Joint, Point>;
// l and r are the person's left and right; s is the side being measured.
export type Pose = { l: Body; r: Body; s: Body };
// A fault is a measurement above its limit. slack is the most a personal limit may add.
type Fault = { id: string; cue: string; value: (pose: Pose) => number; limit: number; slack: number };
export type Exercise = {
  name: string;
  view: 'side' | 'front';
  bothSides?: boolean;
  anyView?: boolean; // counted right from the front as well as from the side
  joints: Joint[];
  tip: string;
  rest: number;
  target: number;
  minSeconds: number;
  partialCue: string;
  measure: (pose: Pose) => number;
  setup: (pose: Pose) => string | null;
  faults: Fault[];
};
export type RepEvent =
  | { type: 'fault'; id: string; cue: string }
  | { type: 'partial'; cue: string }
  | { type: 'rep'; clean: boolean; faults: string[]; seconds: number };
export type Reading = { ready: boolean; message: string | null; progress: number; events: RepEvent[] };

// One person's limits for one exercise. They only ever relax the standard, and only so far.
export type Profile = {
  rest: number;
  target: number;
  limits: Record<string, number>;
  fastest: number;                  // seconds; quicker reps are called rushed
  measuredAt: number | null;        // when personal setup was done
  reports: Record<string, number>;  // how often each judgement was marked wrong
};

const SIDES: Record<Side, Record<Joint, number>> = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
};
const DEG = 180 / Math.PI;

export function angle(a: Point, b: Point, c: Point) {
  const x1 = a.x - b.x, y1 = a.y - b.y, x2 = c.x - b.x, y2 = c.y - b.y;
  return Math.abs(Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2)) * DEG;
}
// Degrees away from vertical of the line from `low` to `high`.
export const lean = (low: Point, high: Point) => Math.abs(Math.atan2(high.x - low.x, low.y - high.y)) * DEG;
export const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const elbowAngle = (s: Body) => angle(s.shoulder, s.elbow, s.wrist);
const kneeAngle = (s: Body) => angle(s.hip, s.knee, s.ankle);
const torsoLean = (s: Body) => lean(s.hip, s.shoulder);

// rest/target: joint angle at the start and at the full depth of a rep.
// setup: returns a message when the person is not in position yet.
// faults: measured on every frame while a rep is in progress.
export const EXERCISES: Record<ExerciseId, Exercise> = {
  squat: {
    name: 'Squat', view: 'side', anyView: true, joints: ['shoulder', 'hip', 'knee', 'ankle'],
    tip: 'Stand with your whole body in view, facing the camera or side-on.',
    rest: 165, target: 100, minSeconds: 1.2, partialCue: 'Go lower on the next one',
    measure: ({ s }) => kneeAngle(s),
    setup: ({ s }) => (torsoLean(s) > 75 ? 'Stand up to begin' : null),
    faults: [{ id: 'chest', cue: 'Lift your chest', value: ({ s }) => torsoLean(s), limit: 50, slack: 8 }],
  },
  pushup: {
    name: 'Push-up', view: 'side', joints: ['shoulder', 'elbow', 'wrist', 'hip', 'ankle'],
    tip: 'Put the camera low and side-on, with head to feet in view.',
    rest: 155, target: 95, minSeconds: 1, partialCue: 'Bring your chest closer to the floor',
    measure: ({ s }) => elbowAngle(s),
    setup: ({ s }) => (torsoLean(s) < 45 ? 'Get into a push-up position' : null),
    faults: [
      { id: 'sag', cue: 'Lift your hips and tighten your core', value: ({ s }) => hipBend(s), limit: 23, slack: 5 },
      { id: 'pike', cue: 'Lower your hips into a straight line', value: ({ s }) => -hipBend(s), limit: 23, slack: 5 },
    ],
  },
  curl: {
    name: 'Bicep curl', view: 'side', anyView: true, joints: ['shoulder', 'elbow', 'wrist', 'hip'],
    tip: 'Stand facing the camera or side-on, with your hands in view.',
    rest: 150, target: 60, minSeconds: 1.2, partialCue: 'Curl all the way up',
    measure: ({ s }) => elbowAngle(s),
    setup: ({ s }) => (torsoLean(s) > 45 ? 'Stand up tall to begin' : null),
    faults: [
      { id: 'elbow', cue: 'Keep your elbow by your side', value: ({ s }) => angle(s.hip, s.shoulder, s.elbow), limit: 35, slack: 8 },
      { id: 'swing', cue: 'Stop swinging your body', value: ({ s }) => torsoLean(s), limit: 18, slack: 4 },
    ],
  },
  press: {
    name: 'Shoulder press', view: 'front', joints: ['shoulder', 'elbow', 'wrist', 'hip'],
    tip: 'Face the camera and leave space above your head.',
    rest: 95, target: 155, minSeconds: 1.2, partialCue: 'Press all the way up',
    measure: ({ l, r }) => (elbowAngle(l) + elbowAngle(r)) / 2,
    setup: ({ l, r }) => (l.wrist.y > l.shoulder.y || r.wrist.y > r.shoulder.y ? 'Bring the weights up to your shoulders' : null),
    faults: [
      { id: 'uneven', cue: 'Press both arms evenly', value: ({ l, r }) => Math.abs(elbowAngle(l) - elbowAngle(r)), limit: 28, slack: 6 },
      { id: 'tilt', cue: 'Stay upright, do not lean to one side', value: ({ l, r }) => lean(mid(l.hip, r.hip), mid(l.shoulder, r.shoulder)), limit: 12, slack: 3 },
    ],
  },
  lunge: {
    name: 'Lunge', view: 'side', anyView: true, joints: ['shoulder', 'hip', 'knee', 'ankle'],
    tip: 'Stand with your whole body in view and room to step.',
    rest: 160, target: 110, minSeconds: 1.2, partialCue: 'Drop your back knee lower',
    measure: ({ l, r }) => (kneeAngle(l) + kneeAngle(r)) / 2,
    setup: ({ s }) => (torsoLean(s) > 60 ? 'Stand up to begin' : null),
    faults: [{ id: 'torso', cue: 'Keep your upper body upright', value: ({ s }) => torsoLean(s), limit: 28, slack: 6 }],
  },
  row: {
    name: 'Dumbbell row', view: 'side', anyView: true, joints: ['shoulder', 'elbow', 'wrist', 'hip'],
    tip: 'Lean forward with your arms hanging, and keep your hands in view.',
    rest: 150, target: 95, minSeconds: 1, partialCue: 'Pull your elbow higher',
    measure: ({ s }) => elbowAngle(s),
    setup: () => null,
    faults: [],
  },
};

// Degrees the body is bent at the hips: positive when they sag, negative when they are too high.
function hipBend(s: Body) {
  const t = (s.hip.x - s.ankle.x) / (s.shoulder.x - s.ankle.x || 1e-6);
  const below = s.hip.y - (s.ankle.y + t * (s.shoulder.y - s.ankle.y));
  return Math.sign(below) * (180 - angle(s.shoulder, s.hip, s.ankle));
}

// The exercises in a workout that the camera can count.
export const COUNTED: Partial<Record<string, ExerciseId>> = { 'goblet-squat': 'squat', 'bodyweight-squat': 'squat', 'push-up': 'pushup', 'bicep-curl': 'curl', 'dumbbell-shoulder-press': 'press', 'reverse-lunge': 'lunge', 'dumbbell-row': 'row' };

const REST_SLACK = 0.2, TARGET_SLACK = 0.3; // as a share of the standard movement
const FASTEST_SLACK = 0.3;                  // seconds

export function standardProfile(id: ExerciseId): Profile {
  const ex = EXERCISES[id];
  return {
    rest: ex.rest, target: ex.target, fastest: ex.minSeconds * 0.7, measuredAt: null, reports: {},
    limits: Object.fromEntries(ex.faults.map((f) => [f.id, f.limit])),
  };
}

// Keeps every limit between the standard and the loosest value allowed.
export function bounded(id: ExerciseId, p: Profile): Profile {
  const ex = EXERCISES[id], std = standardProfile(id);
  const range = ex.target - ex.rest; // signed: the direction the joint moves
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(a, b), Math.max(Math.min(a, b), v));
  return {
    ...p,
    rest: clamp(p.rest, std.rest, std.rest + range * REST_SLACK),
    target: clamp(p.target, std.target, std.target - range * TARGET_SLACK),
    fastest: clamp(p.fastest, std.fastest, std.fastest - FASTEST_SLACK),
    limits: Object.fromEntries(ex.faults.map((f) => [f.id, clamp(p.limits[f.id] ?? f.limit, f.limit, f.limit + f.slack)])),
  };
}

const FAST = { id: 'fast', cue: 'Slow down and control the movement' };
const FAULT_HOLD = 0.2;   // seconds a fault must last, so one noisy frame is ignored
export const LOST_AFTER = 0.7;   // seconds without a usable pose before a rep is dropped
export const MIN_VISIBILITY = 0.5;

export const smooth = (old: number | null, raw: number, dt: number) => (old === null ? raw : old + (raw - old) * (1 - Math.exp(-dt / 0.06)));

export class FormTracker {
  profile: Profile;
  private readonly ex: Exercise;
  private readonly reader: PoseReader;
  private value: number | null = null;
  private faultValues: Record<string, number> = {};
  private rep: { start: number; peak: number; held: Record<string, number>; faults: string[] } | null = null;
  private atStart = false; // seen in the start position, so standing up from a crouch is not a rep
  private last: number | null = null;
  private lastGood: number | null = null;

  constructor(id: ExerciseId, profile: Profile = standardProfile(id)) {
    this.profile = profile;
    this.ex = EXERCISES[id];
    this.reader = new PoseReader(id);
  }

  // landmarks is null when nobody is in view. t is in seconds; aspect is width / height.
  update(landmarks: readonly Landmark[] | null, aspect: number, t: number): Reading {
    const dt = this.last === null ? 0 : Math.max(0, t - this.last);
    this.last = t;
    const { pose, message } = this.reader.read(landmarks, aspect, this.rep !== null);
    if (!pose) {
      if (this.lastGood === null || t - this.lastGood > LOST_AFTER) { this.rep = null; this.value = null; this.faultValues = {}; this.atStart = false; }
      return { ready: false, message: message ?? null, progress: 0, events: [] };
    }
    this.lastGood = t;

    this.value = smooth(this.value, this.ex.measure(pose), dt);
    // Smoothed, so one shaky frame neither causes nor hides a mistake.
    for (const f of this.ex.faults) this.faultValues[f.id] = smooth(this.faultValues[f.id] ?? null, f.value(pose), dt);
    const { rest, target, limits, fastest } = this.profile;
    const progress = (rest - this.value) / (rest - target);
    const events: RepEvent[] = [];

    if (progress < 0.2) this.atStart = true;
    if (!this.rep && this.atStart && progress > 0.3) this.rep = { start: t, peak: progress, held: {}, faults: [] };
    if (this.rep) {
      const rep = this.rep;
      rep.peak = Math.max(rep.peak, progress);
      for (const f of this.ex.faults) {
        rep.held[f.id] = this.faultValues[f.id] > (limits[f.id] ?? f.limit) ? (rep.held[f.id] || 0) + dt : 0;
        if (rep.held[f.id] >= FAULT_HOLD && !rep.faults.includes(f.id)) {
          rep.faults.push(f.id);
          events.push({ type: 'fault', id: f.id, cue: f.cue });
        }
      }
      if (progress < 0.2) {
        this.rep = null;
        if (rep.peak >= 0.9) {
          if (t - rep.start < fastest) {
            rep.faults.push(FAST.id);
            events.push({ type: 'fault', ...FAST });
          }
          events.push({ type: 'rep', clean: rep.faults.length === 0, faults: rep.faults, seconds: t - rep.start });
        } else if (rep.peak >= 0.5) {
          events.push({ type: 'partial', cue: this.ex.partialCue });
        }
      }
    }
    return { ready: true, message: null, progress: Math.min(1, Math.max(0, progress)), events };
  }

}

// Turns landmarks into the pose an exercise needs, or a message saying what is missing.
export class PoseReader {
  private readonly ex: Exercise;
  private side: Side | null = null;

  constructor(id: ExerciseId) {
    this.ex = EXERCISES[id];
  }

  // locked: stay with the current side, because a rep is in progress.
  read(landmarks: readonly Landmark[] | null, aspect: number, locked = false): { pose?: Pose; message?: string } {
    if (!landmarks) return { message: 'Step into view of the camera' };
    const pick = (side: Side) => {
      const out = {} as Body;
      let vis = 1;
      for (const j of this.ex.joints) {
        const p = landmarks[SIDES[side][j]];
        out[j] = { x: p.x * aspect, y: p.y };
        const inFrame = p.x > -0.03 && p.x < 1.03 && p.y > -0.03 && p.y < 1.03;
        vis = Math.min(vis, inFrame ? p.visibility : 0);
      }
      return { out, vis };
    };
    const L = pick('left'), R = pick('right');
    // Stay with one side unless the other is clearly easier to see.
    if (!this.side) this.side = L.vis >= R.vis ? 'left' : 'right';
    else if (!locked) {
      const [cur, other] = this.side === 'left' ? [L.vis, R.vis] : [R.vis, L.vis];
      if (other > cur + 0.2) this.side = this.side === 'left' ? 'right' : 'left';
    }
    const needBoth = this.ex.view === 'front' || this.ex.bothSides;
    const vis = needBoth ? Math.min(L.vis, R.vis) : this.side === 'left' ? L.vis : R.vis;
    if (vis < MIN_VISIBILITY) {
      const seen = (side: Side, j: Joint) => { const p = landmarks[SIDES[side][j]]; return p.visibility >= MIN_VISIBILITY && p.x > -0.03 && p.x < 1.03 && p.y > -0.03 && p.y < 1.03; };
      const hidden = this.ex.joints.filter((j) => (needBoth ? !seen('left', j) || !seen('right', j) : !seen(this.side!, j)));
      return { message: `I can't see your ${hidden.map((j) => PARTS[j]).join(', ')}. Move back or turn the camera.` };
    }
    const pose: Pose = { l: L.out, r: R.out, s: this.side === 'left' ? L.out : R.out };
    const message = this.ex.setup(pose);
    return message ? { message } : { pose };
  }
}

const PARTS: Record<Joint, string> = { shoulder: 'shoulders', elbow: 'elbows', wrist: 'hands', hip: 'hips', knee: 'knees', ankle: 'feet' };

export function cueFor(exerciseId: ExerciseId, faultId: string): string {
  if (faultId === FAST.id) return FAST.cue;
  if (faultId === 'partial') return EXERCISES[exerciseId].partialCue;
  return EXERCISES[exerciseId].faults.find((f) => f.id === faultId)?.cue ?? '';
}
