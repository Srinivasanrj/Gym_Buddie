// Counts one set in front of the camera: checks the position, counts, and notices when the set is over.
// Whenever part of the set was not seen, `sure` turns false and the user is asked. A number is never guessed.
import { checked, RepCounter, type CountId } from './counter.ts';
import { LOST_AFTER, type Landmark } from './engine.ts';
import { FRAME_GAP } from './cameraTest.ts';
import { MOVING, PositionCheck } from './position.ts';

export const SET_ENDS = { still: 10, gone: 4 }; // seconds without moving, or out of view, after the last rep
const EARLY_GAP = 6; // seconds between two reps of the same set
const CLEAR = 2; // reps
const CROWD_AFTER = 0.5, DARK_AFTER = 8, REMIND = 8;
// Pictures a second, measured over 3 seconds. Simulated squats were still counted right at 5, so 10 leaves a margin.
// The camera test asks for more, because it decides whether a device is good enough at all.
const SLOW_UNDER = 10, SLOW_OVER = 3;
export const SLOW = 'This device is slow or hot. I may miss a rep.';
export const STEP_IN = 'Step into view of the camera';
export const NO_VIEW = 'I can’t see you. Step into view, and turn on a light if it is dark.';
export const CROWD = 'I see someone else. Only you should be in the picture.';
export type SetView = { phase: 'place' | 'count'; reps: number; message: string; sure: boolean };

export class CameraSet {
  view: SetView = { phase: 'place', reps: 0, message: STEP_IN, sure: true };
  end: { reps: number; sure: boolean } | null = null;
  repSeconds: number[] = []; // how long each rep took, to a tenth
  marks: { at: number; seconds: number; size: number }[] = []; // when each rep was counted, to find the best one
  private readonly id: CountId;
  private readonly say: (text: string) => void;
  private readonly goal: number; // the set is over at this many reps
  private early: { t: number; seconds: number; size: number; sure: boolean }[] = []; // reps done before the position check passed
  private check: PositionCheck;
  private tracker: RepCounter;
  private last: number | null = null;   // the last picture with a person in it
  private lone: { t: number; seconds: number; size: number } | null = null; // a first rep. It counts once the second one follows, as one movement alone may be a sip of water
  private seen: number | null = null;   // the last picture with every joint in view
  private moved = 0;
  private waiting: number | null = null; // since when nobody has been in view
  private crowdSince: number | null = null;
  private paused = false;
  private speed = { time: 0, frames: 0 };
  private slow = false;
  private spoken = new Map<string, number>();

  // An exercise that was not checked on real people is never sure, so the user is asked about the number.
  constructor(id: CountId, say: (text: string) => void, goal = Infinity) { this.id = id; this.goal = goal; this.view.sure = checked(id); this.say = say; this.check = new PositionCheck(id); this.tracker = new RepCounter(id); }

  frame(landmarks: readonly Landmark[], aspect: number, t: number, people = 1, thinkMs = 0) {
    if (this.end || (this.last !== null && t <= this.last)) return;
    const away = this.last !== null && t - this.last > LOST_AFTER;
    if (this.paused || away) { this.tracker.update(null, aspect, t); this.check.update(null, aspect, t); }
    if (this.last !== null && !this.paused) this.measure(t - this.last, thinkMs / 1000);
    if (this.paused) { this.speed = { time: 0, frames: 0 }; this.paused = false; this.moved = t; this.seen = t; }
    this.last = t; this.waiting = null;
    this.crowdSince = people > 1 ? this.crowdSince ?? t : null;
    const crowded = this.crowdSince !== null && t - this.crowdSince >= CROWD_AFTER;
    if (crowded) { this.tell(CROWD, t); if (this.view.phase === 'count') this.set({ sure: false }); }

    if (this.view.phase === 'place') {
      const { passed, problem } = this.check.update(landmarks, aspect, t), before = this.early[this.early.length - 1];
      if (before && t - before.t > EARLY_GAP) this.early = [];
      for (const e of this.tracker.update(landmarks, aspect, t).events) if (e.type === 'rep') this.early.push({ t, seconds: e.seconds, size: e.size ?? 1, sure: !crowded && !this.slow && (!problem || MOVING.includes(problem)) });
      // Two reps in a row are clear enough, also when the place is not perfect. The user is then asked about the number.
      if (this.early.length >= CLEAR && !crowded) { this.recognised(); return; }
      if (passed && !crowded) { this.set({ phase: 'count', message: 'Start when you are ready' }); this.seen = this.moved = t; this.early = []; this.tracker = new RepCounter(this.id); this.say('Good. Start when you are ready.'); }
      else { this.set({ message: crowded ? CROWD : problem ?? (this.slow ? SLOW : 'Good. Hold still.') }); if (problem && !crowded) this.tell(problem, t); }
      return;
    }
    const out = this.tracker.update(landmarks, aspect, t);
    if (out.guessed && out.progress > 0.3) this.set({ sure: false });
    if (this.slow && (this.view.reps || out.progress > 0.3)) this.set({ sure: false });
    if (out.ready) {
      if (this.view.reps && this.seen !== null && t - this.seen > LOST_AFTER) this.set({ sure: false }); // back after a part nobody saw
      this.seen = t;
      if (out.progress > 0.3) this.moved = t;
    }
    let message = crowded ? CROWD : out.message ?? (this.slow ? SLOW : this.view.reps ? 'Keep going' : 'Start when you are ready');
    for (const e of out.events) {
      if (e.type === 'rep' && !this.view.reps && this.goal > 1) {
        const one = this.lone && t - this.lone.t <= EARLY_GAP ? this.lone : null;
        this.lone = { t, seconds: e.seconds, size: e.size ?? 1 }; this.moved = t;
        if (!one) continue;
        this.repSeconds.push(Math.round(one.seconds * 10) / 10); this.marks.push({ at: one.t, seconds: one.seconds, size: one.size }); this.set({ reps: 1 });
      }
      if (e.type === 'rep') { this.moved = t; this.repSeconds.push(Math.round(e.seconds * 10) / 10); this.marks.push({ at: t, seconds: e.seconds, size: e.size ?? 1 }); this.set({ reps: this.view.reps + 1 }); if (this.full()) return; this.say(String(this.view.reps)); message = 'Keep going'; }
      else if (e.type === 'partial') { this.moved = t; this.say(`Not counted. ${e.cue}.`); message = `Not counted. ${e.cue}`; this.hold(message, t); }
    }
    this.set({ message: this.held(t) ?? message });
    this.tick(t);
  }

