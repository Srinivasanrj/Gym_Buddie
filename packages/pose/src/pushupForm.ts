// Notices hips that sag or stick up in a push-up, on the floor or on a desk. Only from the side: other angles do not show it.
// The first two reps show how this person looks from here, and later reps are compared with them. See docs/FORM_ALGORITHM.md.
import { RepCounter, type CountId } from './counter.ts';
import type { Landmark } from './engine.ts';
import { FormCoach, LEARN, Nudge, percentile, type FormFault } from './form.ts';

// How far the hips are above the line from shoulder to ankle, as a share of that line. Below it is less than 0.
// more: the change from this person's own first reps. past: and also at least this far from the line.
export const PUSHUP_LIMITS = { high: { more: 0.055, past: 0.11 }, sag: { more: 0.06, past: 0.04 } };
const SIDE = 0.55; // shoulders that look wider than this, in trunk lengths, are not seen from the side
export type Hips = { t: number; hip: number; depth: number; width: number };

export function hipsOf(l: readonly Landmark[], aspect: number, t: number): Hips | null {
  const side = [11, 23, 27].reduce((n, i) => n + l[i].visibility - l[i + 1].visibility, 0) >= 0 ? 0 : 1, at = (i: number) => ({ x: l[i].x * aspect, y: l[i].y });
  if ([11, 23, 27].some((i) => l[i + side].visibility < 0.5)) return null;
  const top = at(11 + side), hip = at(23 + side), foot = at(27 + side), x = foot.x - top.x, y = foot.y - top.y, trunk = Math.hypot(top.x - hip.x, top.y - hip.y) || 1e-6;
  return { t, hip: (-(Math.sign(x) || 1) * (x * (hip.y - top.y) - y * (hip.x - top.x))) / (x * x + y * y || 1e-6), depth: top.y, width: Math.hypot(at(11).x - at(12).x, at(11).y - at(12).y) / trunk };
}

export class PushupCoach {
  readonly faults: (FormFault | null)[] = []; // one for each rep that was judged
  private readonly counter: RepCounter; private readonly nudge = new Nudge(); private readonly limits: typeof PUSHUP_LIMITS;
  private seen: Hips[] = []; private own: number[] = []; private last = -Infinity;
  constructor(id: 'pushup' | 'deskPushup' = 'pushup', limits = PUSHUP_LIMITS) { this.counter = new RepCounter(id); this.limits = limits; }

  frame(landmarks: readonly Landmark[] | null, aspect: number, t: number): { hip: number; fault: FormFault | null; say: string | null } | null {
    if (t <= this.last) return null;
    this.last = t;
    const now = landmarks && hipsOf(landmarks, aspect, t), done = this.counter.update(landmarks, aspect, t).events.find((e) => e.type === 'rep');
    if (now) this.seen.push(now);
    while (this.seen.length && this.seen[0].t < t - 8) this.seen.shift();
    if (done?.type !== 'rep') return null;
    // The lowest part of the rep that was just counted.
    const rep = this.seen.filter((s) => s.t >= t - Math.max(1, done.seconds));
    if (rep.length < 5 || percentile(rep.map((s) => s.width), 0.5) > SIDE) return null;
    const low = [...rep].sort((a, b) => b.depth - a.depth).slice(0, Math.max(3, Math.floor(rep.length / 4)));
    return this.judge(percentile(low.map((s) => s.hip), 0.5));
  }
  judge(hip: number): { hip: number; fault: FormFault | null; say: string | null } {
    if (this.own.length < LEARN) { this.own.push(hip); return { hip, fault: null, say: null }; }
    const more = hip - (this.own[0] + this.own[1]) / 2, { high, sag } = this.limits;
    const fault: FormFault | null = more > high.more && hip > high.past ? 'HIPS_HIGH' : -more > sag.more && -hip > sag.past ? 'HIPS_SAGGING' : null;
    this.faults.push(fault);
    return { hip, fault, say: this.nudge.next(fault) };
  }
}

// The form coach of an exercise, or null when there is none yet.
export const FORM_IDS = ['squat', 'pushup', 'deskPushup'] as const;
export type Coach = { readonly faults: (FormFault | null)[]; frame(landmarks: readonly Landmark[] | null, aspect: number, t: number): { say: string | null } | null };
export const coachFor = (id: CountId): Coach | null => (id === 'squat' ? new FormCoach() : id === 'pushup' || id === 'deskPushup' ? new PushupCoach(id) : null);
