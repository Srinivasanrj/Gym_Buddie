// Counts one set in front of the camera: checks the position, counts, and notices when the set is over.
// Whenever part of the set was not seen, `sure` turns false and the user is asked. A number is never guessed.
import { FormTracker, LOST_AFTER, type ExerciseId, type Landmark } from './engine.ts';
import { FRAME_GAP } from './cameraTest.ts';
import { PositionCheck } from './position.ts';

export const SET_ENDS = { still: 10, gone: 4 }; // seconds without moving, or out of view, after the last rep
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
  readonly repSeconds: number[] = []; // how long each rep took, to a tenth
  private readonly id: ExerciseId;
  private readonly say: (text: string) => void;
  private check: PositionCheck;
  private tracker: FormTracker;
  private last: number | null = null;   // the last picture with a person in it
  private seen: number | null = null;   // the last picture with every joint in view
  private moved = 0;
  private waiting: number | null = null; // since when nobody has been in view
  private crowdSince: number | null = null;
  private paused = false;
  private speed = { time: 0, frames: 0 };
  private slow = false;
  private spoken = new Map<string, number>();

  constructor(id: ExerciseId, say: (text: string) => void) { this.id = id; this.say = say; this.check = new PositionCheck(id); this.tracker = new FormTracker(id); }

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
      const { passed, problem } = this.check.update(landmarks, aspect, t);
      if (passed && !crowded) { this.set({ phase: 'count', message: 'Start when you are ready' }); this.seen = this.moved = t; this.say('Good. Start when you are ready.'); }
      else { this.set({ message: crowded ? CROWD : problem ?? (this.slow ? SLOW : 'Good. Hold still.') }); if (problem && !crowded) this.tell(problem, t); }
      return;
    }
    const out = this.tracker.update(landmarks, aspect, t);
    if (this.slow && (this.view.reps || out.progress > 0.3)) this.set({ sure: false });
    if (out.ready) {
      if (this.view.reps && this.seen !== null && t - this.seen > LOST_AFTER) this.set({ sure: false }); // back after a part nobody saw
      this.seen = t;
      if (out.progress > 0.3) this.moved = t;
    }
    let message = crowded ? CROWD : out.message ?? (this.slow ? SLOW : this.view.reps ? 'Keep going' : 'Start when you are ready');
    for (const e of out.events) {
      if (e.type === 'rep') { this.moved = t; this.repSeconds.push(Math.round(e.seconds * 10) / 10); this.set({ reps: this.view.reps + 1 }); this.say(String(this.view.reps)); message = 'Keep going'; }
      else if (e.type === 'partial') { this.moved = t; this.say(`Not counted. ${e.cue}.`); message = `Not counted. ${e.cue}`; this.hold(message, t); }
    }
    this.set({ message: this.held(t) ?? message });
    this.tick(t);
  }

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
  pause() { if (this.end || this.paused) return; this.paused = true; if (this.view.reps) this.set({ sure: false }); }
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