  // The user began without waiting, and it is clear that they are doing this exercise: the reps so far count too.
  recognised() {
    if (this.view.phase !== 'place' || !this.early.length || this.end || this.paused || this.last === null) return;
    this.repSeconds = this.early.map((r) => Math.round(r.seconds * 10) / 10);
    this.marks = this.early.map(({ t, seconds, size }) => ({ at: t, seconds, size }));
    this.set({ phase: 'count', reps: this.early.length, message: 'Keep going', sure: checked(this.id) && this.early.every((r) => r.sure) });
    this.seen = this.moved = this.last;
    if (!this.full()) this.say(String(this.early.length));
  }

  private full() { if (this.view.reps < this.goal) return false; this.set({ message: 'Take rest' }); this.finish(); return true; }

  // Call a few times a second: with nobody in view, no pictures arrive at all.
  tick(t: number) {
    if (this.end || this.paused) return;
    if (this.last === null || t - this.last > FRAME_GAP) {
      this.waiting ??= t;
      const message = this.slow ? SLOW : t - this.waiting > DARK_AFTER ? NO_VIEW : STEP_IN;
      this.set({ message });
      if (!this.view.reps) this.tell(message, t);
    }
    if (this.view.reps && this.seen !== null && (t - this.seen > SET_ENDS.gone || t - this.moved > SET_ENDS.still)) this.finish();
  }

  // Too few pictures a second: a rep can fall between two of them.
  private measure(gap: number, thinking: number) {
    if (gap > FRAME_GAP && thinking < gap / 2) { this.speed = { time: 0, frames: 0 }; return; } // nobody was in view
    this.speed.time += gap; this.speed.frames++;
    if (this.speed.time < SLOW_OVER) return;
    const was = this.slow;
    this.slow = this.speed.frames / this.speed.time < SLOW_UNDER;
    this.speed = { time: 0, frames: 0 };
    if (this.slow && !was) this.tell(SLOW, this.last!);
  }

  // The camera was switched off in the middle: a safety message, a phone call, or another app.
  pause() { if (this.end || this.paused) return; this.paused = true; this.early = []; if (this.view.reps) this.set({ sure: false }); }
  finish() { this.end ??= { reps: this.view.reps, sure: this.view.sure }; }

  private note: { text: string; until: number } | null = null;
  private hold(text: string, t: number) { this.note = { text, until: t + 2.5 }; }
  private held(t: number) { return this.note && t < this.note.until ? this.note.text : null; }
  private set(change: Partial<SetView>) { if (Object.entries(change).some(([k, v]) => this.view[k as keyof SetView] !== v)) this.view = { ...this.view, ...change }; }
  private tell(text: string, t: number) { if (t - (this.spoken.get(text) ?? -Infinity) < REMIND) return; this.spoken.set(text, t); this.say(text); }
}

// Frames carry the camera's own clock. Between frames it is moved on by the device's clock.
export class FrameClock {
  private at: number | null = null;
  private wall = 0;
  seen(t: number) { this.at = t; this.wall = Date.now(); }
  now() { return this.at === null ? null : this.at + (Date.now() - this.wall) / 1000; }
}
