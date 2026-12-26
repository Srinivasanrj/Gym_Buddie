// Lets the AI choose between exercises the rules already allow. Sets, reps, rest and weights stay with the rules.
import { EXERCISES, exercise } from '@coachmate/exercises';
import { available, prescribe, secondsFor, type PlanInput, type PlannedWorkout } from './planning.ts';

export type Slot = { now: string; options: string[] };
// For each exercise in a workout: what could stand in its place without breaking a rule.
export function slotsFor(w: PlannedWorkout, input: PlanInput): Slot[] {
  return w.exercises.map(({ exerciseId: now }) => ({ now, options: EXERCISES.filter((e) => e.id === now || (e.pattern !== 'warmup' && e.pattern === exercise(now).pattern && available(e, w.place, input))).map((e) => e.id) }));
}
export const goodChoice = (slots: readonly Slot[], picks: readonly string[]) => picks.length === slots.length && new Set(picks).size === picks.length && picks.every((id, i) => slots[i].options.includes(id));

// Puts the exercises someone's own plan names into the places where the rules allow them. Every other place keeps its exercise.
export function picksFrom(slots: readonly Slot[], wanted: readonly string[]): string[] {
  const picks = slots.map((s) => s.now), kept = new Set(picks.filter((id) => wanted.includes(id)));
  for (const id of wanted) {
    if (picks.includes(id)) continue;
    const i = slots.findIndex((s, at) => !kept.has(picks[at]) && s.options.includes(id));
    if (i >= 0) { picks[i] = id; kept.add(id); }
  }
  return picks;
}

// null when a choice is not allowed, changes nothing, or makes the workout longer than the time there is.
export function withChoices(w: PlannedWorkout, picks: readonly string[], input: PlanInput): PlannedWorkout | null {
  if (!goodChoice(slotsFor(w, input), picks) || picks.every((id, i) => id === w.exercises[i].exerciseId)) return null;
  const exercises = picks.map((id, i) => (id === w.exercises[i].exerciseId ? w.exercises[i] : prescribe(exercise(id), input, w.focus)));
  const time = (list: PlannedWorkout['exercises']) => list.reduce((n, p) => n + secondsFor(p, exercise(p.exerciseId)), 0);
  return time(exercises) <= Math.max(w.minutes * 60, time(w.exercises)) ? { ...w, exercises } : null;
}
