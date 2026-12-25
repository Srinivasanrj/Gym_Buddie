// An offer to move a day the user keeps missing.
import { LIMITS } from '@coachmate/config';
import { addDays, WEEKDAYS, weekday, type Day } from './dates.ts';
import { FOCUS_NAMES, type Focus } from './planning.ts';

const R = LIMITS.reminders;
export type Offer = { workoutId: string; from: Day; to: Day; line: string };
type Slot = { id: string; date: Day; focus: Focus; status: string };
// "You missed two Mondays. Shall I move leg day to Tuesday?" excused: days that must not count, such as a medical pause.
export function moveOffer(plan: Slot[], otherWorkouts: Day[], excused: Day[], today: Day): Offer | null {
  const missed = (day: Day) => plan.some((w) => w.date === day && w.status === 'planned') && !plan.some((w) => w.date === day && w.status !== 'planned') && !otherWorkouts.includes(day) && !excused.includes(day);
  for (const next of plan.filter((w) => w.status === 'planned' && w.date >= today && w.date < addDays(today, 7)).sort((a, b) => a.date.localeCompare(b.date))) {
    if (!Array.from({ length: R.missedInARow }, (_, n) => addDays(next.date, -7 * (n + 1))).every(missed)) continue;
    const taken = new Set(plan.map((w) => w.date));
    const to = [1, 2, 3].map((n) => addDays(next.date, n)).find((d) => !taken.has(d));
    if (!to) continue;
    const day = WEEKDAYS[weekday(next.date)];
    return { workoutId: next.id, from: next.date, to, line: `You missed two ${day}s. Shall I move ${FOCUS_NAMES[next.focus].toLowerCase()} to ${WEEKDAYS[weekday(to)]}?` };
  }
  return null;
}
