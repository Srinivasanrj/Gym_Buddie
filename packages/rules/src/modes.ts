// What to do when the planned workout does not fit the day.
import { LIMITS } from '@coachmate/config';
import { EXERCISES } from '@coachmate/exercises';
import { addDays, type Day } from './dates.ts';
import type { CoachStyle } from './lines.ts';
import { available, buildWorkout, type PlanInput, type PlannedWorkout } from './planning.ts';

export type DayMode = 'lazy' | 'busy' | 'tired';

// lazy: 10 minutes at home with no equipment. busy: 3 minutes at a desk. tired: 5 minutes of light stretching.
export function quickWorkout(mode: DayMode, date: Day, input: PlanInput): PlannedWorkout {
  if (mode === 'lazy') {
    return buildWorkout(date, { weekday: 0, place: 'home', minutes: LIMITS.lazyMinutes }, input.training === 'full' ? 'full' : 'mobility', 0, { ...input, equipment: [] });
  }
  const place = mode === 'busy' ? 'office' : 'home', [repMin, repMax] = mode === 'busy' ? [30, 40] : [45, 60];
  const moves = EXERCISES.filter((e) => e.pattern === 'mobility' && available(e, place, { ...input, training: 'gentle' })).slice(0, mode === 'busy' ? 3 : 4);
  return {
    date, place, focus: mode === 'busy' ? 'office' : 'mobility', minutes: mode === 'busy' ? 3 : LIMITS.stretchMinutes,
    exercises: moves.map((e) => ({ exerciseId: e.id, sets: moves.length === 1 ? 3 : 1, repMin, repMax, restSeconds: 0 })),
  };
}

export function quickLine(mode: DayMode, style: CoachStyle): string {
  if (mode === 'tired') return 'Recovery is part of the plan. A light stretch for five minutes, or just rest today. Which one feels better?'; // never joked about
  return mode === 'lazy'
    ? { friendly: 'Happens to everyone. Ten easy minutes at home still counts. I will talk you through it.', strict: 'Ten minutes at home. No equipment. I will lead.', funny: 'Okay, bed mode, I see you. Ten minutes at home and we call it a win.' }[style]
    : { friendly: 'Say less. Three minutes, right where you are. I will talk you through it.', strict: 'Three minutes, right where you are. I will lead.', funny: 'Busy era, got it. Three minutes, right where you are, then back to it.' }[style];
}

// Where to move today's workout: a day in the next six with nothing planned, away from other workouts if possible.
export function moveTo(today: Day, planned: Day[]): Day | null {
  const taken = new Set(planned.filter((d) => d !== today));
  const free = [1, 2, 3, 4, 5, 6].map((n) => addDays(today, n)).filter((d) => !taken.has(d));
  return free.find((d) => !taken.has(addDays(d, -1)) && !taken.has(addDays(d, 1))) ?? free[0] ?? null;
}
