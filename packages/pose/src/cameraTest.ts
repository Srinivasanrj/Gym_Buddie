// The phone test: is this phone's camera tracking good enough to count reps?
// It only measures. It never changes a workout. Time is passed in, so it can be tested without a phone.
import { RepCounter, type CountId } from './counter.ts';
import { EXERCISES, LOST_AFTER, type ExerciseId, type Landmark } from './engine.ts';

export const FRAME_GAP = 0.6; // the camera sends nothing when nobody is in view
// Decided before the first test on a phone, so a poor result cannot be explained away.
export const PASS = { fps: 15, seen: 0.9, countOff: 1 };

export type Measured = {
  reps: number; partial: number;
  seconds: number;       // from the first to the last frame with a person in it
  fps: number;           // frames each second while a person was in view
  seen: number;          // share of that time in which every joint the exercise needs was visible
  longestGap: number;    // seconds
  thinkMs: number | null; // the phone's usual time for one frame
};
export type Timed = { landmarks: readonly Landmark[]; t: number };

export class CameraTest {
  message: string | null = 'Step into view of the camera';
  reps = 0;
  partial = 0;
  private readonly tracker: RepCounter;
  private first: number | null = null;
  private last: number | null = null;
  private wasReady = false;
  private seenFor = 0;
  private viewFor = 0;
  private frames = 0;
  private gap = 0;
  private think: number[] = [];

  constructor(id: CountId) { this.tracker = new RepCounter(id); }

  frame(landmarks: readonly Landmark[], aspect: number, t: number, thinkMs?: number) {
    if (this.last !== null && t <= this.last) return; // the same frame twice, or out of order
    const dt = this.last === null ? 0 : t - this.last;
    if (dt > LOST_AFTER) this.tracker.update(null, aspect, t); // forget a rep that was interrupted
    const out = this.tracker.update(landmarks, aspect, t);
    this.first ??= t;
    this.gap = Math.max(this.gap, dt);
    if (dt > 0 && dt <= FRAME_GAP) { this.viewFor += dt; this.frames++; if (out.ready && this.wasReady) this.seenFor += dt; }
    this.last = t;
    this.wasReady = out.ready;
    if (thinkMs) this.think.push(thinkMs);
    this.message = out.message;
    for (const e of out.events) { if (e.type === 'rep') this.reps++; else if (e.type === 'partial') this.partial++; }
  }

  // Call a few times a second: with nobody in view, no frames arrive at all.
  tick(t: number) { if (this.last === null || t - this.last > FRAME_GAP) this.message = 'Step into view of the camera'; }

  result(): Measured {
    const seconds = this.first === null || this.last === null ? 0 : this.last - this.first, sorted = [...this.think].sort((a, b) => a - b);
    return {
      reps: this.reps, partial: this.partial, seconds, longestGap: this.gap,
      fps: this.viewFor ? this.frames / this.viewFor : 0,
      seen: seconds ? this.seenFor / seconds : 0,
      thinkMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
    };
  }
}

export function measureVideo(id: CountId, frames: readonly Timed[], aspect: number): Measured {
  const run = new CameraTest(id);
  for (const f of frames) run.frame(f.landmarks, aspect, f.t);
  return run.result();
}

export type Verdict = { passed: boolean; problems: string[] };
// A video is read at a fixed speed, so its frame rate says nothing about the phone.
export function judge(m: Measured, real: number, live: boolean): Verdict {
  const problems: string[] = [];
  if (live && m.fps < PASS.fps) problems.push(`Too slow: ${m.fps.toFixed(0)} pictures a second, needs ${PASS.fps}.`);
  if (m.seen < PASS.seen) problems.push(`The body was fully visible ${Math.floor(m.seen * 100)}% of the time, needs ${PASS.seen * 100}%.`);
  if (Math.abs(m.reps - real) > PASS.countOff) problems.push(`Counted ${m.reps}, but you did ${real}.`);
  return { passed: problems.length === 0, problems };
}

export type Run = { exercise: ExerciseId; kind: 'live' | 'video'; measured: Measured; real: number; engine: string };
// Plain text for the user to share. No name, no pictures, no body positions.
export function report(phone: string, runs: readonly Run[]): string {
  const off = runs.reduce((n, r) => n + Math.abs(r.measured.reps - r.real), 0), real = runs.reduce((n, r) => n + r.real, 0);
  return [
    `Gym Buddie camera test, ${phone}`,
    ...runs.map(({ exercise, kind, measured: m, real: did, engine }, i) => `${i + 1}. ${EXERCISES[exercise].name}, ${kind}: ${judge(m, did, kind === 'live').passed ? 'PASS' : 'FAIL'}. Counted ${m.reps} of ${did}, too shallow ${m.partial}. ${m.fps.toFixed(1)} fps, visible ${Math.floor(m.seen * 100)}%, longest gap ${m.longestGap.toFixed(1)} s, ${m.seconds.toFixed(0)} s long${m.thinkMs === null ? '' : `, ${m.thinkMs.toFixed(0)} ms a frame`}. ${engine}`),
    `Total: ${off} reps wrong out of ${real} real reps.`,
  ].join('\n');
}
