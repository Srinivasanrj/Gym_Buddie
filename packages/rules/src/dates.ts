// Dates are local calendar days written as YYYY-MM-DD, so time zones never move a workout.
export type Day = string;

export const toDay = (d: Date): Day =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromDay = (day: Day): Date => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (day: Day, n: number): Day => { const d = fromDay(day); return toDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
// 0 = Monday ... 6 = Sunday
export const weekday = (day: Day): number => (fromDay(day).getDay() + 6) % 7;
export const weekStart = (day: Day): Day => addDays(day, -weekday(day));
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
