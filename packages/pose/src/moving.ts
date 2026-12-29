// Whether the user is really doing the exercise that the voice leads. It does not count or judge, it only sees movement.
import { checked, COUNTED, JOINTS, RepCounter } from './counter.ts';
import type { Landmark } from './engine.ts';

const POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], SPAN = 1.2; // seconds
const LEAST = 0.09; // of the trunk. A calf raise is about this small, and the shaking of a still body is smaller
export const MOVES = { stopped: 6, gone: 3 }; // seconds without movement, or without anybody in view

export class Moving {
  moved = -Infinity; // when they last moved, and when they were last seen
  seen = -Infinity;
  private readonly counter: RepCounter | null;
  private past: { t: number; at: { x: number; y: number }[] }[] = [];

  // An exercise that was checked on real people needs its own movement. For the others any movement will do.
  constructor(exerciseId: string) { const id = COUNTED[exerciseId]; this.counter = id && checked(id) ? new RepCounter(id) : null; }

  frame(l: readonly Landmark[], aspect: number, t: number) {
    const before = this.past.at(-1);
    if (before && t <= before.t) return;
    this.seen = t;
    const soft = before && t - before.t < 0.5 ? 1 - Math.exp((before.t - t) / 0.15) : 1;
    if (soft === 1) this.past = [];
    const at = POINTS.map((p, i) => { const was = before?.at[i], x = l[p].x * aspect, y = l[p].y; return l[p].visibility < 0.6 ? { x: NaN, y: NaN } : !was || soft === 1 || Number.isNaN(was.x) ? { x, y } : { x: was.x + (x - was.x) * soft, y: was.y + (y - was.y) * soft }; });
    this.past.push({ t, at });
    while (this.past[0].t < t - SPAN) this.past.shift();
    const read = this.counter?.update(l, aspect, t);
    if (read?.ready) { if (read.progress > 0.3) this.moved = t; return; }
    const mid = (j: 'shoulder' | 'hip') => { const [a, b] = JOINTS[j]; return { x: ((l[a].x + l[b].x) / 2) * aspect, y: (l[a].y + l[b].y) / 2 }; }, top = mid('shoulder'), hip = mid('hip');
    const trunk = Math.max(Math.hypot(top.x - hip.x, top.y - hip.y), 0.08);
    const far = POINTS.some((_, i) => { const seen = this.past.map((p) => p.at[i]).filter((p) => !Number.isNaN(p.x)), xs = seen.map((p) => p.x), ys = seen.map((p) => p.y); return seen.length > 3 && Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > LEAST * trunk; });
    if (far) this.moved = t;
  }
}
