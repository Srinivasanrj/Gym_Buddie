// Personal setup: learns one person's range of movement from three slow reps.
import { bounded, EXERCISES, LOST_AFTER, PoseReader, smooth, standardProfile, type ExerciseId, type Landmark, type Profile } from './engine.ts';

export const SETUP_REPS = 3;
const MIN_SWING = 0.35;  // share of the standard movement that counts as moving
const MARGIN = 0.1;      // room for reps a little smaller than the ones measured
const FAULT_MARGIN = 5;  // degrees

type Rep = { rest: number; peak: number; faults: Record<string, number> };
type Result = { ready: boolean; message: string | null; progress: number; reps: number; note?: string; profile?: Profile };

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

export class Setup {
  private readonly id: ExerciseId;
  private readonly reader: PoseReader;
  private reps: Rep[] = [];
  private value: number | null = null;
  private faults: Record<string, number | null> = {};
  private low = Infinity;                                   // lowest progress since the last rep
  private rep: { start: number; from: number; high: number; faults: Record<string, number> } | null = null;
  private last: number | null = null;
  private lastGood: number | null = null;

  constructor(id: ExerciseId) {
    this.id = id;
    this.reader = new PoseReader(id);
  }

  update(landmarks: readonly Landmark[] | null, aspect: number, t: number): Result {
    const ex = EXERCISES[this.id];
    const dt = this.last === null ? 0 : Math.max(0, t - this.last);
    this.last = t;
    const { pose, message } = this.reader.read(landmarks, aspect, this.rep !== null);
    if (!pose) {
      if (this.lastGood === null || t - this.lastGood > LOST_AFTER) { this.rep = null; this.value = null; this.faults = {}; this.low = Infinity; }
      return { ready: false, message: message ?? null, progress: 0, reps: this.reps.length };
    }
    this.lastGood = t;
    this.value = smooth(this.value, ex.measure(pose), dt);
    for (const f of ex.faults) this.faults[f.id] = smooth(this.faults[f.id] ?? null, f.value(pose), dt);

    // Progress on the standard scale: 0 at the start position, 1 at full depth.
    const p = (this.value - ex.rest) / (ex.target - ex.rest);
    let note: string | undefined;
    if (!this.rep) {
      this.low = Math.min(this.low, p);
      if (p > this.low + MIN_SWING) this.rep = { start: t, from: this.low, high: p, faults: {} };
    }
    if (this.rep) {
      const rep = this.rep;
      if (p > rep.high) rep.high = p;
      for (const f of ex.faults) rep.faults[f.id] = Math.max(rep.faults[f.id] ?? -Infinity, this.faults[f.id]!);
      if (p < rep.from + 0.3 * (rep.high - rep.from)) {
        this.rep = null;
        this.low = p;
        if (t - rep.start < ex.minSeconds * 0.7) note = 'Slower, please. That one does not count.';
        else this.reps.push({ rest: rep.from, peak: rep.high, faults: rep.faults });
      }
    }

    const out: Result = { ready: true, message: null, progress: Math.min(1, Math.max(0, p)), reps: this.reps.length, note };
    if (this.reps.length < SETUP_REPS) return out;
    const profile = this.learn(ex.rest, ex.target);
    if (profile) return { ...out, profile };
    this.reps = [];
    return { ...out, reps: 0, note: 'Those were too small to learn from. Do 3 more, as far as is comfortable.' };
  }

  // null when the movement is smaller than the loosest limits accept.
  private learn(rest: number, target: number): Profile | null {
    const from = median(this.reps.map((r) => r.rest)), peak = median(this.reps.map((r) => r.peak));
    const at = (p: number) => rest + p * (target - rest), room = MARGIN * (peak - from);
    const std = standardProfile(this.id);
    const profile = bounded(this.id, {
      ...std, rest: at(from + room), target: at(peak - room), measuredAt: Date.now(),
      limits: Object.fromEntries(Object.keys(std.limits).map((id) => [id, median(this.reps.map((r) => r.faults[id])) + FAULT_MARGIN])),
    });
    const reached = (at(peak) - profile.rest) / (profile.target - profile.rest);
    const returned = (at(from) - profile.rest) / (profile.target - profile.rest);
    return reached >= 0.92 && returned <= 0.15 ? profile : null;
  }
}
