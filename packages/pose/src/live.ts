// One camera session without a plan. It follows whatever the user does: counts, hears a set end, times the rest, and goes on with the next exercise.
// There is no fixed number of reps. A set ends when the user stops.
import { AnyCounter, TIMED, type Done } from './any.ts';
import type { Landmark } from './engine.ts';
import { FORM_IDS, coachFor, type Coach } from './pushupForm.ts';
import type { FormFault } from './form.ts';
import type { Kind } from './recognise.ts';

export const LIVE = {
  quiet: 7,       // seconds after a rep before the set is over
  left: 5,        // seconds without a held exercise, such as a plank, before it is over
  least: 3,       // fewer reps are more likely a wrong look than a set
  leastHeld: 10,  // seconds
  from: 5,        // the first rep that may be called slow
  slower: 1.35,   // times this person's own first reps
};
// amount: reps, or seconds when held. gaps: seconds from each rep to the next. rest: seconds since the set before.
export type LiveSet = { kind: Exclude<Kind, 'none'>; amount: number; held: boolean; gaps: number[]; rest: number | null; faults: (FormFault | null)[] };
export type LiveEvent = { type: 'count'; n: number } | { type: 'cue'; text: string } | { type: 'push'; step: 0 | 1 | 2 } | { type: 'set'; set: LiveSet };
export type LiveView = { state: 'ready' | 'set' | 'rest'; kind: Exclude<Kind, 'none'> | null; sure: boolean; amount: number; held: boolean; rest: number; hint: string | null };

