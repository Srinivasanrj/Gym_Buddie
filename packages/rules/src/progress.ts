// Turns saved sets into progress. Praises strength and effort, and never comments on the body.
import { LIMITS } from '@coachmate/config';
import { addDays, weekStart, type Day } from './dates.ts';

export type DaySet = { day: Day; kg: number | null; reps: number };
export type WeekBest = { week: Day; kg: number | null; reps: number };
export const PROGRESS_WEEKS = 6;

const better = (a: Pick<DaySet, 'kg' | 'reps'>, b: Pick<DaySet, 'kg' | 'reps'>) => (a.kg ?? 0) - (b.kg ?? 0) || a.reps - b.reps;
export const bestSet = <S extends Pick<DaySet, 'kg' | 'reps'>>(sets: S[]): S | null => sets.reduce<S | null>((top, s) => (!top || better(s, top) > 0 ? s : top), null);

// The best set of each week with training, oldest first. Empty weeks are left out, not shown as zero.
export function weeklyBests(sets: DaySet[], today: Day): WeekBest[] {
  const from = addDays(weekStart(today), -7 * (PROGRESS_WEEKS - 1));
  return Array.from({ length: PROGRESS_WEEKS }, (_, n) => addDays(from, 7 * n)).flatMap((week) => {
    const top = bestSet(sets.filter((s) => s.reps > 0 && weekStart(s.day) === week));
    return top ? [{ week, kg: top.kg, reps: top.reps }] : [];
  });
}
const weeksBetween = (a: Day, b: Day) => { let n = 0; for (let d = a; d < b; d = addDays(d, 7)) n++; return n; };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Only good news that is really in the data. A slower week is never pointed out.
export function progressLine(bests: WeekBest[], workouts: number): string {
  const first = bests[0], last = bests.at(-1);
  if (first && last && first !== last) {
    const ago = `${count(weeksBetween(first.week, last.week), 'week')} earlier`;
    if (first.kg && last.kg && last.kg > first.kg) return `You lift ${Math.round((last.kg / first.kg - 1) * 100)}% more than ${ago}`;
    if ((first.kg ?? 0) === (last.kg ?? 0) && last.reps > first.reps) return `${count(last.reps - first.reps, 'more rep')} than ${ago}`;
  }
  return workouts ? `${count(workouts, 'workout')} done. That is real effort.` : 'Your first workout starts your progress';
}

export const nextPhoto = (last: Day | null): Day | null => (last ? addDays(last, LIMITS.photoEveryDays) : null);

export const METRICS = [
  { id: 'weight', label: 'Body weight' }, { id: 'waist', label: 'Waist' }, { id: 'chest', label: 'Chest' }, { id: 'hips', label: 'Hips' }, { id: 'arm', label: 'Upper arm' }, { id: 'thigh', label: 'Thigh' },
] as const;
export type MetricId = (typeof METRICS)[number]['id'];
export const metricUnit = (id: MetricId, units: 'kg' | 'lb') => (id === 'weight' ? units : units === 'kg' ? 'cm' : 'in');
const factor = (id: MetricId, units: 'kg' | 'lb') => (units === 'kg' ? 1 : id === 'weight' ? 0.45359237 : 2.54);
// Saved in kg and cm, shown in the user's units.
export const metricToSave = (id: MetricId, value: number, units: 'kg' | 'lb') => value * factor(id, units);
export const showMetric = (id: MetricId, saved: number, units: 'kg' | 'lb') => Math.round((saved / factor(id, units)) * 10) / 10;
export const metricOk = (id: MetricId, saved: number) => (id === 'weight' ? saved >= 25 && saved <= 400 : saved >= 10 && saved <= 300);
