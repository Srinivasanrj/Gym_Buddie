import type { Item, PlanExercise, SetLog, Units, Workout } from '../db/types';
import { exercise, type Place } from '@coachmate/exercises';
import { FOCUS_NAMES, fromDay, showWeight, WEEKDAYS, weekday, type Day } from '@coachmate/rules';

export const PLACES: Record<Place, string> = { gym: 'Gym', home: 'Home', office: 'Office' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const showDay = (day: Day) => `${WEEKDAYS[weekday(day)]} ${fromDay(day).getDate()} ${MONTHS[fromDay(day).getMonth()]}`;
export const workoutName = (w: Pick<Workout, 'title' | 'focus' | 'kind'>) => w.title ?? (w.kind === 'plan' ? FOCUS_NAMES[w.focus] : { lazy: 'Short home workout', busy: 'Desk workout', tired: 'Light stretch', free: 'Camera session' }[w.kind]);
export const monthName = (day: Day) => `${MONTHS[fromDay(day).getMonth()]} ${fromDay(day).getFullYear()}`;
export const clockTime = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function target(p: PlanExercise | Item): string {
  const e = exercise(p.exerciseId);
  return `${e.measure === 'seconds' ? `${p.repMin === p.repMax ? '' : `${p.repMin}–`}${p.repMax} seconds` : `${p.repMax} reps`}${e.perSide ? ' each side' : ''}`;
}
export function showSet(l: Pick<SetLog, 'weightKg' | 'reps'>, exerciseId: string, units: Units): string {
  const amount = exercise(exerciseId).measure === 'seconds' ? `${l.reps} s` : `${l.reps} ${l.reps === 1 ? 'rep' : 'reps'}`;
  return l.weightKg === null ? amount : `${showWeight(l.weightKg, units)} ${units} × ${l.reps}`;
}
