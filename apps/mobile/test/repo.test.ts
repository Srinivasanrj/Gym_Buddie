import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { addDays, SCREENING, type ScreeningAnswers, toDay } from '@coachmate/rules';
import { openRepo } from '../src/db/repo.ts';
import { MIGRATIONS, TABLES } from '../src/db/schema.ts';
import type { Answers, Db } from '../src/db/types.ts';

const MON = '2026-12-21', FRI = '2026-12-25';
const no = Object.fromEntries(SCREENING.map((q) => [q.id, false])) as ScreeningAnswers;
const answers: Answers = {
  name: "O'Neil", birthYear: 1990, heightCm: 175, weightKg: 80, units: 'kg', goal: 'muscle', experience: 'beginner', coachStyle: 'friendly',
  workStart: '09:00', workEnd: '18:00', gymTime: '18:30', screening: no, injuries: ['knee'], equipment: ['dumbbells'],
  freeDays: [{ weekday: 0, place: 'gym', minutes: 45 }, { weekday: 2, place: 'office', minutes: 10 }, { weekday: 4, place: 'home', minutes: 30 }],
};
function wrap(raw: DatabaseSync): Db {
  return {
    exec: async (sql) => { raw.exec(sql); },
    run: async (sql, p = []) => { raw.prepare(sql).run(...p); },
    all: async <T>(sql: string, p: (string | number | null)[] = []) => raw.prepare(sql).all(...p).map((r) => ({ ...r })) as T[],
    tx: async (work) => { raw.exec('BEGIN'); try { const r = await work(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
  };
}
async function setup(path = ':memory:', save = true, today = MON) {
  const raw = new DatabaseSync(path), clock = { t: 1_800_000_000_000 };
  raw.exec('PRAGMA foreign_keys = ON');
  const repo = await openRepo(wrap(raw), randomUUID, () => clock.t);
  if (save) await repo.saveAnswers(answers, today);
  return { raw, repo, clock };
}
const log = (setNo: number, reps = 10, weightKg: number | null = 5) => ({ setNo, reps, weightKg, repsLeft: 2 });

test('answers are saved and make a plan for this week and next', async () => {
  const { repo } = await setup();
  const u = (await repo.getUser())!;
  assert.deepEqual([u.name, u.screening, u.injuries, u.freeDays.length], ["O'Neil", 'ok', ['knee'], 3]);
  assert.deepEqual((await repo.getWeek(MON)).map((w) => [w.date, w.place]), [[MON, 'gym'], ['2026-12-23', 'office'], [FRI, 'home']]);
  assert.equal((await repo.getWeek(addDays(MON, 7))).length, 3);
});
test('unanswered health questions cannot be saved, and nothing is left half-saved', async () => {
  const { repo } = await setup(undefined, false);
  await assert.rejects(repo.saveAnswers({ ...answers, screening: { heart: false } }, MON), /health question/);
  assert.equal(await repo.getUser(), null);
});
test('planning again does not duplicate workouts, and new weeks are added', async () => {
  const { repo } = await setup();
  await Promise.all([repo.ensurePlans(MON), repo.ensurePlans(MON)]);
  assert.equal((await repo.getWeek(MON)).length, 3);
  await repo.ensurePlans(addDays(MON, 7));
  assert.equal((await repo.getWeek(addDays(MON, 14))).length, 3);
});
test('a workout survives closing the app in the middle', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'coachmate-')), file = join(dir, 'a.db');
  try {
    const a = await setup(file);
    const id = await a.repo.startSession((await a.repo.getWeek(MON))[0].id);
    const item = (await a.repo.getSession(id))!.items[0];
    await a.repo.logSet(id, item, log(1), null);
    a.raw.close();
    const b = await setup(file, false);
    assert.equal(await b.repo.activeSession(), id);
    const s = (await b.repo.getSession(id))!;
    assert.deepEqual(s.items[0].logs, [{ ...log(1), countedBy: 'user' }]);
    assert.equal(s.restUntil, a.clock.t + item.restSeconds * 1000);
    b.raw.close();
  } finally { rmSync(dir, { recursive: true }); }
});
test('double taps start one workout and log one set', async () => {
  const { repo } = await setup();
  const w = (await repo.getWeek(MON))[0];
  const [x, y] = await Promise.all([repo.startSession(w.id), repo.startSession(w.id)]);
  assert.equal(x, y);
  const item = (await repo.getSession(x))!.items[0];
  const both = await Promise.allSettled([repo.logSet(x, item, log(1), null), repo.logSet(x, item, log(1), null)]);
  assert.deepEqual(both.map((r) => r.status), ['fulfilled', 'rejected']);
  assert.equal((await repo.getSession(x))!.items[0].logs.length, 1);
});
test('finished, partial and empty workouts get the right status', async () => {
  const { repo } = await setup();
  const [gym, office, home] = await repo.getWeek(MON);
  let id = await repo.startSession(gym.id);
  for (const item of (await repo.getSession(id))!.items) for (let n = 1; n <= item.sets; n++) await repo.logSet(id, item, log(n), null);
  await repo.endSession(id, 'finished');
  id = await repo.startSession(office.id);
  await repo.logSet(id, (await repo.getSession(id))!.items[0], log(1, 12, null), null);
  await repo.endSession(id, 'ended_early');
  id = await repo.startSession(home.id);
  await repo.endSession(id, 'ended_early');
  assert.deepEqual((await repo.getWeek(MON)).map((w) => w.status), ['done', 'partial', 'planned']);
  assert.equal(await repo.activeSession(), null);
});
test('an urgent symptom ends the workout and blocks training until resolved, even after a restart', async () => {
  const { repo, raw } = await setup();
  const [w, next] = await repo.getWeek(MON);
  const id = await repo.startSession(w.id);
  await repo.reportSafety('chest_pain', id);
  assert.equal((await repo.getSession(id))!.endReason, 'chest_pain');
  await assert.rejects(repo.startSession(next.id), /medically checked/);
  const again = await openRepo(wrap(raw), randomUUID);
  assert.equal((await again.getUser())!.urgent!.symptom, 'chest_pain');
  await assert.rejects(again.startSession(next.id), /medically checked/);
  await again.resolveUrgent();
  assert.ok(await again.startSession(next.id));
});
test('risky answers give a gentle plan until a doctor clears the user', async () => {
  const { repo } = await setup(undefined, false);
  await repo.saveAnswers({ ...answers, screening: { ...no, heart: true } }, MON);
  assert.ok((await repo.getWeek(MON)).every((w) => w.focus === 'mobility'));
  await repo.doctorCleared(MON);
  assert.equal((await repo.getUser())!.screening, 'cleared');
  assert.ok((await repo.getWeek(MON)).some((w) => w.focus === 'full'));
});
test('changing answers keeps finished workouts and replaces the rest', async () => {
  const { repo, clock } = await setup();
  const [gym] = await repo.getWeek(MON);
  const id = await repo.startSession(gym.id);
  await repo.logSet(id, (await repo.getSession(id))!.items[0], log(1), null);
  await repo.endSession(id, 'ended_early');
  clock.t += 1000;
  await repo.saveAnswers({ ...answers, freeDays: [0, 1].map((weekday) => ({ weekday, place: 'home' as const, minutes: 20 })) }, MON);
  assert.deepEqual((await repo.getWeek(MON)).map((w) => [w.date, w.place, w.status]), [[MON, 'gym', 'partial'], ['2026-12-22', 'home', 'planned']]);
});
test('changing answers during a workout keeps that workout', async () => {
  const { repo } = await setup();
  const id = await repo.startSession((await repo.getWeek(MON))[0].id);
  await repo.saveAnswers({ ...answers, freeDays: [{ weekday: 0, place: 'home', minutes: 20 }] }, MON);
  const week = await repo.getWeek(MON);
  assert.equal(week.length, 1);
  assert.equal(week[0].id, (await repo.getSession(id))!.workoutId);
});
test('another exercise of the workout can be done now, and nothing else changes', async () => {
  const { repo } = await setup();
  const id = await repo.startSession((await repo.getWeek(MON))[0].id), before = (await repo.getSession(id))!.items;
  await repo.logSet(id, before[0], log(1), null);
  await repo.doNow(id, before[2].id);
  const after = (await repo.getSession(id))!.items;
  assert.deepEqual(after.map((i) => i.id), [before[2], before[0], before[1], ...before.slice(3)].map((i) => i.id));
  assert.equal(after[1].logs.length, 1);
  assert.deepEqual(after.map((i) => i.targetKg).sort(), before.map((i) => i.targetKg).sort());
  await repo.skipExercise(id, before[1].id);
  await assert.rejects(repo.doNow(id, before[1].id), /not left/);
  await assert.rejects(repo.doNow(id, 'nothing'), /not left/);
});
test('last time shows the previous workout, not this one', async () => {
  const { repo, clock } = await setup();
  const a = (await repo.getWeek(MON))[0], b = (await repo.getWeek(addDays(MON, 7)))[0];
  const first = await repo.startSession(a.id), item = (await repo.getSession(first))!.items[1];
  await repo.logSet(first, item, log(1, 11, 7.5), null);
  await repo.endSession(first, 'ended_early');
  clock.t += 7 * 864e5;
  const second = await repo.startSession(b.id), same = (await repo.getSession(second))!.items[1];
  assert.equal(same.exerciseId, item.exerciseId);
  await repo.logSet(second, same, log(1, 3, 99), null);
  assert.deepEqual(await repo.lastTime(item.exerciseId, second), [{ weightKg: 7.5, reps: 11 }]);
});
test('impossible numbers are refused', async () => {
  const { repo } = await setup();
  const id = await repo.startSession((await repo.getWeek(MON))[0].id), item = (await repo.getSession(id))!.items[0];
  for (const bad of [log(1, -1), log(1, 2.5), log(1, 10, -5), log(1, 10, 5000), log(1, NaN)]) await assert.rejects(repo.logSet(id, item, bad, null), /look right/);
});
test('delete everything really removes every row', async () => {
  const { repo, raw } = await setup();
  const id = await repo.startSession((await repo.getWeek(MON))[0].id);
  await repo.logSet(id, (await repo.getSession(id))!.items[0], log(1), null);
  await repo.reportSafety('dizziness', id);
  await repo.deleteEverything();
  for (const t of TABLES) assert.equal(raw.prepare(`SELECT count(*) AS n FROM ${t}`).get()!.n, 0, t);
  assert.equal(await repo.getUser(), null);
  const tables = raw.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all().map((r) => r.name);
  assert.deepEqual(tables, [...TABLES].sort(), 'a new table must be added to TABLES');
});

