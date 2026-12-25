// Runs a workout: turns pose readings into reps, sets, rest periods, cues and speech.
// Time is passed in (seconds), so the whole flow can be tested without a phone.
import { cueFor, EXERCISES, FormTracker, standardProfile, type ExerciseId, type Landmark, type Profile } from './engine.ts';
import { topFault, type SetRecord } from './coach.ts';
import { adjustProfile, correctSet, type Report } from './feedback.ts';
import { PositionCheck } from './position.ts';
import { Setup, SETUP_REPS } from './setup.ts';

export type Tone = 'plain' | 'good' | 'bad';
// check: is the camera placed well? setup: learn this person's range. train: count reps.
export type Phase = 'check' | 'setup' | 'train';
export type View = { phase: Phase; reps: number; cue: string; tone: Tone; ready: boolean; lastSet: SetRecord | null };
export type Say = (text: string, important: boolean) => void;
type Options = { exercise: ExerciseId; goal: number; rest: number; say: Say; onSet: (set: SetRecord) => void; setup?: boolean; profile?: Profile; onProfile?: (profile: Profile) => void; onCorrect?: (set: SetRecord) => void };

const IDLE_ENDS_SET = 15; // seconds without a rep
const FRAME_GAP = 0.6;    // the camera sends nothing when nobody is in view

export class Workout {
  view: View;
  progress = 0;
  private o: Options;
  private tracker: FormTracker;
  private check: PositionCheck;
  private setup: Setup | null;
  private profile: Profile;
  private set = { reps: 0, clean: 0, partial: 0, faults: {} as Record<string, number>, repFaults: [] as string[][], lastRep: null as number | null };
  private cueUntil: number;
  private restUntil: number | null = null;
  private saidTen = false;
  private lastFrame: number;
  private message: string | null = null;
  private spoken = new Map<string, number>();

  constructor(options: Options, now: number) {
    this.o = options;
    this.profile = options.profile ?? standardProfile(options.exercise);
    this.tracker = new FormTracker(options.exercise, this.profile);
    this.check = new PositionCheck(options.exercise);
    this.setup = options.setup ? new Setup(options.exercise) : null;
    this.view = { phase: 'check', lastSet: null, reps: 0, cue: EXERCISES[options.exercise].tip, tone: 'plain', ready: false };
    this.cueUntil = now + 2;
    this.lastFrame = now;
    this.say(this.view.cue, now, { important: true, every: 12 });
  }

  // Call for every frame that has a person in it.
  frame(landmarks: readonly Landmark[], aspect: number, now: number) {
    this.lastFrame = now;
    this.read(landmarks, aspect, now);
  }

  // Call a few times a second, whether or not frames arrive.
  tick(now: number) {
    if (now - this.lastFrame > FRAME_GAP) this.read(null, 1, now);
    if (this.view.phase !== 'train') return;
    if (this.set.lastRep !== null && now - this.set.lastRep > IDLE_ENDS_SET) this.finishSet(now);
    if (now < this.cueUntil) return;
    if (this.restUntil !== null) {
      const left = Math.ceil(this.restUntil - now);
      if (left > 0) {
        this.show(`Rest: ${left} seconds`, 'plain', now, 0);
        if (left <= 10 && !this.saidTen && this.o.rest > 10) { this.saidTen = true; this.say('Ten seconds left', now); }
      } else {
        this.restUntil = null;
        this.show('Rest is over. Start your next set.', 'good', now, 4);
        this.say(this.view.cue, now, { important: true });
      }
    } else if (!this.view.ready) {
      this.show(this.message ?? 'Step into view of the camera', 'plain', now, 0);
      this.say(this.view.cue, now, { every: 12 });
    } else this.show(this.set.reps ? 'Keep going' : 'Ready when you are', 'plain', now, 0);
  }

  // Skips the current step. Without setup, the standard limits apply.
  skip(now: number) {
    if (this.view.phase === 'check') this.checked(now, 'Position check skipped.');
    else if (this.view.phase === 'setup') {
      this.o.onProfile?.(this.profile);
      this.startTraining(now, 'Using the standard limits. Start when you are ready.');
    }
  }

  // The camera moved, so check it again.
  recheck(now: number) {
    if (this.view.phase === 'train') this.finishSet(now);
    if (this.setup) this.setup = new Setup(this.o.exercise);
    this.check = new PositionCheck(this.o.exercise);
    this.view = { ...this.view, phase: 'check', reps: 0, ready: false };
  }

  report(report: Report, now: number) {
    const set = this.view.lastSet;
    if (!set) return;
    const { profile, changed } = adjustProfile(this.o.exercise, this.profile, report);
    const fixed = correctSet(set, report);
    this.profile = this.tracker.profile = profile;
    this.view = { ...this.view, lastSet: fixed };
    this.o.onProfile?.(profile);
    this.o.onCorrect?.(fixed);
    this.show(changed ? 'Thanks. I fixed the set and adjusted that rule for you.' : 'Thanks. I fixed the set. That rule is already at its safe limit.', 'plain', now, 4);
  }

