// Counts reps from how far the body moves, compared with its own size, instead of from fixed joint angles.
// Fixed angles only work exactly side-on. These rules were chosen on real sets of 15 people and then
// checked on people who were not used for choosing (see "Exercise model" in the README).
import { angle, lean, LOST_AFTER, mid, MIN_VISIBILITY, EXERCISES, type ExerciseId, type Landmark, type Point, type Reading, type RepEvent } from './engine.ts';

export const JOINTS = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], toe: [31, 32] } as const;
type Joint = keyof typeof JOINTS;
type Body = (j: Joint, side: 0 | 1) => Point;
// value: one side of the body, high in the start position and low in the middle of a rep. Heights are in 60ths of the trunk.
// least: smaller movements are ignored. full: the smallest whole rep. Between the two, it is named but not counted.
// cue: said when a rep is too small. Without one, small movements are simply not counted.
// floor: below this the body is in the middle of a rep, also at the very start. A sit-up begins lying down and counts at the top.
// high: without the feet in view, the height of the shoulders in the picture is used instead.
// both: only works while both sides are seen.
// one: what is measured instead while only one side is seen, such as from the side, where the body hides the other arm.
// join: how two sides become one number. busy: the arm that moves more, for exercises done with one arm.
type Rule = { needs: Joint[]; value: (at: Body, side: 0 | 1, trunk: number) => number; join: 'mean' | 'min' | 'max' | 'busy'; least: number; full: number; lying?: boolean; overhead?: boolean; standing?: boolean; cue?: string; floor?: number; both?: boolean; high?: boolean; one?: { needs: Joint[]; value: Rule['value']; least: number } };
const drop = (from: Joint, to: Joint) => (at: Body, s: 0 | 1, trunk: number) => ((at(to, s).y - at(from, s).y) / trunk) * 60;
const rise = (from: Joint, to: Joint) => (at: Body, s: 0 | 1, trunk: number) => -drop(from, to)(at, s, trunk);
const apart = (a: Joint, b: Joint) => (at: Body, s: 0 | 1, trunk: number) => (Math.hypot(at(a, s).x - at(b, s).x, at(a, s).y - at(b, s).y) / trunk) * 60;
const near = (a: Joint, b: Joint) => (at: Body, s: 0 | 1, trunk: number) => -apart(a, b)(at, s, trunk);
// How far the left knee is ahead of the right one, along the body.
const stride = (at: Body, _: 0 | 1, trunk: number) => {
  const hip = mid(at('hip', 0), at('hip', 1)), top = mid(at('shoulder', 0), at('shoulder', 1)), x = top.x - hip.x, y = top.y - hip.y, l = at('knee', 0), r = at('knee', 1);
  return (((r.x - l.x) * x + (r.y - l.y) * y) / (Math.hypot(x, y) || 1) / trunk) * 60;
};
// How far a joint is from the hip in the direction of the shoulder.
const along = (j: Joint) => (at: Body, s: 0 | 1, trunk: number) => {
  const hip = at('hip', s), top = at('shoulder', s), p = at(j, s), x = top.x - hip.x, y = top.y - hip.y;
  return (((p.x - hip.x) * x + (p.y - hip.y) * y) / (Math.hypot(x, y) || 1) / trunk) * 60;
};
// Between the two hands. Also seen on machines, where the elbows stay at one height.
const spread = (at: Body, _: 0 | 1, trunk: number) => (Math.hypot(at('wrist', 0).x - at('wrist', 1).x, at('wrist', 0).y - at('wrist', 1).y) / trunk) * 60;
const plain = (needs: Joint[], value: Rule['value'], join: Rule['join'], least: number, more: Partial<Rule> = {}): Rule => ({ needs, value, join, least, full: least, ...more });
const ARMS: Joint[] = ['shoulder', 'elbow', 'hip'], HANDS: Joint[] = ['shoulder', 'wrist', 'hip'], LEGS: Joint[] = ['shoulder', 'hip', 'ankle'];

// Counted besides the six exercises with form rules.
export const MORE = ['situp', 'triceps', 'raise', 'jack', 'legPress', 'legCurl', 'legExtension', 'chestPress', 'pulldown', 'cableRow', 'deadlift', 'bench', 'bridge', 'calf', 'pullup', 'dip', 'pushdown', 'rearFly', 'frontRaise', 'fly', 'twist', 'climber',
  'deadBug', 'snowAngel', 'kneeLift', 'pullApart', 'deskPushup', 'chairSquat'] as const;