// Phase 2
type Setup = Awaited<ReturnType<typeof setup>>;
const DAY_MS = 864e5;
// Does this exercise in one workout, then ends it. Returns what the app had planned for it.
async function train({ repo, clock }: Setup, workoutId: string, exerciseId: string, sets: { reps: number; kg: number | null; left?: number | null; rest?: number | null }[], after?: (id: string, itemId: string) => Promise<unknown>) {
  const id = await repo.startSession(workoutId), item = (await repo.getSession(id))!.items.find((i) => i.exerciseId === exerciseId)!;
  for (const [i, s] of sets.entries()) { clock.t += 1000; await repo.logSet(id, item, { setNo: i + 1, reps: s.reps, weightKg: s.kg, repsLeft: s.left === undefined ? 2 : s.left }, s.rest ?? null); }
  await after?.(id, item.id);
  const session = (await repo.getSession(id))!;
  await repo.endSession(id, 'ended_early');
  clock.t += DAY_MS;
  return { item, session };
}
const weighted = async (s: Setup) => {
  const w = (await s.repo.getWeek(MON))[0];
  const id = await s.repo.startSession(w.id), item = (await s.repo.getSession(id))!.items.find((i) => i.reason !== null)!;
  await s.repo.endSession(id, 'ended_early');
  s.clock.t += DAY_MS;
  return { workoutId: w.id, exerciseId: item.exerciseId, first: item };
};

