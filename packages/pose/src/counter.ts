// Counts reps from how far the body moves, compared with its own size, instead of from fixed joint angles.
// Fixed angles only work exactly side-on. These rules were chosen on real sets of 15 people and then
// checked on people who were not used for choosing (see "Exercise model" in the README).
import { angle, lean, LOST_AFTER, mid, MIN_VISIBILITY, EXERCISES, type ExerciseId, type Landmark, type Point, type Reading, type RepEvent } from './engine.ts';

const JOINTS = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] } as const;
type Joint = keyof typeof JOINTS;
type Body = (j: Joint, side: 0 | 1) => Point;
// value: one side of the body, high in the start position and low in the middle of a rep. Heights are in 60ths of the trunk.
// least: smaller movements are ignored. full: the smallest whole rep. Between the two, it is named but not counted.
// join: how two sides become one number. busy: the arm that moves more, for exercises done with one arm.
type Rule = { needs: Joint[]; value: (at: Body, side: 0 | 1, trunk: number) => number; join: 'mean' | 'min' | 'busy'; least: number; full: number; lying?: boolean; overhead?: boolean };
const drop = (from: Joint, to: Joint) => (at: Body, s: 0 | 1, trunk: number) => ((at(to, s).y - at(from, s).y) / trunk) * 60;
export const RULES: Record<ExerciseId, Rule> = {
  squat: { needs: ['shoulder', 'hip', 'ankle'], value: drop('shoulder', 'ankle'), join: 'mean', least: 10, full: 30 },
  pushup: { needs: ['shoulder', 'wrist', 'hip'], value: drop('shoulder', 'wrist'), join: 'mean', least: 7.5, full: 15, lying: true },
  curl: { needs: ['shoulder', 'wrist', 'hip'], value: drop('shoulder', 'wrist'), join: 'min', least: 15, full: 30 },
  press: { needs: ['shoulder', 'elbow', 'wrist', 'hip'], value: (at, s) => -angle(at('shoulder', s), at('elbow', s), at('wrist', s)), join: 'mean', least: 15, full: 50, overhead: true },
  lunge: { needs: ['shoulder', 'hip', 'ankle'], value: drop('hip', 'ankle'), join: 'mean', least: 7.5, full: 25 },
  row: { needs: ['shoulder', 'wrist', 'hip'], value: drop('shoulder', 'wrist'), join: 'busy', least: 7.5, full: 15 },
};
const WINDOW = 4, DOWN = 0.45, UP = 0.6, GAP = 0.5; // seconds, two shares of the movement, seconds
const NAMES: Record<Joint, string> = { shoulder: 'shoulders', elbow: 'elbows', wrist: 'hands', hip: 'hips', knee: 'knees', ankle: 'feet' };

export class RepCounter {
  private readonly id: ExerciseId;
  private trunk = 0;
  private value: number[] | null = null; // left, right, and both joined
  private past: { t: number; v: number[] }[] = [];
  private down = false;
  private lowAt = 0;             // when the lowest point of this rep was
  private lowest = [0, 0, 0]; // since the start position was last left
  private top: number | null = null;    // when the start position was last left
  private counted = -Infinity;
  private last: number | null = null;
  private good: number | null = null;

  constructor(id: ExerciseId) { this.id = id; }

  // landmarks is null when nobody is in view. t is in seconds; aspect is width / height.
  update(landmarks: readonly Landmark[] | null, aspect: number, t: number): Reading {
    const dt = this.last === null ? 0 : Math.max(0, t - this.last), rule = RULES[this.id];
    this.last = t;
    const message = this.problem(landmarks, aspect);
    if (message || !landmarks) {
      if (this.good === null || t - this.good > LOST_AFTER) { this.value = null; this.past = []; this.down = false; this.top = null; }
      return { ready: false, message, progress: 0, events: [] };
    }
    this.good = t;
    const at: Body = (j, s) => { const p = landmarks[JOINTS[j][s]]; return { x: p.x * aspect, y: p.y }; };
    const hip = mid(at('hip', 0), at('hip', 1)), shoulder = mid(at('shoulder', 0), at('shoulder', 1));
    // The trunk looks shorter when it leans to or from the camera, so its longest recent length is used.
    this.trunk = Math.max(Math.hypot(hip.x - shoulder.x, hip.y - shoulder.y), this.trunk * Math.exp(-dt / 60), 1e-3);
    const seen = this.sides(landmarks), [a, b] = [seen[0], seen[seen.length - 1]].map((s) => rule.value(at, s, this.trunk)), raw = [a, b, rule.join === 'min' ? Math.min(a, b) : (a + b) / 2];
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
    if (range < rule.least) { this.down = false; this.leave(t); return { ready: true, message: null, progress: 0, events }; }
    if (share > 0.85 && !this.down) this.leave(t);
    // Putting the weights down also straightens the arms, so a press only counts with the hands above the shoulders.
    if (share < DOWN) this.down = !rule.overhead || at('wrist', 0).y + at('wrist', 1).y < 2 * shoulder.y;
    else if (this.down && share > UP) {
      this.down = false;
      if (t - this.counted >= GAP) {
        this.counted = t;
        if (low + range - this.lowest[i] >= rule.full) events.push({ type: 'rep', clean: true, faults: [], seconds: this.lowAt - this.top! + (t - this.lowAt) / UP }); // the way back is not finished yet
        else events.push({ type: 'partial', cue: EXERCISES[this.id].partialCue });
      }
      this.leave(t);
    }
    return { ready: true, message: null, progress: Math.min(1, Math.max(0, 1 - share)), events };
  }

  private leave(t: number) { this.top = t; this.lowest = [...this.value!]; }
  private sees(p: Landmark) { return p.visibility >= MIN_VISIBILITY && p.x > -0.03 && p.x < 1.03 && p.y > -0.03 && p.y < 1.03; }
  // Both sides when both are seen, otherwise the one that is.
  private sides(landmarks: readonly Landmark[]): (0 | 1)[] {
    return ([0, 1] as const).filter((s) => RULES[this.id].needs.every((j) => this.sees(landmarks[JOINTS[j][s]])));
  }
  private problem(landmarks: readonly Landmark[] | null, aspect: number): string | null {
    if (!landmarks) return 'Step into view of the camera';
    if (!this.sides(landmarks).length) {
      const hidden = RULES[this.id].needs.filter((j) => !JOINTS[j].some((i) => this.sees(landmarks[i])));
      return `I can't see your ${hidden.length ? hidden.map((j) => NAMES[j]).join(', ') : 'whole body'}. Move back or turn the camera.`;
    }
    const at = (j: Joint) => { const [a, b] = JOINTS[j].map((i) => ({ x: landmarks[i].x * aspect, y: landmarks[i].y })); return mid(a, b); };
    const tilt = lean(at('hip'), at('shoulder'));
    if (RULES[this.id].lying) return tilt < (this.value === null ? 45 : 20) ? 'Get into a push-up position' : null;
    return this.id !== 'row' && tilt > 75 ? 'Stand up to begin' : null;
  }
}