const middle = (list: readonly number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
// How much slower the last two reps were than the first three. null with too few reps to say.
export function slowdown(gaps: readonly number[]): number | null {
  if (gaps.length < 5) return null;
  return (gaps[gaps.length - 1] + gaps[gaps.length - 2]) / 2 / middle(gaps.slice(0, 3));
}

export type Effort = 'easy' | 'working' | 'limit';
// How hard a set was, judged only from how much its reps slowed down.
export function effort(gaps: readonly number[]): Effort | null {
  const s = slowdown(gaps);
  return s === null ? null : s < 1.15 ? 'easy' : s < LIVE.slower ? 'working' : 'limit';
}

export class LiveSession {
  readonly sets: LiveSet[] = [];
  private push = false;
  private all = new AnyCounter();
  private coaches = new Map<string, Coach>();
  private n = 0; private gaps: number[] = []; private lastRep = 0; private seen = 0; private step = 0;
  private guess: Exclude<Kind, 'none'> | null = null; // what the reps were shown as, while the name was not clear
  private endedAt: number | null = null;  // of the set before
  private startedAt = 0;
  private t = 0;
  private closed = new Map<Done, number>(); // reps already told as a set, when a name comes back later

  // Pushing is only for someone who may train normally.
  allowPush(yes: boolean) { this.push = yes; }
  get view(): LiveView {
    const { now, eyes } = this.all, held = now?.kind === 'plank', named = now && (held || !TIMED.includes(now.kind)) ? now.kind : null;
    const maybe = !named && eyes.maybe && eyes.maybe !== 'none' && !TIMED.includes(eyes.maybe) ? eyes.maybe : null;
    const state = this.n > 0 ? 'set' : this.endedAt === null ? 'ready' : 'rest';
    return { state, kind: named ?? maybe, sure: named !== null, amount: this.amount(), held, rest: this.endedAt === null ? 0 : Math.max(0, this.t - this.endedAt), hint: this.all.hint };
  }
  frame(landmarks: readonly Landmark[], aspect: number, t: number, alone = true): LiveEvent[] {
    const before = this.all.now;
    this.all.frame(landmarks, aspect, t);
    const out: LiveEvent[] = [], now = this.all.now;
    // Another exercise began without a pause, so the one before is finished first. Its own reps are already known.
    if (before && now !== before && (before.kind === 'plank' || !TIMED.includes(before.kind)) && this.n >= (before.kind === 'plank' ? LIVE.leastHeld : LIVE.least)) out.push(...this.close(before, before.kind === 'plank' ? this.seen : this.lastRep));
    else if (before && now !== before) this.fresh();
    for (const id of FORM_IDS) {
      if (now && now.kind !== id) { this.coaches.delete(id); continue; } // starts again when its exercise does
      if (!this.coaches.has(id)) this.coaches.set(id, coachFor(id)!);
      const said = this.coaches.get(id)!.frame(landmarks, aspect, t)?.say;
      if (said && now?.kind === id && alone) out.push({ type: 'cue', text: said });
    }
    if (now?.kind === 'plank') this.seen = now.to;
    return [...out, ...this.tick(t)];
  }
  // Also called while nobody is in view, so a set still ends and the rest goes on.
  tick(t: number): LiveEvent[] {
    if (t < this.t) return [];
    this.t = t;
    const out: LiveEvent[] = [], now = this.all.now, held = now?.kind === 'plank', n = this.amount();
    if (held) { this.n = n; if (t - this.seen > LIVE.left && this.seen) { if (n >= LIVE.leastHeld) out.push(...this.close(now, this.seen)); else this.restart(); } return out; }
    if (n > this.n) {
      if (this.n && n === this.n + 1) this.gaps.push(t - this.lastRep); else if (!this.n) this.startedAt = t;
      this.n = n; this.lastRep = t;
      if (!now || TIMED.includes(now.kind)) this.guess = this.maybe();
      out.push({ type: 'count', n });
      const slow = this.gaps.length >= 4 && this.gaps[this.gaps.length - 1] > LIVE.slower * middle(this.gaps.slice(0, 3));
      // The last reps are where a trainer helps. Never after a rep that looked wrong.
      const faults = (now && this.coaches.get(now.kind)?.faults) ?? [], clean = !faults[faults.length - 1];
      if (this.push && clean && now && this.step < 3 && (this.step ? true : slow && n >= LIVE.from)) { out.push({ type: 'push', step: this.step as 0 | 1 | 2 }); this.step++; }
    } else if (this.n && t - this.lastRep > LIVE.quiet) {
      const done = this.counted(); if (done && this.n >= LIVE.least) out.push(...this.close(done, this.lastRep)); else this.restart();
    }
    return out;
  }
  // The user is finished, or taps that the set is done.
  finish(): LiveEvent[] {
    const done = this.counted();
    if (done && this.n >= (done.kind === 'plank' ? LIVE.leastHeld : LIVE.least)) return this.close(done, done.kind === 'plank' ? this.seen : this.lastRep);
    this.restart(); return [];
  }

  // What the reps so far belong to. Reps that were counted aloud are never dropped only because the name stayed a guess.
  private counted(): Done | null {
    const { now } = this.all;
    if (now && (now.kind === 'plank' || !TIMED.includes(now.kind))) return now;
    return this.guess && { kind: this.guess, from: this.startedAt, to: this.lastRep, reps: this.n };
  }
  // A guess counts before the first set. After that only for the same exercise again, so walking about in a rest is not a set.
  private maybe(): Exclude<Kind, 'none'> | null {
    const { maybe } = this.all.eyes;
    return maybe && maybe !== 'none' && !TIMED.includes(maybe) && (this.endedAt === null || maybe === this.sets.at(-1)?.kind) ? maybe : null;
  }
  private amount(): number {
    const { now } = this.all, maybe = this.maybe();
    if (now?.kind === 'plank') return Math.round(now.to - now.from);
    if (now && !TIMED.includes(now.kind)) return Math.max(0, (now.reps ?? 0) - (this.closed.get(now) ?? 0));
    return maybe ? this.all.reps(maybe) : 0;
  }
  private close(done: Done, at: number): LiveEvent[] {
    const kind = done.kind, held = kind === 'plank', began = held ? at - this.n : this.startedAt;
    const set: LiveSet = { kind, amount: this.n, held, gaps: this.gaps, rest: this.endedAt === null ? null : Math.max(0, Math.round(began - this.endedAt)), faults: [...(this.coaches.get(kind)?.faults ?? [])] };
    this.sets.push(set); this.endedAt = at;
    const next = this.all.now;
    // When a counted exercise took over, its first reps are kept.
    if (next && next !== done && !TIMED.includes(next.kind)) { this.closed.set(done, done.reps ?? 0); this.fresh(); } else this.restart();
    return [{ type: 'set', set }];
  }
  private fresh() { this.n = 0; this.gaps = []; this.lastRep = 0; this.step = 0; this.seen = 0; this.guess = null; }
  private restart() { this.fresh(); this.closed.clear(); this.all = new AnyCounter(); this.coaches.clear(); }
}