export type CountId = ExerciseId | (typeof MORE)[number];
export const RULES: Record<CountId, Rule> = {
  squat: { needs: ['shoulder', 'hip', 'ankle'], value: drop('shoulder', 'ankle'), join: 'mean', least: 10, full: 24, standing: true, high: true, cue: EXERCISES.squat.partialCue },
  pushup: { needs: ['shoulder', 'wrist', 'hip'], value: drop('shoulder', 'wrist'), join: 'mean', least: 7.5, full: 15, lying: true, cue: EXERCISES.pushup.partialCue },
  curl: { needs: ['shoulder', 'wrist', 'hip'], value: drop('shoulder', 'wrist'), join: 'min', least: 15, full: 30, standing: true, cue: EXERCISES.curl.partialCue },
  press: { needs: ['shoulder', 'elbow', 'wrist', 'hip'], value: (at, s) => -angle(at('shoulder', s), at('elbow', s), at('wrist', s)), join: 'mean', least: 15, full: 50, overhead: true, standing: true, cue: EXERCISES.press.partialCue },
  lunge: { needs: ['shoulder', 'hip', 'ankle'], value: drop('hip', 'ankle'), join: 'mean', least: 7.5, full: 25, standing: true, high: true, cue: EXERCISES.lunge.partialCue },
  row: { needs: ['shoulder', 'wrist', 'hip'], value: drop('shoulder', 'wrist'), join: 'busy', least: 7.5, full: 15, cue: EXERCISES.row.partialCue },
  // Chosen on real sets, then checked on people who were not used for choosing.
  situp: plain(['shoulder', 'hip'], drop('shoulder', 'hip'), 'mean', 20, { floor: 30 }),
  triceps: plain(HANDS, drop('shoulder', 'wrist'), 'mean', 12),
  raise: plain(ARMS, drop('shoulder', 'elbow'), 'max', 10, { full: 17, standing: true, cue: 'Lift your arms higher' }),
  jack: plain(ARMS, drop('shoulder', 'elbow'), 'max', 20, { standing: true }),
  // Chosen on 3D animations only. Not yet checked on real people, so the app asks if the number is right.
  legPress: plain(['hip', 'ankle'], apart('hip', 'ankle'), 'max', 14, { one: { needs: ['shoulder', 'hip', 'knee', 'ankle'], value: (at, s, trunk) => apart('shoulder', 'knee')(at, s, trunk) + apart('hip', 'ankle')(at, s, trunk) * 0.6, least: 10 } }),
  legCurl: plain(['shoulder', 'hip', 'knee', 'ankle'], (at, s) => angle(at('hip', s), at('knee', s), at('ankle', s)), 'mean', 22),
  legExtension: plain(LEGS, drop('shoulder', 'ankle'), 'mean', 14),
  chestPress: plain(ARMS, drop('shoulder', 'elbow'), 'mean', 10),
  pulldown: plain(ARMS, rise('shoulder', 'elbow'), 'mean', 14),
  cableRow: plain(HANDS, (at, s, trunk) => rise('shoulder', 'wrist')(at, s, trunk) + (Math.abs(at('shoulder', s).x - at('wrist', s).x) / trunk) * 18, 'max', 10), // from the side the hand moves level
  deadlift: plain(ARMS, rise('hip', 'elbow'), 'mean', 12),
  bench: plain(HANDS, rise('shoulder', 'wrist'), 'min', 20),
  bridge: plain(LEGS, rise('hip', 'ankle'), 'mean', 12),
  calf: plain(['shoulder', 'hip', 'knee', 'toe'], (at, s, trunk) => -(drop('shoulder', 'toe')(at, s, trunk) + drop('hip', 'toe')(at, s, trunk) + drop('knee', 'toe')(at, s, trunk)) / 3, 'mean', 5),
  pullup: plain(ARMS, rise('shoulder', 'elbow'), 'mean', 12),
  dip: plain([...ARMS, 'wrist'], (at, s, trunk) => drop('shoulder', 'wrist')(at, s, trunk) + apart('shoulder', 'elbow')(at, s, trunk) * 0.6, 'mean', 10),
  pushdown: plain(HANDS, rise('shoulder', 'wrist'), 'mean', 12),
  rearFly: plain([...ARMS, 'wrist'], (at, s, trunk) => apart('shoulder', 'wrist')(at, s, trunk) * 0.6 - spread(at, s, trunk) / 2, 'mean', 7, { both: true, one: { needs: HANDS, value: (at, s, trunk) => apart('hip', 'wrist')(at, s, trunk) + rise('shoulder', 'wrist')(at, s, trunk) * 0.6, least: 10 } }),
  frontRaise: plain(HANDS, drop('shoulder', 'wrist'), 'mean', 16),
  fly: plain([...ARMS, 'wrist'], (at, s, trunk) => rise('shoulder', 'wrist')(at, s, trunk) + apart('hip', 'elbow')(at, s, trunk) * 0.6, 'mean', 10, { both: true, one: { needs: [...ARMS, 'wrist'], value: (at, s, trunk) => rise('shoulder', 'wrist')(at, s, trunk) + apart('shoulder', 'elbow')(at, s, trunk) * 0.6 + apart('shoulder', 'wrist')(at, s, trunk) / 2, least: 7 } }),
  twist: plain(['shoulder', 'elbow', 'wrist', 'hip'], rise('elbow', 'wrist'), 'mean', 8),
  climber: plain(['shoulder', 'hip', 'knee'], stride, 'mean', 16, { both: true, one: { needs: ['shoulder', 'hip', 'knee'], value: apart('shoulder', 'knee'), least: 13 } }), // left and right together are one, and so is one leg going forward and back
  // Chosen on movements made from the app's own exercise steps. No real person did them yet.
  deadBug: plain(['shoulder', 'wrist', 'hip', 'knee'], near('knee', 'wrist'), 'mean', 22),
  snowAngel: plain(HANDS, (at, s, trunk) => drop('shoulder', 'wrist')(at, s, trunk) * 0.6 - along('wrist')(at, s, trunk), 'min', 13),
  kneeLift: plain(['shoulder', 'hip', 'knee'], drop('hip', 'knee'), 'min', 8),
  pullApart: plain(HANDS, (at, s, trunk) => -spread(at, s, trunk), 'mean', 14, { both: true, one: { needs: HANDS, value: (at, s, trunk) => apart('hip', 'wrist')(at, s, trunk) * 0.6 - apart('shoulder', 'wrist')(at, s, trunk), least: 7 } }),
  deskPushup: plain(HANDS, drop('shoulder', 'wrist'), 'mean', 14),
  chairSquat: { ...plain(LEGS, rise('shoulder', 'ankle'), 'mean', 14), high: true }, // starts and ends on the chair
};
const TIPS: Partial<Record<CountId, string>> = {
  snowAngel: 'Put the camera low and side-on, with head to knees in view.', deadBug: 'Put the camera low and side-on, with your whole body in view.', bridge: 'Put the camera low and side-on, with your whole body in view.', bench: 'Put the camera side-on, with your arms and hips in view.',
  pullApart: 'Face the camera, with your hands in view.', kneeLift: 'Face the camera or sit side-on, with your knees in view.', calf: 'Put the camera low, with your whole body and your toes in view.', deskPushup: 'Put the camera side-on, with your whole body in view.', chairSquat: 'Sit on the chair with your whole body in view.',
  legPress: 'Put the camera side-on, with your hips and feet in view.', legCurl: 'Put the camera side-on, with your whole body in view.', deadlift: 'Stand with your head to knees in view, facing the camera or side-on.', cableRow: 'Put the camera side-on or in front, with your hands in view.',
};
// The exercises in a workout that the camera can count.
export const COUNTED: Partial<Record<string, CountId>> = {
  'goblet-squat': 'squat', 'bodyweight-squat': 'squat', 'push-up': 'pushup', 'bicep-curl': 'curl', 'dumbbell-shoulder-press': 'press', 'reverse-lunge': 'lunge', 'dumbbell-row': 'row',
  'leg-press': 'legPress', 'leg-curl': 'legCurl', 'chest-press': 'chestPress', 'lat-pulldown': 'pulldown', 'cable-row': 'cableRow', 'band-row': 'cableRow', 'romanian-deadlift': 'deadlift', 'dumbbell-bench-press': 'bench', 'glute-bridge': 'bridge', 'calf-raise': 'calf',
  'reverse-snow-angel': 'snowAngel', 'dead-bug': 'deadBug', 'band-pull-apart': 'pullApart', 'chair-squat': 'chairSquat', 'desk-push-up': 'deskPushup', 'seated-knee-lift': 'kneeLift',
};
const isMain = (id: CountId): id is ExerciseId => id in EXERCISES;
export const tipFor = (id: CountId) => (isMain(id) ? EXERCISES[id].tip : TIPS[id] ?? 'Face the camera or stand side-on, with your upper body and hands in view.');
// Checked on real people. For the others the user is always asked if the number is right.
export const checked = (id: CountId) => isMain(id) || ['situp', 'triceps', 'raise', 'jack'].includes(id);
const WINDOW = 4, DOWN = 0.45, UP = 0.6, GAP = 0.5; // seconds, two shares of the movement, seconds
export const PART_NAMES: Record<Joint, string> = { shoulder: 'shoulders', elbow: 'elbows', wrist: 'hands', hip: 'hips', knee: 'knees', ankle: 'feet', toe: 'toes' };