test('a Phase 1 database upgrades and keeps its data', async () => {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON'); raw.exec(MIGRATIONS[0]); raw.exec('PRAGMA user_version = 1');
  raw.exec(`INSERT INTO profiles VALUES ('p','Sam',1990,175,80,'kg','muscle','beginner','friendly','09:00','18:00','dark',1,NULL);
    INSERT INTO health_screenings VALUES ('h','{}','ok',1,1,1,NULL); INSERT INTO plans VALUES ('pl','${MON}',1,NULL);
    INSERT INTO planned_workouts VALUES ('w','pl','${MON}','home','full',20,'partial',1,NULL);
    INSERT INTO sessions VALUES ('s','w',1,2,'ended_early',NULL,NULL,1,NULL);
    INSERT INTO session_exercises VALUES ('e','s','bicep-curl',0,2,8,12,90,'pending',1,NULL);
    INSERT INTO set_logs VALUES ('l','e',1,20,10,2,NULL,1,1,NULL);`);
  const repo = await openRepo(wrap(raw), randomUUID);
  const u = (await repo.getUser())!;
  assert.deepEqual([u.name, u.theme, u.steps], ['Sam', 'dark', { dumbbells: 2.5, machine: 5 }]);
  assert.deepEqual((await repo.getWeek(MON)).map((w) => [w.kind, w.status]), [['plan', 'partial']]);
  assert.deepEqual((await repo.getSession('s'))!.items[0].logs, [{ setNo: 1, weightKg: 20, reps: 10, repsLeft: 2, countedBy: 'user' }]);
});
test('weight goes up after a strong workout and the reason is saved', async () => {
  const s = await setup(), { workoutId, exerciseId, first } = await weighted(s);
  assert.equal(first.targetKg, null);
  await train(s, workoutId, exerciseId, [{ reps: 12, kg: 40 }, { reps: 12, kg: 40 }]);
  const { item } = await train(s, workoutId, exerciseId, []);
  const user = (await s.repo.getUser())!;
  assert.ok(item.targetKg === 40 + user.steps.machine || item.targetKg === 40 + user.steps.dumbbells);
  assert.match(item.reason!, /Go up to/);
});
test('weight steps can be changed, and go back to normal with new units', async () => {
  const { repo } = await setup();
  await repo.setPreference('dumbbell_step', 1);
  await repo.saveAnswers(answers, MON);
  assert.equal((await repo.getUser())!.steps.dumbbells, 1);
  await repo.setPreference('units', 'kg');
  assert.equal((await repo.getUser())!.steps.dumbbells, 1);
  await repo.setPreference('units', 'lb');
  assert.deepEqual((await repo.getUser())!.steps, { dumbbells: 5, machine: 10 });
  await assert.rejects(repo.setPreference('machine_step', 0), /look right/);
});
test('a hard day is noticed after 3 normal workouts, asked once, then lightened', async () => {
  const s = await setup(), { workoutId, exerciseId } = await weighted(s);
  const usual = [{ reps: 11, kg: 40 }];
  assert.equal((await train(s, workoutId, exerciseId, [{ reps: 11, kg: 40 }])).session.checkIn, null);
  for (let i = 0; i < 2; i++) await train(s, workoutId, exerciseId, usual);
  const { session } = await train(s, workoutId, exerciseId, [{ reps: 6, kg: 40, left: 0 }], async (id) => {
    const before = (await s.repo.getSession(id))!;
    assert.deepEqual([before.checkIn!.answer, before.checkIn!.guess, before.lightened], [null, null, false]);
    assert.deepEqual([before.checkIn!.noticed, before.checkIn!.value, before.checkIn!.usual], ['reps', 6, 11]);
    assert.deepEqual(await s.repo.getBest(), { exerciseId, weightKg: 40 });
    await s.repo.answerCheckIn(id, 'sleep');
    const after = (await s.repo.getSession(id))!;
    const open = (x: typeof after) => x.items.filter((i) => i.logs.length === 0);
    assert.ok(open(after).every((i, n) => i.sets === Math.max(1, open(before)[n].sets - 1) && i.restSeconds === open(before)[n].restSeconds + 30));
    const next = after.items.find((i) => i.logs.length === 0)!;
    await s.repo.logSet(id, next, { setNo: 1, reps: 0, weightKg: null, repsLeft: 0 }, null);
  });
  assert.deepEqual([session.lightened, session.checkIn!.answer], [true, 'sleep']);
  // The hard day does not lower the next weight.
  assert.equal((await train(s, workoutId, exerciseId, [])).item.targetKg, 40);
});
test('answering "I feel fine" changes nothing, and pain stops the exercise', async () => {
  for (const answer of ['fine', 'pain'] as const) {
    const s = await setup(), { workoutId, exerciseId } = await weighted(s);
    for (let i = 0; i < 3; i++) await train(s, workoutId, exerciseId, [{ reps: 11, kg: 40 }]);
    const { session } = await train(s, workoutId, exerciseId, [{ reps: 6, kg: 40, left: 0 }], (id) => s.repo.answerCheckIn(id, answer));
    assert.equal(session.lightened, answer === 'pain');
    assert.equal(session.items.find((i) => i.exerciseId === exerciseId)!.status, answer === 'pain' ? 'pain' : 'pending');
  }
});
test('after 3 of the same answer the coach asks about it first', async () => {
  const s = await setup(), { workoutId, exerciseId } = await weighted(s);
  for (let i = 0; i < 3; i++) await train(s, workoutId, exerciseId, [{ reps: 11, kg: 40 }]);
  const guesses = [];
  for (let i = 0; i < 4; i++) {
    const { session } = await train(s, workoutId, exerciseId, [{ reps: 6, kg: 40, left: 0 }], (id) => s.repo.answerCheckIn(id, 'food'));
    guesses.push(session.checkIn!.guess);
  }
  assert.deepEqual(guesses, [null, null, null, 'food']);
});
test('a lazy day opens a short workout at once and keeps the planned one', async () => {
  const { repo } = await setup();
  const id = await repo.startQuick('lazy', MON), s = (await repo.getSession(id))!;
  assert.ok(s.items.length > 0 && s.items.every((i) => i.reason === null));
  assert.equal(await repo.startQuick('busy', MON), id, 'one open workout at a time');
  assert.deepEqual((await repo.getWeek(MON)).filter((w) => w.date === MON).map((w) => w.kind), ['lazy', 'plan']);
  await repo.endSession(id, 'ended_early');
  assert.deepEqual((await repo.getWeek(MON)).filter((w) => w.date === MON).map((w) => w.kind), ['plan'], 'nothing done, nothing left behind');
  assert.ok(await repo.getSession(id));
});
test('a tired day moves the workout, and can be undone', async () => {
  const { repo } = await setup(), planned = (await repo.getWeek(MON))[0];
  await repo.restToday(MON);
  const day = await repo.getDay(MON);
  assert.equal(day.mode, 'tired');
  assert.equal((await repo.getWorkout(planned.id))!.date, day.movedTo);
  assert.notEqual(day.movedTo, MON);
  await repo.restToday(MON);
  assert.equal((await repo.getDay(MON)).movedTo, day.movedTo, 'a second tap changes nothing');
  await repo.undoRest(MON);
  assert.deepEqual([await repo.getDay(MON), (await repo.getWorkout(planned.id))!.date], [{ mode: null, movedTo: null }, MON]);
});
test('new answers after a quick workout still replace today’s plan, and a rest day stays free', async () => {
  const s = await setup(), id = await s.repo.startQuick('lazy', MON);
  await s.repo.logSet(id, (await s.repo.getSession(id))!.items[0], log(1, 10, null), null);
  await s.repo.endSession(id, 'ended_early');
  await s.repo.saveAnswers({ ...answers, screening: { ...no, heart: true } }, MON);
  assert.deepEqual((await s.repo.getWeek(MON)).filter((w) => w.date === MON).map((w) => [w.kind, w.focus]), [['lazy', 'full'], ['plan', 'mobility']]);
  await s.repo.restToday(MON);
  await s.repo.saveAnswers(answers, MON);
  assert.ok(!(await s.repo.getWeek(MON)).some((w) => w.date === MON && w.kind === 'plan'));
});
test('an urgent symptom can be reported without a workout, and blocks quick ones too', async () => {
  const { repo } = await setup();
  await repo.reportSafety('dizziness', null);
  await assert.rejects(repo.startQuick('lazy', MON), /medically checked/);
  assert.equal((await repo.getWeek(MON)).length, 3, 'the refused workout leaves nothing behind');
});

