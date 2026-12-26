import type { Landmark } from './engine.ts';

// Finding the body takes a moment, so lines drawn on the live picture would trail behind it.
// For drawing only, the points move on at the speed they had. Counting and recognising use the points exactly as they were found.
// Times are in milliseconds.
const AHEAD = 120;  // the furthest guess
const SETTLE = 15;  // how softly the lines move
const KEEP = 400;   // how long they stay without a new body
const STEADY = 250; // a longer gap says nothing about the speed

export class Follower {
  private last: Landmark[] | null = null;
  private shown: Landmark[] | null = null;
  private speed: { x: number; y: number }[] = [];
  private at = 0;
  private drawn = 0;

  // A body, or none, found in the picture taken at time t.
  saw(pose: Landmark[] | null, t: number) {
    const before = this.last, gap = t - this.at;
    this.last = pose;
    if (!pose) return;
    this.at = t;
    if (!before || gap <= 0 || gap > STEADY) { this.speed = pose.map(() => ({ x: 0, y: 0 })); return; }
    this.speed = pose.map((p, i) => ({ x: ((p.x - before[i].x) / gap + this.speed[i].x) / 2, y: ((p.y - before[i].y) / gap + this.speed[i].y) / 2 }));
  }
  // Where the body is likely to be at time t.
  now(t: number): Landmark[] | null {
    const { last, speed } = this;
    if (!last || t - this.at > KEEP) { this.shown = null; return null; }
    const from = this.shown, on = Math.min(t - this.at + SETTLE, AHEAD), soft = from ? 1 - Math.exp(-(t - this.drawn) / SETTLE) : 1;
    this.drawn = t;
    this.shown = last.map((p, i) => {
      const x = p.x + speed[i].x * on, y = p.y + speed[i].y * on;
      return from ? { ...p, x: from[i].x + (x - from[i].x) * soft, y: from[i].y + (y - from[i].y) * soft } : { ...p };
    });
    return this.shown;
  }
}
