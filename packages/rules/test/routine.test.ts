import test from 'node:test';
import assert from 'node:assert/strict';
import { canSnooze, deskTime, isTime, reminderTimes, shiftTime, toDay, usualTime, type RoutineCheck, type Start } from '../src/index.ts';

const FRI = '2026-12-25', at = (h: number, m = 0, d = 25) => new Date(2026, 11, d, h, m).getTime();
const fridays = ['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25'];
const starts = (...minutes: number[]): Start[] => minutes.map((m, i) => ({ day: fridays[i], minutes: m }));
const base: RoutineCheck = { now: at(7), on: true, days: [{ date: FRI, place: 'gym', usual: '18:30' }], startedToday: false, restingToday: false, sent: [], snoozedUntil: null };
const show = (list: number[]) => list.map((t) => { const d = new Date(t); return `${toDay(d).slice(8)} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; });

test('the answer from sign-up is used until 3 workouts on the same weekday, then their middle start time', () => {
  assert.deepEqual(usualTime(starts(1080, 1090), 4, '07:00'), { time: '07:00', learnedFrom: 0 });
  assert.deepEqual(usualTime(starts(1080, 1140, 1090), 4, '07:00'), { time: '18:10', learnedFrom: 3 });
  assert.deepEqual(usualTime(starts(1080, 1100, 1090, 1110), 4, '18:00'), { time: '18:15', learnedFrom: 4 });
});
test('one very late workout does not move the usual time, and other weekdays never count', () => {
  assert.equal(usualTime(starts(1080, 1080, 1380), 4, '18:00').time, '18:00');
  assert.deepEqual(usualTime(starts(1080, 1090, 1100), 0, '07:00'), { time: '07:00', learnedFrom: 0 });
});
test('start times either side of midnight are close together', () => {
  assert.equal(usualTime(starts(1430, 10, 0), 4, '23:30').time, '00:00');
});
test('only the latest 8 count, so a new habit is learned', () => {
  const list = Array.from({ length: 16 }, (_, i) => ({ day: toDay(new Date(2026, 5, 5 + i * 7)), minutes: i < 8 ? 420 : 1080 }));
  assert.deepEqual(usualTime(list, 4, '12:00'), { time: '18:00', learnedFrom: 8 });
});
test('the reminder comes 15 minutes after the usual time, on planned days only', () => {
  const days = [FRI, '2026-12-28', '2027-01-04'].map((date) => ({ date, place: 'gym' as const, usual: '18:30' }));
  assert.deepEqual(show(reminderTimes({ ...base, days })), ['25 18:45', '28 18:45'], 'and never more than a week ahead');
  assert.deepEqual(show(reminderTimes({ ...base, days: [{ date: FRI, place: 'gym', usual: '23:50' }] })), ['25 23:59']);
});
test('starting a workout, resting or an earlier reminder clears today only', () => {
  const days = [FRI, '2026-12-28'].map((date) => ({ date, place: 'gym' as const, usual: '18:30' }));
  for (const change of [{ startedToday: true }, { restingToday: true }, { sent: [at(6)] }, { now: at(19) }]) assert.deepEqual(show(reminderTimes({ ...base, days, ...change })), ['28 18:45'], JSON.stringify(change));
  assert.deepEqual(reminderTimes({ ...base, on: false, snoozedUntil: at(19) }), []);
});
test('there are never more than 2 a day, however often the plan or the time changes', () => {
  // Works like the app: what was scheduled is remembered, and counts as sent once its time has come.
  let log: number[] = [], snoozedUntil: number | null = null;
  for (let minute = 0; minute < 1440; minute += 5) {
    const now = at(0, minute), check = { ...base, now, sent: log.filter((t) => t <= now), days: [{ date: FRI, place: 'gym' as const, usual: shiftTime('00:00', minute - minute % 60) }] };
    if (canSnooze(check, now + 30 * 60_000) && (!snoozedUntil || snoozedUntil <= now)) snoozedUntil = now + 30 * 60_000;
    log = [...check.sent, ...reminderTimes({ ...check, snoozedUntil })];
  }
  assert.equal(log.length, 2, show(log).join());
});
test('"remind me later" works once, for today, and never after a workout has started', () => {
  const later = at(19, 15), c = { ...base, now: at(18, 45), sent: [at(18, 45)] };
  assert.equal(canSnooze(c, later), true);
  assert.deepEqual(show(reminderTimes({ ...c, snoozedUntil: later })), ['25 19:15']);
  assert.equal(canSnooze({ ...c, now: at(19, 16), sent: [at(18, 45), later] }, at(19, 46)), false);
  assert.equal(canSnooze({ ...c, startedToday: true }, later), false);
  assert.equal(canSnooze({ ...c, now: at(23, 45) }, at(0, 15, 26)), false, 'not past midnight');
});
test('times are checked, and desk workouts are asked about in work hours', () => {
  assert.deepEqual(['07:05', '23:59', '24:00', '7:00', '12:60', null].map(isTime), [true, true, false, false, false, false]);
  assert.equal(deskTime('09:00', '18:00'), '15:45');
  assert.equal(deskTime('22:00', '06:00'), '04:00');
});