const noon = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
test('AI permission is off until given, and can be taken back', async () => {
  const { repo } = await setup();
  assert.equal(await repo.aiAllowed(), false);
  await repo.allowAi(true); assert.equal(await repo.aiAllowed(), true);
  await repo.allowAi(false); assert.equal(await repo.aiAllowed(), false);
});
test('the facts for the AI hold no name, body data, health answers or photos', async () => {
  const { repo } = await setup();
  await repo.saveMetric('waist', 91, MON); await repo.addPhoto('front', 'data:image/jpeg;base64,SECRET', MON);
  const text = (await repo.getFacts(MON)).facts.join('\n');
  assert.match(text, /This week: 0 of 3/);
  assert.match(text, /is planned, about 45 minutes/);
  for (const secret of ["O'Neil", '1990', '175', '91', 'SECRET', 'heart', '80 kg']) assert.ok(!text.includes(secret), secret);
});
test('facts explain the next weight exactly as the rules decided it', async () => {
  const { repo, clock } = await setup();
  clock.t = noon(MON);
  const id = await repo.startSession((await repo.getWeek(MON))[0].id), s = (await repo.getSession(id))!, item = s.items.find((i) => i.exerciseId !== 'march-in-place' && i.reason)!;
  for (let n = 1; n <= item.sets; n++) await repo.logSet(id, item, log(n, item.repMax, 10), 60);
  await repo.endSession(id, 'ended_early');
  const next = (await repo.getWeek(addDays(MON, 7))).find((w) => w.exercises.some((e) => e.exerciseId === item.exerciseId))!;
  const { input } = await repo.getFacts(next.date), open = await repo.startSession(next.id);
  const real = (await repo.getSession(open))!.items.find((i) => i.exerciseId === item.exerciseId)!;
  assert.ok(input.weights.some((w) => w.includes(`${real.targetKg} kg. ${real.reason}`)), input.weights.join('\n'));
});
test('chat is kept in order and can be cleared', async () => {
  const { repo } = await setup();
  await repo.addChat({ role: 'user', text: 'Hi', source: 'user', action: null }); await repo.addChat({ role: 'coach', text: 'Hello', source: 'ai', action: 'tired' });
  assert.deepEqual((await repo.getChat()).map((m) => [m.text, m.action]), [['Hi', null], ['Hello', 'tired']]);
  await repo.clearChat(); assert.equal((await repo.getChat()).length, 0);
});
test('two missed Mondays are offered once, and moving leaves the rest of the plan alone', async () => {
  const { repo } = await setup();
  for (const n of [7, 14, 21]) await repo.ensurePlans(addDays(MON, n));
  const day = addDays(MON, 13), offer = (await repo.getOffer(day))!;
  assert.deepEqual([offer.from, offer.to], [addDays(MON, 14), addDays(MON, 15)]);
  await repo.answerOffer(offer, true, day);
  assert.deepEqual((await repo.getWeek(addDays(MON, 14))).map((w) => [w.date, w.movedFrom]), [[addDays(MON, 15), null], [addDays(MON, 16), null], [addDays(MON, 18), null]]);
  assert.equal(await repo.getOffer(day), null);
});
test('days missed during a medical pause are not counted', async () => {
  const { repo, clock } = await setup();
  for (const n of [7, 14]) await repo.ensurePlans(addDays(MON, n));
  clock.t = noon(MON); await repo.reportSafety('dizziness', null);
  clock.t = noon(addDays(MON, 8)); await repo.resolveUrgent();
  assert.equal(await repo.getOffer(addDays(MON, 13)), null);
});
test('progress comes from real sets only', async () => {
  const { repo, clock } = await setup();
  assert.deepEqual((({ main, done, records }) => [main, done, records])(await repo.getProgress(MON)), [null, 0, []]);
  clock.t = noon(MON);
  const id = await repo.startSession((await repo.getWeek(MON))[0].id), item = (await repo.getSession(id))!.items.find((i) => i.reason)!;
  await repo.logSet(id, item, log(1, 9, 10), null); await repo.logSet(id, item, log(2, 7, 12.5), 60);
  await repo.endSession(id, 'ended_early');
  const p = await repo.getProgress(FRI);
  assert.deepEqual([p.main, p.done, p.planned, p.weeks], [item.exerciseId, 1, 2, 1]);
  assert.deepEqual(p.bests, [{ week: MON, kg: 12.5, reps: 7 }]);
  assert.equal(p.records[0].kg, 12.5);
});
test('sets the camera counted without a plan are in the records and trends too', async () => {
  const { repo, clock } = await setup(), day = toDay(new Date(clock.t));
  await repo.ensurePlans(day);
  const set = { exerciseId: 'bodyweight-squat', reps: 12, rest: null, gaps: [2, 2], faults: [] };
  const id = await repo.saveLiveSet(null, set, day), saving = repo.saveLiveSet(id, { ...set, reps: 15 }, day);
  const p = await repo.getProgress(day); // asked for while a set is still being saved
  assert.deepEqual([p.main, p.done, p.bests.map((b) => b.reps), p.records.map((r) => [r.exerciseId, r.reps])], ['bodyweight-squat', 1, [15], [['bodyweight-squat', 15]]]);
  await saving;
});
test('one measurement a day, wrong ones refused, and deleted ones really gone', async () => {
  const { repo, raw } = await setup();
  await repo.saveMetric('weight', 80, MON); await repo.saveMetric('weight', 79.5, MON);
  assert.deepEqual((await repo.getMetrics('weight')).map((m) => m.value), [79.5]);
  await assert.rejects(repo.saveMetric('weight', 8, MON), /not look right/);
  await repo.deleteMetric((await repo.getMetrics('weight'))[0].id);
  assert.equal((raw.prepare('SELECT COUNT(*) AS n FROM body_metrics').get() as { n: number }).n, 0);
});
test('the export holds everything, and deleting everything empties every table', async () => {
  const { repo, raw } = await setup();
  await repo.addPhoto('side', 'data:x', MON); await repo.saveMetric('waist', 90, MON); await repo.allowAi(true); await repo.setReminders(true);
  const out = JSON.parse(await repo.exportAll());
  for (const table of TABLES) assert.ok(Array.isArray(out[table]), table);
  assert.deepEqual([out.profiles[0].name, out.progress_photos.length, out.body_metrics[0].value, out.settings.length], ["O'Neil", 1, 90, 1]);
  const all = (raw.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]).map((t) => t.name);
  assert.deepEqual(all.sort(), [...TABLES].sort(), 'every table is covered by export and deletion');
  await repo.deleteEverything();
  for (const t of all) assert.equal((raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n, 0, t);
});

test('every step of a workout is in the event log, in order, with the agent that acted', async () => {
  const { repo, raw, clock } = await setup();
  const id = await repo.startSession((await repo.getWeek(MON))[0].id), [a] = (await repo.getSession(id))!.items;
  await repo.logSet(id, a, log(1), null); clock.t += 1000;
  await repo.reportSafety('pain', id, a.id); clock.t += 1000;
  await repo.reportSafety('dizziness', id);
  const rows = raw.prepare('SELECT type, agents FROM events ORDER BY at, rowid').all() as { type: string; agents: string }[];
  assert.deepEqual(rows.map((r) => [r.type, r.agents]), [['workout.started', ''], ['set.logged', ''], ['safety.reported', 'safety'], ['safety.reported', 'safety'], ['workout.ended', '']]);
  assert.equal((await repo.getSession(id))!.items[0].status, 'pain');
  assert.equal((await repo.getUser())!.urgent?.symptom, 'dizziness');
});
test('a wrong set can be taken back and logged again, but not after the workout has ended', async () => {
  const { repo, clock } = await setup();
  const id = await repo.startSession((await repo.getWeek(MON))[0].id), item = (await repo.getSession(id))!.items[0];
  await repo.logSet(id, item, log(1, 10), null); clock.t += 1000;
  await repo.logSet(id, item, log(2, 99), null);
  await repo.removeLastSet(id);
  const s = (await repo.getSession(id))!;
  assert.deepEqual([s.items[0].logs.map((l) => l.reps), s.restUntil], [[10], null]);
  await repo.logSet(id, item, log(2, 9), null);
  await repo.endSession(id, 'ended_early'); await repo.removeLastSet(id);
  assert.deepEqual((await repo.getSession(id))!.items[0].logs.map((l) => l.reps), [10, 9]);
});
test('starting the next workout early moves it to today', async () => {
  const { repo } = await setup(), tue = addDays(MON, 1), [mon, wed] = await repo.getWeek(MON);
  await repo.startSession(wed.id, tue);
  assert.equal((await repo.getWorkout(wed.id))!.date, tue);
  await repo.startSession(mon.id, tue);
  assert.equal((await repo.getWorkout(mon.id))!.date, MON, 'an open workout is continued, and nothing else moves');
});
test('history lists workouts with sets or a safety stop, newest first', async () => {
  const { repo, clock } = await setup(), week = await repo.getWeek(MON);
  clock.t = noon(MON);
  const a = await repo.startSession(week[0].id); await repo.logSet(a, (await repo.getSession(a))!.items[0], log(1), null);
  clock.t += 20 * 60_000; await repo.endSession(a, 'ended_early');
  const empty = await repo.startSession(week[1].id); await repo.endSession(empty, 'ended_early');
  clock.t += 60_000; const c = await repo.startSession(week[2].id); await repo.reportSafety('chest_pain', c);
  assert.deepEqual((await repo.getHistory()).map((h) => [h.id, h.day, h.minutes, h.sets, h.endReason]), [[c, MON, 1, 0, 'chest_pain'], [a, MON, 20, 1, 'ended_early']]);
});

