// When the user usually trains, and when to ask if they are coming.
import { LIMITS } from '@coachmate/config';
import type { Place } from '@coachmate/exercises';
import { addDays, fromDay, toDay, weekday, type Day } from './dates.ts';

const DAY = 1440, { learnAfter, remember, lateMinutes } = LIMITS.routine;
export const isTime = (x: unknown): x is string => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
export const toMinutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const showTime = (total: number) => { const t = ((Math.round(total) % DAY) + DAY) % DAY; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
export const shiftTime = (hhmm: string, by: number) => showTime(toMinutes(hhmm) + by);

export type Start = { day: Day; minutes: number }; // minutes after midnight, on the user's own clock
export type Usual = { time: string; learnedFrom: number }; // learnedFrom 0: the time given at sign-up

// The middle start time of recent workouts on this weekday, once there are enough. starts: oldest first.
export function usualTime(starts: Start[], day: number, asked: string): Usual {
  const same = starts.filter((s) => weekday(s.day) === day).slice(-remember);
  if (same.length < learnAfter) return { time: asked, learnedFrom: 0 };
  // Measured from the latest start, so 23:50 and 00:10 are 20 minutes apart and not a whole day.
  const from = same.at(-1)!.minutes, gaps = same.map((s) => ((s.minutes - from + DAY * 1.5) % DAY) - DAY / 2).sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2), gap = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return { time: showTime(from + gap), learnedFrom: same.length };
}
// A desk workout belongs in work hours, not at gym time.
export function deskTime(workStart: string, workEnd: string): string {
  const start = toMinutes(workStart), span = (toMinutes(workEnd) - start + DAY) % DAY;
  return showTime(Math.round((start + span * 0.75) / 15) * 15);
}

export type RoutineCheck = {
  now: number; on: boolean;
  days: { date: Day; place: Place; usual: string }[]; // planned workouts that are not done yet
  startedToday: boolean; restingToday: boolean;
  sent: number[];             // reminders whose time has already come
  snoozedUntil: number | null;
};
// Set ahead of time on the phone, because the app may be closed by then. Starting a workout clears today's.
export function reminderTimes(c: RoutineCheck): number[] {
  if (!c.on) return [];
  const today = toDay(new Date(c.now)), sentToday = c.sent.filter((t) => toDay(new Date(t)) === today).length, out = new Set<number>();
  for (const { date, usual } of c.days) {
    if (date < today || date >= addDays(today, LIMITS.reminders.daysAhead)) continue;
    if (date === today && (c.startedToday || c.restingToday || sentToday > 0)) continue;
    // Late evenings stop at 23:59, so a reminder never counts for the next day.
    const d = fromDay(date), at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.min(DAY - 1, toMinutes(usual) + lateMinutes)).getTime();
    if (at > c.now) out.add(at);
  }
  if (c.snoozedUntil && canSnooze(c, c.snoozedUntil)) out.add(c.snoozedUntil);
  return [...out].sort((a, b) => a - b);
}
// The user asked to be reminded again. It still counts towards the day's limit.
export function canSnooze(c: RoutineCheck, until: number): boolean {
  const today = toDay(new Date(c.now)), sentToday = c.sent.filter((t) => toDay(new Date(t)) === today).length;
  return c.on && until > c.now && toDay(new Date(until)) === today && sentToday < LIMITS.reminders.maxPerDay && !c.startedToday && !c.restingToday && c.days.some((d) => d.date === today);
}
