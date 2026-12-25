// Builds a week of workouts from the user's answers. Same answers, same plan.
import { LIMITS } from '@coachmate/config';
import { EXERCISES, type BodyArea, type Equipment, type Exercise, type Pattern, type Place } from '@coachmate/exercises';
import { addDays, type Day } from './dates.ts';
import type { Training } from './safety.ts';

export type Goal = 'strength' | 'muscle' | 'lose_weight' | 'health';
export type Experience = 'beginner' | 'intermediate';
export type FreeDay = { weekday: number; place: Place; minutes: number };
export type PlanInput = {
  goal: Goal;
  experience: Experience;
  injuries: BodyArea[];
  equipment: Equipment[];   // what the user has at home or at work; a gym is assumed to have everything
  freeDays: FreeDay[];
  training: Training;
};
export type PlannedExercise = { exerciseId: string; sets: number; repMin: number; repMax: number; restSeconds: number };
export type PlannedWorkout = { date: Day; place: Place; focus: Focus; minutes: number; exercises: PlannedExercise[] };
export type Focus = 'full' | 'upper' | 'lower' | 'office' | 'mobility';

export const FOCUS_NAMES: Record<Focus, string> = { full: 'Full body', upper: 'Upper body', lower: 'Legs and core', office: 'Desk break', mobility: 'Easy mobility' };

const ORDER: Record<Focus, Pattern[]> = {
  full: ['legs', 'push', 'pull', 'hinge', 'core'],
  upper: ['push', 'pull', 'push', 'pull', 'core'],
  lower: ['legs', 'hinge', 'legs', 'core', 'hinge'],
  office: ['legs', 'push', 'mobility', 'pull', 'core', 'mobility'],
  mobility: ['mobility', 'warmup', 'mobility', 'mobility', 'mobility'],
};

export function available(e: Exercise, place: Place, input: PlanInput): boolean {
  return e.places.includes(place)
    && (place === 'gym' || e.needs.every((n) => input.equipment.includes(n)))
    && !e.avoidFor.some((a) => input.injuries.includes(a))
    && (input.training !== 'gentle' || e.gentle === true);
}

export function prescribe(e: Exercise, input: PlanInput, focus: Focus): PlannedExercise {
  if (e.pattern === 'warmup' && focus !== 'mobility') return { exerciseId: e.id, sets: 1, repMin: 120, repMax: 180, restSeconds: 0 };
  if (e.measure === 'seconds') {
    const easy = e.pattern !== 'core';
    return { exerciseId: e.id, sets: focus === 'office' ? 1 : 2, repMin: easy ? 30 : 20, repMax: easy ? 45 : 40, restSeconds: easy ? 15 : 45 };
  }
  const sets = focus === 'office' ? 1 : input.experience === 'beginner' ? 2 : 3;
  // Low-rep strength work is only for people with experience, on weighted exercises.
  const [repMin, repMax] = input.goal === 'strength' && input.experience === 'intermediate' && e.usesWeight ? [5, 8]
    : input.goal === 'strength' || input.goal === 'muscle' ? [8, 12] : [10, 15];
  const restSeconds = focus === 'office' ? 20 : input.goal === 'strength' ? 120 : input.goal === 'muscle' ? 90 : 60;
  return { exerciseId: e.id, sets, repMin, repMax, restSeconds };
}

export function secondsFor(p: PlannedExercise, e: Exercise): number {
  const work = (e.measure === 'seconds' ? p.repMax : p.repMax * LIMITS.secondsPerRep) * (e.perSide ? 2 : 1);
  return LIMITS.setupSeconds + p.sets * work + (p.sets - 1) * p.restSeconds;
}

export function buildWorkout(date: Day, day: FreeDay, focus: Focus, variant: number, input: PlanInput): PlannedWorkout {
  const minutes = focus === 'mobility' ? Math.min(day.minutes, LIMITS.gentleMaxMinutes) : day.minutes;
  const usable = EXERCISES.filter((e) => available(e, day.place, input));
  const chosen: PlannedExercise[] = [];
  let left = minutes * 60;
  const add = (pattern: Pattern): boolean => {
    const options = usable
      .filter((e) => e.pattern === pattern && !chosen.some((c) => c.exerciseId === e.id))
      .sort((a, b) => b.needs.length - a.needs.length); // prefer equipment the user has
    if (!options.length) return false;
    const e = options[variant % Math.min(options.length, 2)];
    const p = prescribe(e, input, focus);
    const seconds = secondsFor(p, e);
    if (seconds > left) return false;
    chosen.push(p);
    left -= seconds;
    return true;
  };
  const strength = focus !== 'mobility' && focus !== 'office';
  if (strength && minutes >= LIMITS.warmUpMinMinutes) add('warmup');
  for (const pattern of [...ORDER[focus], ...ORDER[focus]]) add(pattern);
  // Injuries can rule out nearly everything, so there is always something gentle to do.
  if (!chosen.some((c) => usable.find((e) => e.id === c.exerciseId)!.pattern !== 'warmup')) for (const p of ORDER.mobility) add(p);
  return { date, place: day.place, focus, minutes, exercises: chosen };
}

// The focus for each free day, in weekday order.
export function chooseFocus(days: FreeDay[], input: PlanInput): Focus[] {
  if (input.training !== 'full') return days.map(() => 'mobility');
  const strengthIdx = days.flatMap((d, i) => (d.place === 'office' ? [] : [i]));
  const max = LIMITS.strengthDays[input.experience];
  // Spread the strength days out when there are more free days than the limit.
  const keep = new Set(strengthIdx.length <= max ? strengthIdx
    : Array.from({ length: max }, (_, k) => strengthIdx[Math.floor((k * strengthIdx.length) / max)]));
  const heavy = new Set([...keep].map((i) => days[i].weekday));
  let upper = false;
  return days.map((d, i) => {
    if (d.place === 'office') return 'office';
    if (!keep.has(i)) return 'mobility';
    // Back-to-back days alternate upper and lower, so the same muscles get a day off.
    const nextTo = heavy.has((d.weekday + 6) % 7) || heavy.has((d.weekday + 1) % 7);
    if (!nextTo) return 'full';
    upper = !upper;
    return upper ? 'upper' : 'lower';
  });
}

// from: leave out days before this one, for a week that has already started.
export function buildWeek(start: Day, input: PlanInput, from: Day = start): PlannedWorkout[] {
  if (input.training === 'locked') return [];
  const days = [...input.freeDays].sort((a, b) => a.weekday - b.weekday);
  const focus = chooseFocus(days, input);
  const seen: Partial<Record<Focus, number>> = {};
  return days.map((day, i) => {
    const variant = seen[focus[i]] ?? 0;
    seen[focus[i]] = variant + 1;
    return buildWorkout(addDays(start, day.weekday), day, focus[i], variant, input);
  }).filter((w) => w.date >= from);
}