const clockAt = (day: string, h: number, m = 0) => { const [y, mo, d] = day.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime(); };
const lines = (at: number[]) => at.map((t) => new Date(t).toString().slice(0, 21));
test('reminders: 15 minutes after the time from sign-up, cleared by Start, and off until allowed', async () => {
  const { repo, clock } = await setup();
  clock.t = clockAt(MON, 8);
  assert.deepEqual((await repo.planReminders()).at, []);
  await repo.setReminders(true);
  const plan = await repo.planReminders();
  assert.deepEqual([plan.message?.title, plan.message?.text], ['It’s your gym time', 'Coming today?']);
  assert.deepEqual(lines(plan.at), ['Mon Dec 21 2026 18:45', 'Wed Dec 23 2026 16:00', 'Fri Dec 25 2026 18:45'], 'the desk day follows work hours');
  const id = await repo.startSession((await repo.getWeek(MON))[0].id);
  assert.deepEqual(lines((await repo.planReminders()).at)[0], 'Wed Dec 23 2026 16:00');
  await repo.endSession(id, 'ended_early');
  assert.equal((await repo.planReminders()).at.length, 3, 'a workout that never really began does not count');
});
test('after 3 Monday workouts the real start time is used, and voice-guided ones never count', async () => {
  const { repo, clock } = await setup();
  for (const [n, h, m] of [[0, 19, 10], [7, 19, 0], [14, 19, 20]]) {
    const day = addDays(MON, n);
    clock.t = clockAt(day, 7); await repo.ensurePlans(day);
    const quick = await repo.startQuick('busy', day);
    await repo.logSet(quick, (await repo.getSession(quick))!.items[0], log(1, 30, null), null); await repo.endSession(quick, 'ended_early');
    assert.equal((await repo.getUsualTimes()).find((x) => x.weekday === 0)!.learnedFrom, 0);
    clock.t = clockAt(day, h, m);
    const id = await repo.startSession((await repo.getWeek(day)).find((w) => w.date === day && w.kind === 'plan')!.id);
    await repo.logSet(id, (await repo.getSession(id))!.items[0], log(1), null); await repo.endSession(id, 'ended_early');
  }
  assert.deepEqual(await repo.getUsualTimes(), [{ weekday: 0, time: '19:10', learnedFrom: 3 }, { weekday: 4, time: '18:30', learnedFrom: 0 }]);
  clock.t = clockAt(addDays(MON, 21), 8); await repo.ensurePlans(addDays(MON, 21)); await repo.setReminders(true);
  assert.equal(lines((await repo.planReminders()).at)[0], 'Mon Jan 11 2027 19:25');
});
test('a tapped reminder asks in the chat, can be put off once, and never makes a third', async () => {
  const { repo, clock } = await setup();
  await repo.setReminders(true); clock.t = clockAt(MON, 8); await repo.planReminders();
  clock.t = clockAt(MON, 18, 46); await repo.openReminder();
  const [asked] = await repo.getChat();
  assert.deepEqual([asked.text, asked.action], ['It’s your gym time. Coming today?', 'gym_time']);
  assert.equal(await repo.snooze(clockAt(MON, 19, 16)), true);
  assert.equal(lines((await repo.planReminders()).at)[0], 'Mon Dec 21 2026 19:16');
  clock.t = clockAt(MON, 19, 17); await repo.planReminders();
  assert.equal(await repo.snooze(clockAt(MON, 19, 47)), false);
  assert.ok(lines((await repo.planReminders()).at).every((x) => !x.startsWith('Mon Dec 21')));
  await repo.restToday(MON); await repo.openReminder();
  assert.equal((await repo.getChat()).length, 1, 'an old reminder asks nothing on a rest day');
});
test('while training is paused there are no reminders and no offers', async () => {
  const { repo, clock } = await setup();
  await repo.setReminders(true); clock.t = clockAt(MON, 8); await repo.reportSafety('dizziness');
  assert.deepEqual(await repo.planReminders(), { at: [], message: null });
  await assert.rejects(repo.giveMood('lazy', 'I’m lazy'), /medically checked/);
  assert.equal((await repo.getChat()).length, 0);
});
test('a mood is saved with one offer, and a light stretch moves the planned workout', async () => {
  const { repo } = await setup(), planned = (await repo.getWeek(MON))[0];
  assert.deepEqual((await repo.giveMood('tired', 'I’m tired')).map((m) => [m.role, m.action]), [['user', null], ['coach', 'tired']]);
  const id = await repo.startQuick('tired', MON), s = (await repo.getSession(id))!;
  assert.deepEqual([s.kind, s.items.length > 0], ['tired', true]);
  assert.notEqual((await repo.getWorkout(planned.id))!.date, MON);
  assert.equal((await repo.getDay(MON)).mode, 'tired');
});
test('voice-guided sets are kept in history, but never become records or change weights', async () => {
  const { repo } = await setup(), id = await repo.startQuick('lazy', MON), s = (await repo.getSession(id))!;
  for (const i of s.items) for (let n = 1; n <= i.sets; n++) await repo.logSet(id, i, log(n, i.repMin, null), null);
  await repo.endSession(id, 'finished');
  assert.equal((await repo.getHistory())[0].kind, 'lazy');
  assert.deepEqual((await repo.getProgress(MON)).records, []);
  assert.deepEqual(await repo.lastTime(s.items[0].exerciseId, ''), []);
  assert.match((await repo.getFacts(MON)).facts.join(), /guided by voice, not measured/);
  assert.match((await repo.getFacts(MON)).input.today, /is planned/, 'the planned workout is still there');
});

