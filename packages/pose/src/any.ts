// Names the exercise and counts it, without being told which one it is.
// Every counter runs all the time, so the reps done before the name was clear are counted too.
import { MORE, RepCounter, type CountId } from './counter.ts';
import { EXERCISES, type Landmark } from './engine.ts';
import { Recogniser, type Kind } from './recognise.ts';

const TOGETHER = 6;  // seconds: a longer pause between two reps starts a new set
const EARLIER = 6;   // seconds before the name was clear that still belong to the set
const SETTLED = 1;   // seconds another exercise must be seen before the shown one changes
const KEEP = 60;     // seconds of reps to remember
const IDS = [...Object.keys(EXERCISES), ...MORE].filter((id) => id !== 'chairSquat') as Exclude<CountId, 'chairSquat'>[];
// Held or done for a time, so there are no reps to count.
export const TIMED: readonly Kind[] = ['plank', 'march', 'walk', 'neckTurn', 'backTurn', 'hipStretch'];
export type Done = { kind: Exclude<Kind, 'none'>; from: number; to: number; reps: number | null }; // reps is null for timed exercises

export class AnyCounter {
  readonly eyes = new Recogniser(undefined, true);
  now: Done | null = null;         // the current set, or the last one
  readonly sets: Done[] = [];
  hint: string | null = null;      // what is not in the picture, while no exercise is named
  private readonly counters = IDS.map((id) => ({ id, counter: new RepCounter(id), reps: [] as number[], took: new Map<number, { seconds: number; size: number }>() }));
  private other: { kind: Kind; since: number } | null = null;
  private last: number | null = null;
  private first: number | null = null; // the first picture. Nothing was done before it

  frame(landmarks: readonly Landmark[], aspect: number, t: number) {
    if (this.last !== null && t <= this.last) return;
    const lost = this.last !== null && t - this.last > 0.7;
    this.last = t; this.first ??= t;
    for (const c of this.counters) {
      if (lost) c.counter.update(null, aspect, t);
      for (const e of c.counter.update(landmarks, aspect, t).events) if (e.type === 'rep') { c.reps.push(t); c.took.set(t, { seconds: e.seconds, size: e.size ?? 1 }); }
      while (c.reps.length && c.reps[0] < t - KEEP && c.id !== this.now?.kind) c.took.delete(c.reps.shift()!);
    }
    this.eyes.frame(landmarks, aspect, t);
    const kind = this.eyes.kind;
    if (kind && kind !== 'none' && (kind !== this.now?.kind || t - this.end(this.now) > TOGETHER)) {
      if (this.other?.kind !== kind) this.other = { kind, since: t };
      // The first name is shown at once. Changing it takes longer, so one odd look does not end a set.
      // A set with reps is only replaced once the next exercise has a rep too, so a wrong name cannot wipe the number.
      const real = !this.now?.reps || TIMED.includes(kind) || (this.times(kind).at(-1) ?? -Infinity) > this.other.since - 2;
      if (!this.now || kind === this.now.kind || (real && t - this.other.since >= (this.now.reps && TIMED.includes(kind) ? 3 : SETTLED))) this.begin(kind, this.other.since);
    } else this.other = null;
    this.hint = kind && kind !== 'none' ? null : this.missing(landmarks);
    if (!this.now) return;
    // Nothing moves in a plank, so the name comes and goes. While it is still the best guess, the plank goes on.
    if (kind === this.now.kind || (this.now.kind === 'plank' && !kind && this.eyes.maybe === 'plank')) this.now.to = t;
    if (this.now.reps !== null) this.now.reps = this.count(this.now);
  }

  // Reps so far of an exercise that is only guessed.
  reps(kind: Kind) { const all = this.times(kind), now = this.last ?? 0; let n = 0, next = now; for (const t of [...all].reverse()) { if (next - t > TOGETHER) break; n++; next = t; } return n; }

  // When the reps of an exercise were done, oldest first.
  when(kind: Kind): readonly number[] { return this.times(kind); }
  // How many seconds of movement the rep at time t was.
  took(kind: Kind, t: number): number { return this.mark(kind, t).seconds; }
  mark(kind: Kind, t: number) { return { at: t, seconds: 0, size: 1, ...this.counters.find((c) => c.id === kind)?.took.get(t) }; }

  private missing(l: readonly Landmark[]) {
    const out = (...ids: number[]) => ids.every((i) => l[i].visibility < 0.5 || l[i].y > 1.02);
    return out(11, 12) ? 'I can’t see your shoulders' : out(23, 24) ? 'Move back, I can’t see your hips' : out(27, 28) ? 'Move back to show your feet' : null;
  }
  private begin(kind: Exclude<Kind, 'none'>, t: number) {
    const before = this.now, free = before ? (before.kind === kind ? this.end(before) : before.from) : -Infinity;
    // A set that was interrupted by a wrong name goes on where it was.
    const same = [...this.sets].reverse().find((s) => s.kind === kind);
    if (same && t - this.end(same) <= TOGETHER) { if (before && before !== same && !before.reps) this.sets.splice(this.sets.indexOf(before), 1); this.now = same; same.to = t; this.other = null; return; }
    this.now = { kind, from: Math.max(free, this.first ?? t, t - EARLIER), to: t, reps: TIMED.includes(kind) ? null : 0 };
    this.sets.push(this.now);
    this.other = null;
  }
  // When the exercise was last seen, or its last rep.
  private end(s: Done | null) { return s ? Math.max(s.to, ...(this.times(s.kind).slice(-1))) : -Infinity; }
  private times(kind: Kind) { return this.counters.find((c) => c.id === kind)?.reps ?? []; }
  // Reps that follow each other, up to the end of the set.
  private count(s: Done) {
    let n = 0, before = s.from;
    for (const t of this.times(s.kind)) { if (t <= s.from) continue; if (n && t - before > TOGETHER && t > s.to) break; n++; before = t; }
    return n;
  }
}

// What was done in a video, in order. Times are in seconds.
export function spot(frames: readonly { landmarks: readonly Landmark[]; t: number }[], aspect: number): Done[] {
  const all = new AnyCounter();
  for (const f of frames) all.frame(f.landmarks, aspect, f.t);
  return all.sets;
}