export class RepCounter {
  private rule: Rule;
  private trunk = 0;
  private other: number | null = null; // since when the other way of measuring fits better
  private value: number[] | null = null; // left, right, and both joined
  private past: { t: number; v: number[] }[] = [];
  private down = false;
  private lowAt = 0;             // when the lowest point of this rep was
  private lowest = [0, 0, 0]; // since the start position was last left
  private top: number | null = null;    // when the start position was last left
  private counted = -Infinity;
  private last: number | null = null;
  private good: number | null = null;
  private feet = true; // counting with the feet in view

  private readonly pair: Rule;
  private readonly alone: Rule | null;
  constructor(id: CountId) { this.rule = this.pair = RULES[id]; const { one } = this.pair; this.alone = one ? { ...this.pair, both: false, needs: one.needs, value: one.value, least: one.least, full: one.least } : null; }

  // landmarks is null when nobody is in view. t is in seconds; aspect is width / height.
  update(landmarks: readonly Landmark[] | null, aspect: number, t: number): Reading {
    const dt = this.last === null ? 0 : Math.max(0, t - this.last);
    this.last = t;
    if (this.alone && landmarks) this.choose(landmarks, t);
    const rule = this.rule;
    const message = this.problem(landmarks, aspect);
    if (message || !landmarks) {
      if (this.good === null || t - this.good > LOST_AFTER) { this.value = null; this.past = []; this.down = false; this.top = null; }
      return { ready: false, message, progress: 0, events: [] };
    }
    this.good = t;
    const full = this.sides(landmarks, false).length > 0, feet = !rule.high || full;
    if (feet !== this.feet) { this.feet = feet; this.value = null; this.past = []; this.down = false; this.top = null; } // two different measures
    const at: Body = (j, s) => { const p = landmarks[JOINTS[j][s]]; return { x: p.x * aspect, y: p.y }; };
    const hip = mid(at('hip', 0), at('hip', 1)), shoulder = mid(at('shoulder', 0), at('shoulder', 1));
    // The trunk looks shorter when it leans to or from the camera, so its longest recent length is used.
    this.trunk = Math.max(Math.hypot(hip.x - shoulder.x, hip.y - shoulder.y), this.trunk * Math.exp(-dt / 60), 1e-3);
    const seen = this.sides(landmarks), [a, b] = [seen[0], seen[seen.length - 1]].map((s) => (feet ? rule.value(at, s, this.trunk) : (-at('shoulder', s).y / this.trunk) * 60)), raw = [a, b, rule.join === 'min' ? Math.min(a, b) : rule.join === 'max' ? Math.max(a, b) : (a + b) / 2];
    this.value = this.value?.map((v, i) => v + (raw[i] - v) * (1 - Math.exp(-dt / 0.1))) ?? raw;

    this.past.push({ t, v: this.value });
    while (this.past[0].t < t - WINDOW) this.past.shift();
    const span = (i: number) => { let low = Infinity, high = -Infinity; for (const { v } of this.past) { if (v[i] < low) low = v[i]; if (v[i] > high) high = v[i]; } return { i, low, range: high - low }; };
    const joined = span(2), one = rule.join === 'busy' ? [span(0), span(1)].sort((x, y) => y.range - x.range)[0] : joined;
    const { i, low, range } = one.range > joined.range * 1.6 ? one : joined; // one arm moves, the other one rests
    this.lowest = this.lowest.map((v, k) => Math.min(v, this.value![k]));
    if (this.lowest[i] === this.value[i]) this.lowAt = t;
    const events: RepEvent[] = [], share = range > 0 ? (this.value[i] - low) / range : 1;
    if (this.top === null) this.leave(t);
    if (range < rule.least) { this.down = rule.floor !== undefined && this.value[2] < rule.floor; if (!this.down) this.leave(t); return { ready: true, message: null, progress: 0, events, guessed: !full }; }
    if (share > 0.85 && !this.down) this.leave(t);
    // Putting the weights down also straightens the arms, so a press only counts with the hands above the shoulders.
    if (share < DOWN) this.down = !rule.overhead || at('wrist', 0).y + at('wrist', 1).y < 2 * shoulder.y;
    else if (this.down && share > UP && (rule.floor === undefined || this.value[2] > rule.floor)) {
      this.down = false;
      if (t - this.counted >= GAP) {
        this.counted = t;
        const size = (low + range - this.lowest[i]) / rule.full;
        if (size >= 1) events.push({ type: 'rep', clean: true, faults: [], size, seconds: this.lowAt - this.top! + (t - this.lowAt) / UP }); // the way back is not finished yet
        else if (rule.cue) events.push({ type: 'partial', cue: rule.cue });
      }
      this.leave(t);
    }
    return { ready: true, message: null, progress: Math.min(1, Math.max(0, 1 - share)), events, guessed: !full };
  }