test('the camera setting starts unanswered, and a set remembers who counted it', async () => {
  const s = await setup(), { repo } = s;
  assert.equal(await repo.cameraOn(), null);
  await repo.setCamera(false); assert.equal(await repo.cameraOn(), false);
  await repo.setCamera(true); assert.equal(await repo.cameraOn(), true);
  const [w] = await repo.getWeek(MON), id = await repo.startSession(w.id), item = (await repo.getSession(id))!.items[0];
  await repo.logSet(id, item, { setNo: 1, weightKg: null, reps: 9, repsLeft: null, countedBy: 'camera' }, null);
  await repo.logSet(id, item, { setNo: 2, weightKg: null, reps: 8, repsLeft: null }, null);
  assert.deepEqual((await repo.getSession(id))!.items[0].logs.map((l) => l.countedBy), ['camera', 'user']);
  await repo.removeLastSet(id); await repo.removeLastSet(id);
  assert.equal((await repo.getSession(id))!.items[0].logs.length, 0);
});

test('a yes given for the earlier AI company does not count for Sarvam', async () => {
  const { raw, repo } = await setup();
  raw.exec("INSERT INTO consents (id, type, granted_at, updated_at) VALUES ('old', 'ai', 1, 1)");
  assert.equal(await repo.aiAllowed(), false);
  await repo.allowAi(true); assert.equal(await repo.aiAllowed(), true);
});
test('exercises chosen by the coach: saved only when allowed, and never for a started workout', async () => {
  const { repo } = await setup();
  const { workouts } = await repo.getChoices(MON), w = workouts.find((x) => x.date === MON)!, ids = w.slots.map((s) => s.now);
  const swap = w.slots.flatMap((s, i) => s.options.filter((o) => !ids.includes(o)).map((o) => ids.map((x, j) => (j === i ? o : x)))).find((p) => repo.choiceFits(w, p))!;
  assert.ok(swap);
  assert.equal(await repo.applyChoices([{ id: w.id, date: w.date, exercises: ids.map(() => ids[0]) }], MON), 0);
  assert.equal(await repo.applyChoices([{ id: w.id, date: w.date, exercises: swap }], MON), 1);
  const now = async () => (await repo.getWeek(MON)).find((x) => x.id === w.id)!.exercises.map((e) => e.exerciseId);
  assert.deepEqual(await now(), swap);
  await repo.startSession(w.id);
  assert.equal(await repo.applyChoices([{ id: w.id, date: w.date, exercises: ids }], MON), 0);
  assert.deepEqual(await now(), swap);
});
test('the facts for a summary hold what was done, never the name, and the words are kept', async () => {
  const { repo } = await setup(), w = (await repo.getWeek(MON))[0], id = await repo.startSession(w.id);
  const facts = (await repo.getSummaryFacts(id)).join(' ');
  assert.match(facts, /not done/); assert.doesNotMatch(facts, /O'Neil|175|80 kg/);
  await repo.saveCoachNote(id, 'Well done.');
  assert.equal((await repo.getSession(id))!.coachNote, 'Well done.');
});

test('what the camera saw is saved with the set, and typed sets say nothing about it', async () => {
  const { raw, repo } = await setup(), id = await repo.startSession((await repo.getWeek(MON))[0].id), item = (await repo.getSession(id))!.items[1];
  await repo.logSet(id, item, { ...log(1), countedBy: 'camera', seen: { weightBy: 'camera', confidence: 0.93, countSure: true, repSeconds: [2.1, 2.4] } }, null);
  await repo.logSet(id, item, log(2), null);
  const rows = raw.prepare('SELECT weight_by, weight_confidence, count_sure, rep_seconds, completed_at > 0 AS at FROM set_logs ORDER BY set_no').all().map((r) => Object.values(r));
  assert.deepEqual(rows, [['camera', 0.93, 1, '[2.1,2.4]', 1], [null, null, null, null, 1]]);
});

// Reels
test('a reel uses only finished, counted workouts, and knows the records', async () => {
  const s = await setup(), { workoutId, exerciseId } = await weighted(s);
  assert.equal(await s.repo.getBestWorkout(), null);
  const a = await train(s, workoutId, exerciseId, [{ reps: 10, kg: 20 }, { reps: 10, kg: 30 }]);
  const b = await train(s, workoutId, exerciseId, [{ reps: 8, kg: 40 }, { reps: 5, kg: 45 }]);
  const c = await train(s, workoutId, exerciseId, [{ reps: 20, kg: 40 }]);
  const first = (await s.repo.getReel(a.session.id))!, second = (await s.repo.getReel(b.session.id))!;
  assert.deepEqual([first.records, first.kg, first.reps], [0, 500, 20], 'a first workout has no records');
  assert.deepEqual([second.records, second.sets.map((x) => x.record)], [1, [false, true]]);
  assert.equal((await s.repo.getReel(c.session.id))!.records, 0);
  assert.equal((await s.repo.getBestWorkout())!.id, b.session.id);
});
test('a workout with pain or a warning sign never becomes a reel', async () => {
  const s = await setup(), { workoutId, exerciseId } = await weighted(s);
  const hurt = await train(s, workoutId, exerciseId, [{ reps: 8, kg: 40 }], (id, item) => s.repo.reportSafety('pain', id, item));
  assert.equal(await s.repo.getReel(hurt.session.id), null);
  const id = await s.repo.startSession(workoutId), item = (await s.repo.getSession(id))!.items[0];
  await s.repo.logSet(id, item, { setNo: 1, reps: 8, weightKg: null, repsLeft: null }, null);
  await s.repo.reportSafety('fainting', id);
  assert.equal(await s.repo.getReel(id), null);
  assert.equal(await s.repo.getBestWorkout(), null);
});
test('clips are off until the user says yes', async () => {
  const { repo } = await setup();
  assert.equal(await repo.clipsOn(), null);
  await repo.setClips(true); assert.equal(await repo.clipsOn(), true);
  await repo.setClips(false); assert.equal(await repo.clipsOn(), false);
});

test('plans and an open workout made before become 10 reps, and finished ones stay as they were', async () => {
  const raw = new DatabaseSync(':memory:'), last = MIGRATIONS.findIndex((m) => m.includes('Every set is now 10 reps'));
  for (const m of MIGRATIONS.slice(0, last)) raw.exec(m);
  raw.exec(`PRAGMA user_version = ${last}`);
  raw.exec(`INSERT INTO plans VALUES ('p','${MON}',1,NULL);`);
  for (const [id, status, ended] of [['open', 'planned', 'NULL'], ['old', 'done', '2']]) raw.exec(`
    INSERT INTO planned_workouts (id, plan_id, date, place, focus, minutes, status, updated_at) VALUES ('${id}','p','${MON}','gym','full',40,'${status}',1);
    INSERT INTO sessions (id, planned_workout_id, started_at, ended_at, updated_at) VALUES ('${id}','${id}',1,${ended},1);
    INSERT INTO planned_exercises VALUES ('${id}r','${id}','leg-press',0,2,10,15,90,1,NULL), ('${id}t','${id}','plank',1,2,20,40,45,1,NULL);
    INSERT INTO session_exercises (id, session_id, exercise_id, position, sets, rep_min, rep_max, rest_seconds, status, updated_at) VALUES ('${id}r','${id}','leg-press',0,2,10,15,90,'pending',1), ('${id}t','${id}','plank',1,2,20,40,45,'pending',1);`);
  await openRepo(wrap(raw), randomUUID);
  for (const table of ['planned_exercises', 'session_exercises']) {
    const got = raw.prepare(`SELECT id, rep_min AS a, rep_max AS b FROM ${table} ORDER BY id`).all().map((r) => `${r.id} ${r.a}-${r.b}`);
    assert.deepEqual(got, ['oldr 10-15', 'oldt 20-40', 'openr 8-10', 'opent 20-40'], table);
  }
});
test('a workout note is kept without names or numbers to call, reaches the coach, and can be removed', async () => {
  const { repo } = await setup(), w = (await repo.getWeek(MON))[0], id = await repo.startSession(w.id), [item] = (await repo.getSession(id))!.items;
  await repo.logSet(id, item, log(1), null); await repo.endSession(id, 'finished');
  const { name } = (await repo.getUser())!;
  await repo.saveNote(id, `${name} here, knee felt sore. Call 98765 43210. ${'x'.repeat(400)}`);
  const note = (await repo.getNote(id))!;
  assert.match(note, /^\[name\] here, knee felt sore\. Call \[number\]/); assert.equal(note.length, 300);
  assert.ok((await repo.getFacts(MON)).facts.some((f) => f.includes('not a weight rule') && f.includes('knee felt sore')));
  await repo.saveNote(id, ' ');
  assert.equal(await repo.getNote(id), null);
  assert.equal(await repo.stepLanguage(), null);
  await repo.setStepLanguage('mr-IN'); assert.equal(await repo.stepLanguage(), 'mr-IN');
});
test('a warning sign is remembered before there is a profile, until the user was checked', async () => {
  const repo = await openRepo(wrap(new DatabaseSync(':memory:')), randomUUID);
  assert.equal(await repo.openUrgent(), null);
  await repo.reportSafety('pain'); assert.equal(await repo.openUrgent(), null);
  await repo.reportSafety('dizziness'); assert.equal((await repo.openUrgent())!.symptom, 'dizziness');
  await repo.resolveUrgent(); assert.equal(await repo.openUrgent(), null);
});

test('a new user starts with no form, stays gentle until the health answer, and the chat fills the profile in', async () => {
  const { repo } = await setup(':memory:', false);
  await repo.startProfile(); await repo.startProfile(); await repo.ensurePlans(MON);
  let u = (await repo.getUser())!;
  assert.deepEqual([u.name, u.screened, u.screening, u.freeDays.length], ['', false, 'see_doctor', 0]);
  assert.equal((await repo.getWeek(MON)).length, 0);
  await repo.learn({ name: 'Sam', goal: 'muscle', days: [0, 2], sore: ['knee'] }, MON);
  await repo.learn({ days: [0], minutes: 30 }, MON);
  u = (await repo.getUser())!;
  assert.deepEqual([u.name, u.goal, u.injuries, u.freeDays], ['Sam', 'muscle', ['knee'], [{ weekday: 0, place: 'gym', minutes: 30 }, { weekday: 2, place: 'gym', minutes: 45 }]]);
  assert.ok((await repo.getWeek(MON)).every((w) => w.focus === 'mobility'));
  await repo.answerHealth(true, MON);
  assert.ok((await repo.getWeek(MON)).some((w) => w.focus !== 'mobility'));
  await repo.learn({ health: true }, MON);
  assert.ok((await repo.getWeek(MON)).every((w) => w.focus === 'mobility'));
  await repo.learn({ minor: true, name: 'Kid' }, MON);
  assert.equal((await repo.getUser())!.name, 'Sam');
  await repo.startQuick('lazy', MON);
});

test('sets the camera sees without a plan are saved one by one, in one session, and change no plan or weights', async () => {
  const { repo } = await setup(), week = await repo.getWeek(MON), set = { reps: 14, rest: null as number | null, gaps: [2, 2.1, 2, 2.2, 3, 3.2], faults: [null, 'HEELS_LIFTED' as never] };
  const id = await repo.saveLiveSet(null, { ...set, exerciseId: 'bodyweight-squat' }, MON);
  assert.equal(await repo.activeSession(), null, 'nothing is left open');
  assert.equal(await repo.saveLiveSet(id, { ...set, exerciseId: 'bodyweight-squat', reps: 12, rest: 65 }, MON), id);
  await repo.saveLiveSet(id, { ...set, exerciseId: 'pull-up', reps: 5, rest: 90, gaps: [], faults: [] }, MON);
  const rows = await repo.getLiveReport(id), s = (await repo.getSession(id))!;
  assert.deepEqual(rows.map((r) => [r.exerciseId, r.reps, r.rest]), [['bodyweight-squat', 14, null], ['bodyweight-squat', 12, 65], ['pull-up', 5, 90]]);
  assert.deepEqual(rows[0].gaps, set.gaps); assert.equal(rows[0].form.length, 2);
  assert.equal(s.kind, 'free'); assert.deepEqual(s.items.map((i) => [i.sets, i.logs.length]), [[2, 2], [1, 1]]);
  assert.equal((await repo.getHistory())[0].sets, 3);
  assert.deepEqual((await repo.getWeek(MON)).filter((w) => w.kind === 'plan'), week);
  await repo.reportSafety('chest_pain' as never, null, null);
  await assert.rejects(repo.saveLiveSet(null, { ...set, exerciseId: 'push-up' }, MON), /medically checked/);
});

test('reading the chat aloud is remembered, and turning it on turns the voice on', async () => {
  const { repo } = await setup();
  assert.equal(await repo.chatAloud() ?? null, null);
  await repo.setVoice(false); await repo.setChatAloud(true);
  assert.deepEqual([await repo.chatAloud(), await repo.voiceOn()], [true, true]);
  await repo.setChatAloud(false);
  assert.deepEqual([await repo.chatAloud(), await repo.voiceOn()], [false, true]);
});

test('a workout made by the AI takes the place of the plan that day, and new answers only take out what is unsafe', async () => {
  const { repo } = await setup(), move = (id: string) => ({ id, sets: 3, amount: 12, rest: 60 });
  const draft = { title: 'Upper Burn', inDays: 0, place: 'gym' as const, minutes: 45, exercises: [move('chest-press'), move('cable-row')] };
  const [first] = await repo.addCustom([draft, { ...draft, title: 'Same day' }, { ...draft, title: 'Later', inDays: 1 }], MON);
  assert.deepEqual((await repo.getWeek(MON)).filter((w) => w.date <= addDays(MON, 1)).map((w) => [w.date, w.title]), [[MON, 'Upper Burn'], [addDays(MON, 1), 'Later']]);
  assert.match((await repo.getMaking(MON)).facts.join(), /Workout you made, for today.*Upper Burn: chest-press 3 x 12/);
  const [better] = await repo.addCustom([{ ...draft, title: 'Harder' }], MON);
  assert.deepEqual([(await repo.getMade([first])).length, (await repo.getMade([better]))[0].title], [0, 'Harder']);
  await repo.saveAnswers({ ...answers, injuries: ['knee', 'shoulder'] }, MON);
  assert.deepEqual((await repo.getMade([better]))[0].exercises.map((x) => x.exerciseId), ['cable-row']);
  await repo.addChat({ role: 'coach', text: 'Done!', source: 'ai', action: null, workouts: [better] });
  assert.deepEqual((await repo.getChat()).at(-1)!.workouts, [better]);
  await repo.removeCustom(better); assert.equal((await repo.getMade([better])).length, 0);
});
test('a home workout the buddy made is led by voice, and one that never began can be started again', async () => {
  const { repo } = await setup(), draft = (await repo.draftFor('plan a 10 minute workout for me', 0))!, [id] = await repo.addCustom([draft], MON);
  const made = (await repo.getMade([id]))[0];
  assert.deepEqual([made.title, made.place, made.kind], ['10 Minute Full Body', 'home', 'plan']);
  const first = await repo.startSession(id, MON);
  assert.equal((await repo.getSession(first))!.kind, 'lazy');
  await repo.endSession(first, 'ended_early');
  assert.deepEqual((await repo.getMade([id])).map((w) => [w.kind, w.status]), [['plan', 'planned']]);
  const again = await repo.startSession(id, MON), [item] = (await repo.getSession(again))!.items;
  await repo.logSet(again, item, { setNo: 1, weightKg: null, reps: item.repMin, repsLeft: null }, null); await repo.endSession(again, 'ended_early');
  assert.deepEqual((await repo.getMade([id])).map((w) => [w.kind, w.status, w.title]), [['lazy', 'partial', '10 Minute Full Body']]);
  const [gym] = await repo.addCustom([{ title: 'Gym Day', inDays: 1, place: 'gym', minutes: 45, exercises: [{ id: 'chest-press', sets: 3, amount: 12, rest: 60 }] }], MON);
  assert.equal((await repo.getSession(await repo.startSession(gym)))!.kind, 'plan', 'in the gym the camera counts');
});
test('clips of any finished workout may go into the best clips, but never after pain', async () => {
  const { repo } = await setup(), day = MON, id = await repo.saveLiveSet(null, { exerciseId: 'bicep-curl', reps: 10, rest: null, gaps: [2], faults: [] }, day);
  assert.deepEqual((await repo.getClipWorkouts([id, id, 'nothing'])).map((w) => [w.session.id, w.session.items.at(-1)!.logs.length, w.records]), [[id, 1, []]]);
  const [home] = await repo.addCustom([(await repo.draftFor('plan a workout for me', 0))!], day), s = await repo.startSession(home, day), item = (await repo.getSession(s))!.items[0];
  await repo.logSet(s, item, { setNo: 1, weightKg: null, reps: 5, repsLeft: null }, null); assert.equal((await repo.getClipWorkouts([s])).length, 0, 'not finished');
  await repo.reportSafety('pain', s, item.id); await repo.endSession(s, 'ended_early'); assert.equal((await repo.getClipWorkouts([s])).length, 0, 'pain');
});
test('the calendar shows what was done each day, also in a camera session', async () => {
  const { repo, clock } = await setup(), day = toDay(new Date(clock.t));
  await repo.ensurePlans(day);
  const id = await repo.saveLiveSet(null, { exerciseId: 'bodyweight-squat', reps: 12, rest: null, gaps: [2, 2], faults: [] }, day);
  clock.t += 60_000; await repo.saveLiveSet(id, { exerciseId: 'bodyweight-squat', reps: 9, rest: 40, gaps: [2, 2], faults: [] }, day);
  clock.t += 60_000; await repo.saveLiveSet(id, { exerciseId: 'push-up', reps: 8, rest: 40, gaps: [2, 2], faults: [] }, day);
  const [x, ...others] = await repo.getCalendar(day, day);
  assert.deepEqual([others.length, x.day, x.kind, x.byCamera], [0, day, 'free', true]);
  assert.deepEqual(x.exercises.map((e) => [e.exerciseId, e.sets, e.amount, e.best]), [['bodyweight-squat', 2, 21, 12], ['push-up', 1, 8, 8]]);
  assert.deepEqual(await repo.getCalendar(addDays(day, 1), addDays(day, 9)), []);
  // A workout that a warning sign ended before the first set is shown too. One left without a set is not.
  clock.t += 60_000; const w = await repo.startQuick('lazy', day); await repo.reportSafety('chest_pain', w);
  const [stopped] = await repo.getCalendar(day, day);
  assert.deepEqual([stopped.id, stopped.stopped, stopped.exercises.length, x.stopped], [w, true, 0, false]);
});
test('one thing can be corrected without touching the rest', async () => {
  const { repo } = await setup();
  await repo.correct({ goal: 'strength', injuries: ['shoulder'], equipment: [] }, MON);
  await repo.correct({ freeDays: [{ weekday: 1, place: 'gym', minutes: 45 }] }, MON);
  const u = (await repo.getUser())!;
  assert.deepEqual([u.name, u.goal, u.experience, u.injuries, u.equipment, u.freeDays.map((d) => d.weekday), u.screening], ["O'Neil", 'strength', 'beginner', ['shoulder'], [], [1], 'ok']);
  assert.deepEqual((await repo.getWeek(MON)).map((w) => w.date), [addDays(MON, 1)]);
});
test('the name and the reason are remembered after a new chat, and only the chat gets the name', async () => {
  const { repo } = await setup(undefined, false);
  await repo.startProfile(); await repo.ensurePlans(MON);
  await repo.learn({ name: 'Sam' }, MON); await repo.correct({ purpose: 'Sam wants to look good at a wedding, sam@example.com' }, MON);
  await repo.clearChat();
  const u = (await repo.getUser())!, { facts } = await repo.getFacts(MON);
  assert.equal(u.name, 'Sam'); assert.equal((await repo.getMaking(MON)).facts[0], 'Name: Sam.');
  assert.match(facts.join(), /own words: .*look good at a wedding/); assert.doesNotMatch(facts.join(), /Sam|example\.com/);
});

test('rest after 10 reps is on until the user turns it off', async () => {
  const { repo } = await setup();
  assert.equal(await repo.autoRest(), true);
  await repo.setAutoRest(false); assert.equal(await repo.autoRest(), false);
  await repo.setAutoRest(true); assert.equal(await repo.autoRest(), true);
});

test('the user’s own apps are kept, changed and removed, and the most used comes first', async () => {
  const { repo } = await setup(), app = { id: 'sharechat.com', name: 'Sharechat', url: 'https://sharechat.com', connected: false, uses: 0 };
  const before = (await repo.socialApps()).length;
  await repo.saveSocialApp(app); await repo.saveSocialApp({ ...app, connected: true, uses: 2 });
  assert.equal((await repo.socialApps()).length, before + 1); assert.deepEqual((await repo.socialApps())[0], { ...app, connected: true, uses: 2 });
  await repo.removeSocialApp(app.id); assert.equal((await repo.socialApps()).length, before);
  assert.equal(await repo.musicCheck(), true); await repo.setMusicCheck(false); assert.equal(await repo.musicCheck(), false);
});

test('sound is sent to name a song only after a yes', async () => {
  const { repo } = await setup();
  assert.equal(await repo.nameSongs(), null); await repo.setNameSongs(true); assert.equal(await repo.nameSongs(), true); await repo.setNameSongs(false); assert.equal(await repo.nameSongs(), false);
});

test('playlists are kept and removed, and voice control is off until the user turns it on', async () => {
  const { repo } = await setup(), a = { id: 'PLa', name: 'Gym mix' };
  assert.deepEqual(await repo.playlists(), []); await repo.savePlaylist(a); await repo.savePlaylist(a); assert.deepEqual(await repo.playlists(), [a]);
  await repo.removePlaylist('PLa'); assert.deepEqual(await repo.playlists(), []);
  assert.equal(await repo.musicVoice(), false); await repo.setMusicVoice(true); assert.equal(await repo.musicVoice(), true);
});