  finishSet(now: number) {
    if (this.view.phase !== 'train') return;
    const { reps, clean, partial, faults, repFaults } = this.set;
    this.set = { reps: 0, clean: 0, partial: 0, faults: {}, repFaults: [], lastRep: null };
    this.tracker = new FormTracker(this.o.exercise, this.profile);
    this.view = { ...this.view, reps: 0 };
    if (!reps && !partial) return;
    const record: SetRecord = {
      at: Date.now(), exercise: this.o.exercise, goal: this.o.goal, reps, clean, repFaults,
      faults: partial ? { ...faults, partial } : faults,
    };
    this.view = { ...this.view, lastSet: record };
    const fault = topFault(record);
    const advice = fault ? `Next set: ${cueFor(record.exercise, fault[0]).toLowerCase()}.` : 'Great form.';
    this.show(`Set done. ${clean} of ${reps} reps were clean. ${advice}`, fault ? 'plain' : 'good', now, 7);
    this.say(this.view.cue, now, { important: true });
    this.restUntil = this.o.rest ? now + this.o.rest : null;
    this.saidTen = false;
    this.o.onSet(record);
  }

  private checked(now: number, cue: string) {
    if (!this.setup) return this.startTraining(now, `${cue} Start when you are ready.`);
    this.view = { ...this.view, phase: 'setup', reps: 0, ready: true };
    this.show(`${cue} Now do ${SETUP_REPS} slow, full reps so I can learn your range.`, 'good', now, 5);
    this.say(this.view.cue, now, { important: true });
  }

  private startTraining(now: number, cue: string) {
    this.setup = null;
    this.tracker = new FormTracker(this.o.exercise, this.profile);
    this.view = { ...this.view, phase: 'train', reps: 0, ready: true };
    this.show(cue, 'good', now, 4);
    this.say(cue, now, { important: true });
  }

  private readCheck(landmarks: readonly Landmark[] | null, aspect: number, now: number) {
    const { passed, problem } = this.check.update(landmarks, aspect, now);
    this.progress = 0;
    this.view = this.view.ready === !problem ? this.view : { ...this.view, ready: !problem };
    if (passed) this.checked(now, 'Your position is good.');
    else if (now >= this.cueUntil) {
      this.show(problem ?? 'Good. Hold still.', problem ? 'plain' : 'good', now, problem ? 0.6 : 0);
      if (problem) this.say(problem, now, { every: 8 });
    }
  }

  private readSetup(setup: Setup, landmarks: readonly Landmark[] | null, aspect: number, now: number) {
    const out = setup.update(landmarks, aspect, now);
    this.progress = out.progress;
    if (out.ready !== this.view.ready) this.view = { ...this.view, ready: out.ready };
    if (out.profile) {
      this.profile = out.profile;
      this.o.onProfile?.(out.profile);
      return this.startTraining(now, 'Setup is done. I know your range now. Start your set when you are ready.');
    }
    if (out.note) { this.show(out.note, 'bad', now, 3); this.say(out.note, now, { important: true }); }
    else if (out.reps > this.view.reps) { this.show('Good', 'good', now, 1.5); this.say(String(out.reps), now); }
    else if (now >= this.cueUntil) {
      this.show(out.message ?? `Do ${SETUP_REPS} slow, full reps`, 'plain', now, 0);
      if (out.message) this.say(out.message, now, { every: 8 });
    }
    if (out.reps !== this.view.reps) this.view = { ...this.view, reps: out.reps };
  }

  private read(landmarks: readonly Landmark[] | null, aspect: number, now: number) {
    if (this.view.phase === 'check') return this.readCheck(landmarks, aspect, now);
    if (this.view.phase === 'setup' && this.setup) return this.readSetup(this.setup, landmarks, aspect, now);
    const out = this.tracker.update(landmarks, aspect, now);
    this.progress = out.progress;
    this.message = out.message;
    if (out.ready !== this.view.ready) this.view = { ...this.view, ready: out.ready };
    for (const e of out.events) {
      if (e.type === 'rep') {
        this.restUntil = null;
        this.set.reps++;
        this.set.lastRep = now;
        this.set.repFaults.push([...e.faults]);
        for (const f of e.faults) this.set.faults[f] = (this.set.faults[f] ?? 0) + 1;
        this.view = { ...this.view, reps: this.set.reps };
        if (e.clean) { this.set.clean++; this.show('Good rep', 'good', now, 1.5); }
        if (this.set.reps >= this.o.goal) { this.finishSet(now); return; }
        this.say(String(this.set.reps), now);
      } else {
        if (e.type === 'partial') { this.set.partial++; this.set.lastRep = now; }
        this.show(e.cue, 'bad', now, 2.5);
        this.say(e.cue, now, { important: true, every: 5 });
      }
    }
  }

  private show(cue: string, tone: Tone, now: number, seconds: number) {
    if (cue !== this.view.cue || tone !== this.view.tone) this.view = { ...this.view, cue, tone };
    this.cueUntil = now + seconds;
  }

  private say(text: string, now: number, { important = false, every = 0 } = {}) {
    if (every && now - (this.spoken.get(text) ?? -Infinity) < every) return;
    this.spoken.set(text, now);
    this.o.say(text, important);
  }
}