  // One side or two. Changes only after half a second, so a flickering arm does not start the measuring again.
  private choose(landmarks: readonly Landmark[], t: number) {
    const two = this.pair.needs.every((j) => JOINTS[j].every((i) => this.follows(j, landmarks[i]))), want = two ? this.pair : this.alone!;
    if (want === this.rule) { this.other = null; return; }
    this.other ??= t;
    if (t - this.other < 0.5 && this.value) return;
    this.rule = want; this.other = null; this.value = null; this.past = []; this.down = false; this.top = null;
  }
  private leave(t: number) { this.top = t; this.lowest = [...this.value!]; }
  private sees(p: Landmark) { return p.visibility >= MIN_VISIBILITY && p.x > -0.03 && p.x < 1.03 && p.y > -0.03 && p.y < 1.03; }
  // Below the edge of the picture. The body tracker still says about where it is, which is good enough for hips and arms.
  private below(p: Landmark) { return p.y > 0.95 && p.y < 1.8 && p.x > -0.1 && p.x < 1.1; }
  private follows(j: Joint, p: Landmark) { return this.sees(p) || ((j === 'hip' || j === 'elbow' || j === 'wrist') && this.below(p)); }
  // Both sides when both are seen, otherwise the one that is. loose: also with parts below the picture.
  private sides(landmarks: readonly Landmark[], loose = true): (0 | 1)[] {
    const needs = loose && this.rule.high ? (['shoulder', 'hip'] as const) : this.rule.needs;
    const seen = ([0, 1] as const).filter((s) => needs.every((j) => (loose ? this.follows(j, landmarks[JOINTS[j][s]]) : this.sees(landmarks[JOINTS[j][s]]))));
    return this.rule.both && seen.length < 2 ? [] : seen;
  }
  private problem(landmarks: readonly Landmark[] | null, aspect: number): string | null {
    if (!landmarks) return 'Step into view of the camera';
    if (!this.sides(landmarks).length) {
      const hidden = this.rule.needs.filter((j) => (this.rule.both ? !JOINTS[j].every((i) => this.follows(j, landmarks[i])) : !JOINTS[j].some((i) => this.follows(j, landmarks[i]))));
      return `I can't see your ${hidden.length ? hidden.map((j) => PART_NAMES[j]).join(', ') : 'whole body'}. Move back or turn the camera.`;
    }
    const at = (j: Joint) => { const [a, b] = JOINTS[j].map((i) => ({ x: landmarks[i].x * aspect, y: landmarks[i].y })); return mid(a, b); };
    const tilt = lean(at('hip'), at('shoulder'));
    if (this.rule.lying) return tilt < (this.value === null ? 45 : 20) ? 'Get into a push-up position' : null;
    return this.rule.standing && tilt > 75 ? 'Stand up to begin' : null;
  }
}
