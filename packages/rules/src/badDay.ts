// Notices when a workout is much harder than usual, so the coach can ask about it.
// It never claims to know why: only the user's own answer is saved as a cause.
import { LIMITS } from '@coachmate/config';
import type { PastSession, PastSet } from './weights.ts';

const B = LIMITS.badDay;

export const CAUSES = [
  { id: 'food', label: 'Heavy or oily food' },
  { id: 'sleep', label: 'Slept badly' },
  { id: 'stress', label: 'Stressed' },
  { id: 'water', label: 'Not enough water' },
  { id: 'pain', label: 'Something hurts' },
  { id: 'other', label: 'Not sure' },
] as const;
export type Cause = (typeof CAUSES)[number]['id'];
export type CheckInAnswer = Cause | 'fine';

const median = (list: number[]) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// What the user normally manages for this same set, at this weight or a heavier one.
export function usualReps(set: PastSet, past: PastSession[]): number | null {
  const usual = past.filter((s) => !s.lightened).flatMap((s) => s.sets.filter((x) => x.setNo === set.setNo
    && (set.weightKg === null ? x.weightKg === null : x.weightKg !== null && x.weightKg >= set.weightKg - 0.1)).map((x) => x.reps));
  return usual.length < B.minSessions ? null : median(usual);
}
export function fewerReps(set: PastSet, past: PastSession[]): boolean {
  if (set.repsLeft !== null && set.repsLeft >= B.easyRepsLeft) return false;
  const normal = usualReps(set, past);
  return normal !== null && set.reps <= normal * (1 - B.repDrop) && normal - set.reps >= B.minRepsFewer;
}

export function usualRest(past: PastSession[]): number | null {
  const rests = past.filter((s) => !s.lightened).map((s) => s.sets.flatMap((x) => (x.restSeconds === null || x.restSeconds > B.ignoreRestOver ? [] : [x.restSeconds]))).filter((r) => r.length);
  return rests.length < B.minSessions ? null : median(rests.flat());
}
export function longRest(restSeconds: number | null, past: PastSession[]): boolean {
  if (restSeconds === null || restSeconds > B.ignoreRestOver) return false;
  const normal = usualRest(past);
  return normal !== null && restSeconds >= normal * B.restRatio && restSeconds - normal >= B.restExtraSeconds;
}

// done: every set of this workout so far, each with the past of its own exercise. The newest set is last.
export type HardDay = { noticed: 'reps' | 'rest'; value: number; usual: number };
export function hardDay(done: { set: PastSet; past: PastSession[] }[]): HardDay | null {
  const newest = done.at(-1);
  if (!newest) return null;
  if (fewerReps(newest.set, newest.past)) return { noticed: 'reps', value: newest.set.reps, usual: usualReps(newest.set, newest.past)! };
  const long = done.filter((d) => longRest(d.set.restSeconds, d.past)), last = long.at(-1);
  return last && long.length >= B.longRests ? { noticed: 'rest', value: last.set.restSeconds!, usual: usualRest(last.past)! } : null;
}

// A cause the user has confirmed often enough to ask about first. Still only a question.
export function likelyCause(answers: CheckInAnswer[]): Cause | null {
  const counts = CAUSES.filter((c) => c.id !== 'pain' && c.id !== 'other').map((c) => ({ id: c.id, n: answers.filter((a) => a === c.id).length }));
  const best = counts.reduce((a, b) => (b.n > a.n ? b : a));
  return best.n >= B.sameCause ? best.id : null;
}

export function askLine(guess: Cause | null): string {
  if (!guess) return 'You seem low on energy. What happened?';
  const was: Partial<Record<Cause, string>> = { food: 'heavy food', sleep: 'poor sleep', stress: 'stress', water: 'too little water' };
  return `This looks harder than usual. A few times before, you told me it was ${was[guess]}. Could it be that today?`;
}

// What the coach will do about an answer, shown before the user confirms it.
export function checkInPlan(answer: CheckInAnswer): { plan: string; why: string } {
  if (answer === 'fine') return { plan: 'The plan stays as it is.', why: 'Good to know. Tell me if that changes.' };
  if (answer === 'pain') return { plan: 'Stop this exercise.', why: 'I will skip it and make the rest lighter. If the pain stays, see a doctor before you train again.' };
  const why: Record<Exclude<Cause, 'pain'>, string> = {
    food: 'A big meal just before training can slow you down. Next time, try leaving 2 to 3 hours.',
    sleep: 'Short sleep can make weights feel heavier. Try to get to bed earlier tonight.',
    stress: 'Take two slow minutes first. An easy set still counts.',
    water: 'Drink some water and take a short break before you start.',
    other: 'That is fine. Everyone has slow days, and I will watch for a pattern.',
  };
  return { plan: 'Lighter from here: fewer sets, longer rests.', why: why[answer] };
}

// What is left of the workout, made easier. Sets already done are never taken away.
export function lightenSets(sets: number, logged: number): number {
  return Math.max(1, logged, sets - 1);
}
