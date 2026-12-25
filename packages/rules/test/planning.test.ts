import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, exercise, type BodyArea, type Equipment, type Place } from '@coachmate/exercises';
import { addDays, buildWeek, chooseFocus, nextStep, outcome, secondsFor, toDay, weekday, weekStart, type FreeDay, type PlanInput, type SessionItem } from '../src/index.ts';

const MON = '2026-12-21';
const base: PlanInput = { goal: 'muscle', experience: 'beginner', injuries: [], equipment: [], training: 'full', freeDays: [0, 2, 4].map((d) => ({ weekday: d, place: 'gym', minutes: 45 })) };
const days = (list: number[], place: Place = 'gym', minutes = 45): FreeDay[] => list.map((d) => ({ weekday: d, place, minutes }));

test('there are 30 different, complete exercises covering gym, home and office', () => {
  assert.equal(EXERCISES.length, 30);
  assert.equal(new Set(EXERCISES.map((e) => e.id)).size, 30);
  for (const p of ['gym', 'home', 'office'] as const) assert.ok(EXERCISES.filter((e) => e.places.includes(p)).length >= 10, p);
  for (const e of EXERCISES) assert.equal(e.steps.length, 3, e.id);
});

test('every combination of place, injuries, equipment and time gives a usable, safe workout', () => {
  const areas: BodyArea[] = ['neck', 'shoulder', 'wrist_elbow', 'lower_back', 'hip', 'knee', 'ankle'];
  const kits: Equipment[][] = [[], ['dumbbells'], ['band'], ['dumbbells', 'bench', 'band']];
  let checked = 0;
  for (let mask = 0; mask < 128; mask++) for (const equipment of kits) for (const place of ['gym', 'home', 'office'] as const)
    for (const minutes of [5, 10, 20, 45, 60]) for (const training of ['full', 'gentle'] as const) {
      const injuries = areas.filter((_, i) => mask & (1 << i));
      const input = { ...base, injuries, equipment, training, freeDays: days([0, 3], place, minutes) };
      for (const w of buildWeek(MON, input)) {
        checked++;
        const label = JSON.stringify({ injuries, equipment, place, minutes, training });
        assert.ok(w.exercises.length > 0, label);
        assert.equal(new Set(w.exercises.map((x) => x.exerciseId)).size, w.exercises.length, label);
        assert.ok(w.exercises.reduce((n, x) => n + secondsFor(x, exercise(x.exerciseId)), 0) <= w.minutes * 60, label);
        for (const x of w.exercises) {
          const e = exercise(x.exerciseId);
          assert.ok(e.places.includes(place), label);
          assert.ok(!e.avoidFor.some((a) => injuries.includes(a)), `${e.id} ${label}`);
          if (place !== 'gym') assert.ok(e.needs.every((n) => equipment.includes(n)), `${e.id} ${label}`);
          if (training === 'gentle') assert.ok(e.gentle, `${e.id} ${label}`);
        }
      }
    }
  assert.equal(checked, 128 * 4 * 3 * 5 * 2 * 2);
});

test('spread-out days are full body; back-to-back days alternate', () => {
  assert.deepEqual(chooseFocus(days([0, 2, 4]), base), ['full', 'full', 'full']);
  assert.deepEqual(chooseFocus(days([0, 1, 3]), base), ['upper', 'lower', 'full']);
  assert.deepEqual(chooseFocus(days([0, 6]), base), ['upper', 'lower'], 'Sunday and Monday are next to each other');
});
test('beginners get at most 3 strength days, intermediates 5', () => {
  const strength = (i: PlanInput) => chooseFocus(i.freeDays, i).filter((f) => f !== 'mobility').length;
  const all = days([0, 1, 2, 3, 4, 5, 6]);
  assert.equal(strength({ ...base, freeDays: all }), 3);
  assert.equal(strength({ ...base, experience: 'intermediate', freeDays: all }), 5);
});
test('risky screening gives mobility only; locked gives nothing', () => {
  assert.ok(buildWeek(MON, { ...base, training: 'gentle' }).every((w) => w.focus === 'mobility' && w.minutes <= 15));
  assert.deepEqual(buildWeek(MON, { ...base, training: 'locked' }), []);
});
test('beginners never get low-rep heavy sets', () => {
  for (const w of buildWeek(MON, { ...base, goal: 'strength' })) for (const x of w.exercises) assert.ok(x.repMin >= 8);
});
test('a week that has already started only plans the days left', () => {
  assert.deepEqual(buildWeek(MON, base, '2026-12-23').map((w) => w.date), ['2026-12-23', '2026-12-25']);
});
test('the plan is the same every week, so progress can be compared', () => {
  const strip = (s: string) => buildWeek(s, base).map((w) => w.exercises);
  assert.deepEqual(strip(MON), strip(addDays(MON, 7)));
});
test('dates cross months, years and clock changes', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
  assert.equal(weekday('2026-12-27'), 6);
  for (let d = '2026-01-01', i = 0; i < 365; i++) { const n = addDays(d, 1); assert.equal(weekday(n), (weekday(d) + 1) % 7); d = n; }
  assert.equal(toDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

const item = (sets: number, logged: number, status: SessionItem['status'] = 'pending'): SessionItem => ({ exerciseId: 'plank', sets, logged, status });
test('a workout resumes at the first unfinished set', () => {
  assert.deepEqual(nextStep([item(2, 2), item(3, 1)]), { index: 1, setNumber: 2 });
  assert.deepEqual(nextStep([item(2, 1, 'pain'), item(3, 0)]), { index: 1, setNumber: 1 });
  assert.equal(nextStep([item(2, 2), item(3, 0, 'skipped')]), null);
});
test('outcome is honest about what was done', () => {
  assert.equal(outcome([item(2, 2), item(1, 1)]), 'done');
  assert.equal(outcome([item(2, 2), item(1, 0, 'skipped')]), 'partial');
  assert.equal(outcome([item(2, 0, 'skipped')]), 'nothing');
});
