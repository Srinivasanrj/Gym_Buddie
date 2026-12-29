// Every read and write the app makes. SQL lives here and nowhere else.
import { coordinate, type AppEvent, type Decision, type Message } from '@coachmate/agents';
import { LIMITS } from '@coachmate/config';
import { exercise, type BodyArea, type Equipment } from '@coachmate/exercises';
import { byUse, FIRST_APPS, type Playlist, type SocialApp, addDays, withoutContacts, bestSet, bestWorkout, slotsFor, withChoices, available, buildWeek, customWorkout, optionsFor, planDraft, type CustomDraft, canSnooze, deskTime, isTime, usualTime, CAUSES, coachFacts, FOCUS_NAMES, fromDay, metricOk, moveOffer, PROGRESS_WEEKS, toDay, showWeight, weekday, weeklyBests, WEEKDAYS, hardDay, lightenSets, lighterWeight, likelyCause, moveTo, itemDone, nextStep, onStop, outcome, quickWorkout, RULES_VERSION, screen, suggestWeight, SYMPTOMS, trainingAllowed, weekStart, type CheckInAnswer, type DaySet, type FactInput, type MetricId, type Offer, type RoutineCheck, type Start, type Usual, type Day, type DayMode, type FreeDay, type PastSession, type PastSet, type PlanInput, type PlannedWorkout, type ScreeningResult, type SessionItem, type StopReason, type SymptomId, isLanguage, type Language, SCREENING, type Learned, type ScreeningAnswers, isPersona, type Persona } from '@coachmate/rules';
import { migrate, TABLES } from './schema.ts';
import type { FormFault } from '@coachmate/pose';
import type { LiveRow, Answer, Answers, ChatMessage, CheckIn, DayState, DoneExercise, DoneSession, Db, EndReason, Item, Metric, Param, PastWorkout, Photo, Pose, PlanChange, PlanExercise, ReelFacts, Session, SetLog, Theme, User, Workout } from './types.ts';

type Row = Record<string, Param>;
type Lift = { kg: number | null; reps: number };
type LastTime = { weightKg: number | null; reps: number };

// What the user agreed to. Change it when more is sent than the consent text said, so that everyone is asked again. 2: the name goes along too.
const AGREED = 'sarvam:2';

export async function openRepo(db: Db, uuid: () => string, now: () => number = Date.now) {
  await migrate(db);

  // Changes run one at a time, so two quick taps cannot mix inside one transaction.
  let queue: Promise<unknown> = Promise.resolve();
  const change = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(() => db.tx(work));
    queue = result.catch(() => {});
    return result;
  };
  const insert = (table: string, row: Row) => {
    const full: Row = { id: uuid(), updated_at: now(), ...row }, keys = Object.keys(full);
    return db.run(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, Object.values(full));
  };
  const clear = (table: string) => db.run(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL`, [now(), now()]);

  // Every event goes through the Coordinator, and is saved together with the agents that acted on it.
  async function emit(event: AppEvent): Promise<Decision> {
    const decision = coordinate(event);
    await insert('events', { at: now(), type: event.type, agents: decision.ran.join(','), session_id: 'sessionId' in event ? event.sessionId : null, data: JSON.stringify(event) });
    return decision;
  }

  async function getUser(): Promise<User | null> {
    const [p] = await db.all<Record<string, string & number>>('SELECT * FROM profiles WHERE deleted_at IS NULL LIMIT 1');
    if (!p) return null;
    const [s] = await db.all<{ result: ScreeningResult; answers: string }>('SELECT result, answers FROM health_screenings WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 1');
    if (!s) return null;
    const [urgent] = await db.all<{ id: string; symptom: SymptomId }>('SELECT id, symptom FROM safety_events WHERE resolved_at IS NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1');
    const injuries = await db.all<{ body_area: BodyArea }>('SELECT body_area FROM injuries WHERE deleted_at IS NULL');
    const equipment = await db.all<{ type: Equipment }>('SELECT type FROM equipment WHERE deleted_at IS NULL');
    const freeDays = await db.all<FreeDay>('SELECT weekday, place, minutes FROM availability WHERE deleted_at IS NULL ORDER BY weekday');
    const persona = await setting<string>('persona');
    return {
      persona: isPersona(persona) ? persona : null, purpose: await setting<string>('purpose'), name: p.name, birthYear: p.birth_year, heightCm: p.height_cm, weightKg: p.weight_kg, units: p.units as User['units'],
      goal: p.goal as User['goal'], experience: p.experience as User['experience'], coachStyle: p.coach_style as User['coachStyle'],
      workStart: p.work_start, workEnd: p.work_end, gymTime: p.gym_time ?? null, theme: p.theme as Theme,
      steps: { dumbbells: p.dumbbell_step ?? LIMITS.weightStep[p.units as User['units']].dumbbells, machine: p.machine_step ?? LIMITS.weightStep[p.units as User['units']].machine },
      injuries: injuries.map((i) => i.body_area), equipment: equipment.map((e) => e.type), freeDays, screening: s.result, screened: s.answers !== '{}', urgent: urgent ?? null,
    };
  }

  async function addPlan(user: User, start: Day, from: Day) {
    const planId = uuid();
    await insert('plans', { id: planId, week_start: start });
    for (const w of buildWeek(start, { ...user, training: trainingAllowed(user.screening, false) }, from)) await addWorkout(planId, w, 'plan');
  }
  async function addWorkout(planId: string, w: PlannedWorkout, kind: Workout['kind'], title: string | null = null) {
    const id = uuid();
    await insert('planned_workouts', { id, plan_id: planId, date: w.date, place: w.place, focus: w.focus, minutes: w.minutes, status: 'planned', kind, title });
    await addExercises(id, w);
    return id;
  }
  async function addExercises(id: string, w: PlannedWorkout) {
    for (const [position, e] of w.exercises.entries()) {
      await insert('planned_exercises', { planned_workout_id: id, exercise_id: e.exerciseId, position, sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, rest_seconds: e.restSeconds });
    }
  }
  const planInput = (user: User): PlanInput => ({ ...user, training: trainingAllowed(user.screening, user.urgent !== null) });
  // Not started yet. Those the AI made for the user have a title.
  const ahead = (today: Day, made = false) => workouts(`kind = 'plan' AND title IS ${made ? 'NOT ' : ''}NULL AND status = 'planned' AND date >= ? AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.planned_workout_id = planned_workouts.id AND s.ended_at IS NULL AND s.deleted_at IS NULL)`, [today]);
  async function removeWorkout(id: string) {
    await db.run('UPDATE planned_exercises SET deleted_at = ?, updated_at = ? WHERE planned_workout_id = ?', [now(), now(), id]);
    await db.run('UPDATE planned_workouts SET deleted_at = ?, updated_at = ? WHERE id = ?', [now(), now(), id]);
  }
  const modeOf = async (day: Day): Promise<DayMode | null> =>
    (await db.all<{ mode: DayMode }>('SELECT mode FROM day_modes WHERE date = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1', [day]))[0]?.mode ?? null;
  async function setMode(day: Day, mode: DayMode | null) {
    await db.run('UPDATE day_modes SET deleted_at = ?, updated_at = ? WHERE date = ? AND deleted_at IS NULL', [now(), now(), day]);
    if (mode) await insert('day_modes', { date: day, mode });
  }

  async function rest(today: Day) {
    const planned = await workouts(`kind = 'plan' AND date >= ? AND date <= ?`, [today, addDays(today, 7)]);
    const todays = planned.find((w) => w.date === today && w.status === 'planned'), to = todays ? moveTo(today, planned.map((w) => w.date)) : null;
    if (todays && to) await db.run('UPDATE planned_workouts SET date = ?, moved_from = ?, updated_at = ? WHERE id = ?', [to, today, now(), todays.id]);
    await setMode(today, 'tired');
  }
  async function post(m: Omit<ChatMessage, 'id'>): Promise<ChatMessage> {
    const id = uuid();
    await insert('chat_messages', { id, ...m, workouts: m.workouts ? JSON.stringify(m.workouts) : null, created_at: now() });
    return { id, ...m };
  }

  // Start times of planned gym and home workouts in which something was really done, oldest first.
  async function starts(): Promise<Start[]> {
    const rows = await db.all<{ at: number }>(`
      SELECT s.started_at AS at FROM sessions s JOIN planned_workouts w ON w.id = s.planned_workout_id
      WHERE w.kind = 'plan' AND w.place != 'office' AND s.deleted_at IS NULL AND EXISTS (SELECT 1 FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id WHERE e.session_id = s.id)
      ORDER BY s.started_at`);
    return rows.map(({ at }) => { const d = new Date(at); return { day: toDay(d), minutes: d.getHours() * 60 + d.getMinutes() }; });
  }
  async function routineCheck(): Promise<(RoutineCheck & { locked: boolean }) | null> {
    const user = await getUser(), t = now(), today = toDay(new Date(t));
    if (!user) return null;
    const list = await workouts('date >= ? AND date < ?', [today, addDays(today, LIMITS.reminders.daysAhead)]), all = await starts(), log = await setting<number[]>('reminder_log') ?? [];
    return {
      now: t, on: await setting<boolean>('reminders_on') === true, locked: user.urgent !== null,
      days: list.filter((w) => w.kind === 'plan' && w.status === 'planned' && (w.place === 'office' || user.gymTime))
        .map((w) => ({ date: w.date, place: w.place, usual: w.place === 'office' ? deskTime(user.workStart, user.workEnd) : usualTime(all, weekday(w.date), user.gymTime!).time })),
      startedToday: await activeSession() !== null || list.some((w) => w.date === today && w.status !== 'planned'),
      restingToday: await modeOf(today) === 'tired', snoozedUntil: await setting<number>('snooze'),
      sent: log.filter((x) => x <= t && toDay(new Date(x)) === today),
    };
  }

  // Makes sure this week and next week are planned.
  async function fillPlans(today: Day) {
    const user = await getUser();
    if (!user) return;
    for (const start of [weekStart(today), addDays(weekStart(today), 7)]) {
      const [plan] = await db.all('SELECT id FROM plans WHERE week_start = ? AND deleted_at IS NULL', [start]);
      if (!plan) await addPlan(user, start, today);
    }
  }

  // After the answers change: replace what is still ahead, and keep everything already done or started.
  async function replan(today: Day) {
    const user = (await getUser())!, t = now();
    const kept = `SELECT date FROM planned_workouts w WHERE w.deleted_at IS NULL AND w.kind = 'plan' AND w.date >= ? AND (w.status != 'planned' OR w.title IS NOT NULL OR EXISTS (SELECT 1 FROM sessions s WHERE s.planned_workout_id = w.id AND s.ended_at IS NULL AND s.deleted_at IS NULL))`;
    const busy = new Set((await db.all<{ date: string }>(kept, [today])).map((r) => r.date));
    const old = (await db.all<{ id: string; date: string }>(`SELECT id, date FROM planned_workouts WHERE deleted_at IS NULL AND kind = 'plan' AND date >= ? AND status = 'planned'`, [today])).filter((w) => !busy.has(w.date));
    for (const w of old) await removeWorkout(w.id);
    const from = await modeOf(today) === 'tired' ? addDays(today, 1) : today; // a rest day stays a rest day
    await db.run('UPDATE plans SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND week_start >= ?', [t, t, weekStart(today)]);
    // A workout the AI made stays, without what the new answers rule out.
    const input = planInput(user);
    for (const w of await ahead(today, true)) {
      const keep = w.exercises.filter((e) => available(exercise(e.exerciseId), w.place, input));
      if (keep.length === w.exercises.length) continue;
      if (!keep.length) { await removeWorkout(w.id); continue; }
      await db.run('UPDATE planned_exercises SET deleted_at = ?, updated_at = ? WHERE planned_workout_id = ? AND deleted_at IS NULL', [now(), now(), w.id]);
      await addExercises(w.id, { ...w, exercises: keep });
    }
    const free = user.freeDays;
    for (const start of [weekStart(today), addDays(weekStart(today), 7)]) {
      await addPlan({ ...user, freeDays: free.filter((d) => !busy.has(addDays(start, d.weekday))) }, start, from);
    }
  }

  async function workouts(where: string, params: Param[]): Promise<Workout[]> {
    const rows = await db.all<Omit<Workout, 'exercises'>>(`SELECT id, date, place, focus, minutes, status, kind, title, moved_from AS movedFrom FROM planned_workouts WHERE deleted_at IS NULL AND ${where} ORDER BY date, kind = 'plan'`, params);
    return Promise.all(rows.map(async (w) => ({
      ...w, exercises: await db.all<PlanExercise>('SELECT exercise_id AS exerciseId, sets, rep_min AS repMin, rep_max AS repMax, rest_seconds AS restSeconds FROM planned_exercises WHERE planned_workout_id = ? AND deleted_at IS NULL ORDER BY position', [w.id]),
    })));
  }

  async function getSession(id: string): Promise<Session | null> {
    const [s] = await db.all<Omit<Session, 'items' | 'checkIn' | 'lightened'> & { lightened: number }>(`SELECT s.id, s.planned_workout_id AS workoutId, w.focus, w.kind, w.title, s.started_at AS startedAt, s.ended_at AS endedAt, s.end_reason AS endReason, s.rest_until AS restUntil, s.rest_started AS restStarted, s.lightened, s.coach_note AS coachNote
      FROM sessions s JOIN planned_workouts w ON w.id = s.planned_workout_id WHERE s.id = ? AND s.deleted_at IS NULL`, [id]);
    if (!s) return null;
    const items = await db.all<Omit<Item, 'logs'>>('SELECT id, exercise_id AS exerciseId, sets, rep_min AS repMin, rep_max AS repMax, rest_seconds AS restSeconds, status, target_weight_kg AS targetKg, reason FROM session_exercises WHERE session_id = ? ORDER BY position', [id]);
    const logs = await db.all<Omit<SetLog, 'form'> & { item: string; form: string | null }>('SELECT l.session_exercise_id AS item, l.set_no AS setNo, l.weight_kg AS weightKg, l.reps, l.reps_left AS repsLeft, l.counted_by AS countedBy, l.form_faults AS form FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id WHERE e.session_id = ? ORDER BY l.set_no', [id]);
    const [checkIn] = await db.all<CheckIn>('SELECT id, session_exercise_id AS itemId, noticed, value, usual, guess, answer FROM check_ins WHERE session_id = ?', [id]);
    return { ...s, lightened: s.lightened === 1, checkIn: checkIn ?? null, items: items.map((i) => ({ ...i, logs: logs.filter((l) => l.item === i.id).map(({ item: _item, form, ...l }) => (form ? { ...l, form: JSON.parse(form) as SetLog['form'] } : l)) })) };
  }

  const activeSession = async (): Promise<string | null> =>
    (await db.all<{ id: string }>('SELECT id FROM sessions WHERE ended_at IS NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1'))[0]?.id ?? null;

  // Earlier workouts with this exercise, newest first.
  async function pastSessions(exerciseId: string, currentSession: string): Promise<PastSession[]> {
    const rows = await db.all<{ id: string; plannedSets: number; repMin: number; status: PastSession['status']; lightened: number }>(`
      SELECT e.id, e.sets AS plannedSets, e.rep_min AS repMin, e.status, s.lightened FROM session_exercises e JOIN sessions s ON s.id = e.session_id
        JOIN planned_workouts w ON w.id = s.planned_workout_id
      WHERE w.kind = 'plan' AND e.exercise_id = ? AND s.id != ? AND s.deleted_at IS NULL
        AND (e.status IN ('pain','unsafe') OR EXISTS (SELECT 1 FROM set_logs l WHERE l.session_exercise_id = e.id))
      ORDER BY s.started_at DESC LIMIT 12`, [exerciseId, currentSession]);
    return Promise.all(rows.map(async ({ id, ...r }) => ({ ...r, lightened: r.lightened === 1, sets: await pastSets(id) })));
  }
  const pastSets = (itemId: string) => db.all<PastSet>('SELECT set_no AS setNo, weight_kg AS weightKg, reps, reps_left AS repsLeft, rest_seconds AS restSeconds FROM set_logs WHERE session_exercise_id = ? ORDER BY set_no', [itemId]);
  const stepFor = (exerciseId: string, user: User) => (exercise(exerciseId).needs.includes('machine') ? user.steps.machine : user.steps.dumbbells);

  // Looks for a hard day after each set. Asks at most once in a workout.
  async function notice(sessionId: string) {
    if ((await db.all('SELECT id FROM check_ins WHERE session_id = ?', [sessionId])).length) return;
    const logs = await db.all<PastSet & { itemId: string; exerciseId: string }>(`
      SELECT e.id AS itemId, e.exercise_id AS exerciseId, l.set_no AS setNo, l.weight_kg AS weightKg, l.reps, l.reps_left AS repsLeft, l.rest_seconds AS restSeconds
      FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id WHERE e.session_id = ? ORDER BY e.position, l.set_no`, [sessionId]);
    const past = new Map<string, PastSession[]>();
    for (const { exerciseId } of logs) if (!past.has(exerciseId)) past.set(exerciseId, await pastSessions(exerciseId, sessionId));
    const hard = hardDay(logs.map((set) => ({ set, past: past.get(set.exerciseId)! })));
    if (!hard) return;
    const answers = await db.all<{ answer: CheckInAnswer }>('SELECT answer FROM check_ins WHERE answer IS NOT NULL AND deleted_at IS NULL');
    await insert('check_ins', { session_id: sessionId, session_exercise_id: logs.at(-1)!.itemId, ...hard, guess: likelyCause(answers.map((a) => a.answer)), created_at: now() });
  }

  // Makes what is left of the workout easier: fewer sets, longer rests and lighter weights.
  async function lighten(sessionId: string, user: User) {
    const s = (await getSession(sessionId))!;
    for (const i of s.items.filter((x) => x.status === 'pending' && x.logs.length < x.sets)) {
      const kg = i.logs.at(-1)?.weightKg ?? i.targetKg ?? (await pastSessions(i.exerciseId, sessionId)).find((p) => p.sets.length)?.sets.at(-1)?.weightKg ?? null;
      const lighter = kg === null ? null : lighterWeight(kg, stepFor(i.exerciseId, user), user.units);
      await db.run('UPDATE session_exercises SET sets = ?, rest_seconds = ?, target_weight_kg = ?, reason = ?, updated_at = ? WHERE id = ?',
        [lightenSets(i.sets, i.logs.length), i.restSeconds + LIMITS.badDay.extraRestSeconds, lighter, 'Lighter today, because it is a hard day.', now(), i.id]);
    }
    await db.run('UPDATE sessions SET lightened = 1, updated_at = ? WHERE id = ?', [now(), sessionId]);
  }

  const setKind = (id: string, kind: Workout['kind']) => db.run('UPDATE planned_workouts SET kind = ?, updated_at = ? WHERE id = ?', [kind, now(), id]);
  async function begin(workoutId: string): Promise<string> {
    const user = await getUser();
    if (!user || trainingAllowed(user.screening, user.urgent !== null) === 'locked') throw new Error('Training is paused until you have been medically checked.');
    const open = await activeSession();
    if (open) return open;
    const [w] = await workouts('id = ?', [workoutId]);
    if (!w) throw new Error('That workout is no longer in your plan.');
    // One the buddy made for home is led by voice, like the short home workout.
    if (w.title && w.place === 'home' && w.kind === 'plan') await setKind(workoutId, 'lazy');
    const id = uuid();
    await insert('sessions', { id, planned_workout_id: workoutId, started_at: now() });
    await emit({ type: 'workout.started', sessionId: id });
    for (const [position, e] of w.exercises.entries()) {
      // The weight and its reason are fixed when the workout starts, so they do not change halfway.
      const next = exercise(e.exerciseId).usesWeight ? suggestWeight(await pastSessions(e.exerciseId, id), e, stepFor(e.exerciseId, user), user.units) : null;
      await insert('session_exercises', { session_id: id, exercise_id: e.exerciseId, position, sets: next?.sets ?? e.sets, rep_min: next?.repMin ?? e.repMin, rep_max: next?.repMax ?? e.repMax, rest_seconds: e.restSeconds, status: 'pending', target_weight_kg: next?.weightKg ?? null, reason: next?.reason ?? null });
    }
    return id;
  }

  async function end(sessionId: string, reason: EndReason) {
    const s = await getSession(sessionId);
    if (!s || s.endedAt !== null) return;
    const result = outcome(s.items.map((i) => ({ ...i, logged: i.logs.length })));
    await db.run('UPDATE sessions SET ended_at = ?, end_reason = ?, rest_until = NULL, rest_started = NULL, updated_at = ? WHERE id = ?', [now(), reason, now(), sessionId]);
    await emit({ type: 'workout.ended', sessionId, reason });
    await db.run('UPDATE planned_workouts SET status = ?, updated_at = ? WHERE id = ?', [result === 'nothing' ? 'planned' : result, now(), s.workoutId]);
    // A quick workout that never really began should not wait around as something left undone.
    // One the buddy made stays, so it can be started again.
    if (result === 'nothing' && s.kind !== 'plan') { if (s.title) await setKind(s.workoutId, 'plan'); else await removeWorkout(s.workoutId); }
  }

  async function stopItem(sessionId: string, itemId: string, status: Exclude<SessionItem['status'], 'pending'>) {
    await db.run('UPDATE session_exercises SET status = ?, updated_at = ? WHERE id = ?', [status, now(), itemId]);
    await db.run('UPDATE sessions SET rest_until = NULL, updated_at = ? WHERE id = ?', [now(), sessionId]);
  }

  const setting = async <T>(key: string): Promise<T | null> => {
    const [row] = await db.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return row ? JSON.parse(row.value) as T : null;
  };
  const putSetting = (key: string, value: unknown) => (value === null
    ? db.run('DELETE FROM settings WHERE key = ?', [key])
    : db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]));

  // Every set the user logged or the camera counted, with the day it was done. Voice-guided sets are left out: the app led them, but nobody counted.
  async function allSets(): Promise<(DaySet & { exerciseId: string; sessionId: string })[]> {
    const rows = await db.all<{ exerciseId: string; sessionId: string; at: number; kg: number | null; reps: number }>(`
      SELECT e.exercise_id AS exerciseId, e.session_id AS sessionId, l.completed_at AS at, l.weight_kg AS kg, l.reps
      FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id JOIN sessions s ON s.id = e.session_id JOIN planned_workouts w ON w.id = s.planned_workout_id
      WHERE l.reps > 0 AND w.kind IN ('plan', 'free') ORDER BY l.completed_at`);
    return rows.map(({ at, ...r }) => ({ ...r, day: toDay(new Date(at)) }));
  }

  // Finished workouts that can become a reel. Left out: workouts stopped for safety, exercises stopped by pain, and guided ones nobody counted.
  async function reels(): Promise<ReelFacts[]> {
    const rows = await db.all<{ id: string; startedAt: number; endedAt: number; reason: string; focus: ReelFacts['focus']; itemId: string; exerciseId: string; status: string; repMax: number; setNo: number; kg: number | null; reps: number }>(`
      SELECT s.id, s.started_at AS startedAt, s.ended_at AS endedAt, s.end_reason AS reason, w.focus, e.id AS itemId, e.exercise_id AS exerciseId, e.status, e.rep_max AS repMax, l.set_no AS setNo, l.weight_kg AS kg, l.reps
      FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id JOIN sessions s ON s.id = e.session_id JOIN planned_workouts w ON w.id = s.planned_workout_id
      WHERE w.kind = 'plan' AND s.ended_at IS NOT NULL AND s.deleted_at IS NULL AND l.reps > 0 ORDER BY l.completed_at, l.rowid`);
    const out = new Map<string, ReelFacts>(), tops = new Map<string, { session: string; best: Lift; before: Lift | null }>(), pain = new Set(rows.filter((r) => r.status === 'pain').map((r) => r.id));
    for (const r of rows) {
      const top = tops.get(r.exerciseId), set = { kg: r.kg, reps: r.reps }, timed = exercise(r.exerciseId).measure === 'seconds';
      const before = top ? (top.session === r.id ? top.before : top.best) : null, best = top ? bestSet([top.best, set])! : set;
      tops.set(r.exerciseId, { session: r.id, best, before });
      const record = !timed && !!before && best === set; // better than every earlier workout. A first workout has no records
      if (SYMPTOMS.some((x) => x.id === r.reason) || pain.has(r.id)) continue;
      const w = out.get(r.id) ?? { id: r.id, at: r.startedAt, day: toDay(new Date(r.startedAt)), focus: r.focus, minutes: Math.max(1, Math.round((r.endedAt - r.startedAt) / 60000)), records: 0, kg: 0, reps: 0, sets: [] };
      out.set(r.id, w);
      if (record) { for (const x of w.sets) if (x.exerciseId === r.exerciseId && x.record) { x.record = false; w.records--; } w.records++; }
      if (!timed) { w.reps += r.reps; w.kg += (r.kg ?? 0) * r.reps; }
      w.sets.push({ itemId: r.itemId, setNo: r.setNo, exerciseId: r.exerciseId, kg: r.kg, reps: r.reps, repMax: r.repMax, record });
    }
    return [...out.values()];
  }

  async function getFacts(today: Day): Promise<{ input: FactInput; facts: string[] }> {
    const user = (await getUser())!, week = await workouts('date >= ? AND date <= ?', [weekStart(today), addDays(weekStart(today), 13)]);
    const thisWeek = week.filter((w) => w.date <= addDays(weekStart(today), 6)), todays = thisWeek.filter((w) => w.date === today);
    const planned = todays.find((w) => w.status === 'planned' && w.kind === 'plan'), next = week.find((w) => w.date > today && w.status === 'planned');
    const done = thisWeek.filter((w) => w.status !== 'planned').length, resting = await modeOf(today) === 'tired';
    const ids = await db.all<{ id: string }>('SELECT id FROM sessions WHERE ended_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 3');
    const sessions = (await Promise.all(ids.map((s) => getSession(s.id)))).filter((s) => s !== null);
    const show = (kg: number) => `${showWeight(kg, user.units)} ${user.units}`;
    const recent = sessions.map((s) => {
      const sets = s.items.filter((i) => i.logs.length).map((i) => { const e = exercise(i.exerciseId), top = bestSet(i.logs.map((l) => ({ kg: l.weightKg, reps: l.reps })))!; return `${e.name} ${top.kg === null ? '' : `${show(top.kg)} × `}${top.reps}${e.measure === 'seconds' ? ' seconds' : ' reps'}`; });
      return `${WEEKDAYS[weekday(toDay(new Date(s.startedAt)))]}, ${s.title ?? FOCUS_NAMES[s.focus]}: ${sets.join(', ') || 'no sets'}${s.kind === 'plan' ? '' : s.kind === 'free' ? ' (counted by the camera)' : ' (guided by voice, not measured)'}.${s.lightened ? ' It was a hard day.' : ''}`;
    });
    const notes = (await Promise.all(sessions.map(async (s) => { const text = await setting<string>(`note:${s.id}`); return text ? [`${WEEKDAYS[weekday(toDay(new Date(s.startedAt)))]}: ${text}`] : []; }))).flat();
    const weights: string[] = [];
    if (planned && trainingAllowed(user.screening, false) === 'full') for (const e of planned.exercises.filter((x) => exercise(x.exerciseId).usesWeight)) {
      const s = suggestWeight(await pastSessions(e.exerciseId, ''), e, stepFor(e.exerciseId, user), user.units);
      if (s.weightKg !== null && s.reason) weights.push(`${exercise(e.exerciseId).name}, ${show(s.weightKg)}. ${s.reason}`);
    }
    const causes = (await db.all<{ answer: CheckInAnswer }>(`SELECT answer FROM check_ins WHERE answer IS NOT NULL AND answer != 'fine' ORDER BY created_at DESC LIMIT 3`)).map((c) => CAUSES.find((x) => x.id === c.answer)!.label);
    const input: FactInput = {
      purpose: user.purpose && withoutContacts(user.purpose, user.name), goal: user.goal, experience: user.experience, units: user.units, injuries: user.injuries.map((x) => x.replace('_', ' ')), equipment: user.equipment, gentle: user.screening === 'see_doctor', unasked: !user.screened, free: !user.freeDays.length,
      weekday: WEEKDAYS[weekday(today)], week: { done, planned: Math.max(done, thisWeek.filter((w) => w.kind === 'plan').length) },
      today: await activeSession() ? 'A workout is open. Pick up where you left off.' : resting ? 'It is a rest day. Drink some water and get to bed early.'
        : !planned && todays.some((w) => w.status !== 'planned') ? 'Today’s training is done. Rest, eat well and sleep.'
          : planned ? `${planned.title ?? FOCUS_NAMES[planned.focus]} is planned, about ${planned.minutes} minutes.` : user.freeDays.length ? 'No workout is planned. Enjoy the rest.' : 'Nothing is planned, so it is your call. Open the camera, start anything, and I will count.',
      next: next ? `${next.title ?? FOCUS_NAMES[next.focus]} on ${WEEKDAYS[weekday(next.date)]}` : null, recent, weights, causes, notes,
    };
    return { input, facts: coachFacts(input) };
  }

  return {
    getUser, getSession, activeSession,

    remindersOn: async () => await setting<boolean>('reminders_on') === true,
    setReminders: (on: boolean) => change(() => putSetting('reminders_on', on)),
    voiceOn: async () => await setting<boolean>('voice_off') !== true,
    setVoice: (on: boolean) => change(() => putSetting('voice_off', on ? null : true)),

    // Without a plan: whether the rest starts by itself after 10 reps.
    autoRest: async () => await setting<boolean>('rest_off') !== true,
    setAutoRest: (on: boolean) => change(() => putSetting('rest_off', on ? null : true)),
    // The apps the user wants in a rest. Only names and addresses are kept here, never a password.
    socialApps: async (): Promise<SocialApp[]> => byUse(await setting<SocialApp[]>('social_apps') ?? FIRST_APPS),
    saveSocialApp: (app: SocialApp) => change(async () => { const all = await setting<SocialApp[]>('social_apps') ?? FIRST_APPS; await putSetting('social_apps', all.some((a) => a.id === app.id) ? all.map((a) => (a.id === app.id ? app : a)) : [...all, app]); }),
    removeSocialApp: (id: string) => change(async () => putSetting('social_apps', (await setting<SocialApp[]>('social_apps') ?? FIRST_APPS).filter((a) => a.id !== id))),
    // Whether the buddy looks by itself if music is on.
    musicCheck: async () => await setting<boolean>('music_off') !== true,
    // The user's YouTube playlists: only names and links, no login.
    playlists: async (): Promise<Playlist[]> => await setting<Playlist[]>('playlists') ?? [],
    savePlaylist: (list: Playlist) => change(async () => putSetting('playlists', [...(await setting<Playlist[]>('playlists') ?? []).filter((l) => l.id !== list.id), list])),
    removePlaylist: (id: string) => change(async () => putSetting('playlists', (await setting<Playlist[]>('playlists') ?? []).filter((l) => l.id !== id))),
    musicVoice: async () => await setting<boolean>('music_voice') === true,
    setMusicVoice: (on: boolean) => change(() => putSetting('music_voice', on || null)),
    // Whether a few seconds of music may be sent to find its name. null: not answered yet.
    nameSongs: () => setting<boolean>('name_songs'),
    setNameSongs: (on: boolean) => change(() => putSetting('name_songs', on)),
    setMusicCheck: (on: boolean) => change(() => putSetting('music_off', on ? null : true)),

    // The buddy's first questions. done: never asked again.
    setPersona: (p: Persona) => change(() => putSetting('persona', p)),
    // Whether replies in the chat are read aloud. null: the user has not chosen yet.
    chatAloud: async () => await setting<boolean>('chat_aloud'),
    setChatAloud: (on: boolean) => change(async () => { await putSetting('chat_aloud', on); if (on) await putSetting('voice_off', null); }),

    // The language of the coach's voice in a workout.
    coachLanguage: async (): Promise<Language> => { const l = await setting<string>('coach_language'); return isLanguage(l) ? l : 'en-IN'; },
    setCoachLanguage: (l: Language) => change(() => putSetting('coach_language', l)),

    // null: not asked yet. The device's own permission is separate, and asked for after this.
    cameraOn: () => setting<boolean>('camera_on'),
    setCamera: (on: boolean) => change(() => putSetting('camera_on', on)),

    // Short clips for a reel. null: not asked yet.
    clipsOn: () => setting<boolean>('clips_on'),
    setClips: (on: boolean) => change(() => putSetting('clips_on', on)),
    getReel: async (id: string): Promise<ReelFacts | null> => (await reels()).find((r) => r.id === id) ?? null,
    // The workouts whose clips may be shown: finished, and without pain or a warning sign.
    getClipWorkouts: async (ids: readonly string[]): Promise<{ session: Session; records: string[] }[]> => {
      const all = await reels(), out: { session: Session; records: string[] }[] = [];
      for (const id of new Set(ids)) {
        const s = await getSession(id);
        if (!s || s.endedAt === null || SYMPTOMS.some((x) => x.id === s.endReason) || s.items.some((i) => i.status === 'pain' || i.status === 'unsafe')) continue;
        out.push({ session: s, records: all.find((r) => r.id === id)?.sets.filter((x) => x.record).map((x) => `${x.itemId}-${x.setNo}`) ?? [] });
      }
      return out;
    },
    getBestWorkout: async (): Promise<ReelFacts | null> => { const all = await reels(), best = bestWorkout(all); return all.find((r) => r.id === best?.id) ?? null; },
    // The language exercise steps are shown in. null: English.
    stepLanguage: () => setting<string>('step_language'),
    setStepLanguage: (code: string | null) => change(() => putSetting('step_language', code)),
    // The user's own words about a finished workout. An empty note is removed.
    getNote: (id: string) => setting<string>(`note:${id}`),
    saveNote: async (id: string, text: string) => { const { name } = (await getUser())!; return change(() => putSetting(`note:${id}`, withoutContacts(text, name).trim().slice(0, 300) || null)); },

    // Whether the user has read why the coach needs the microphone. The device's own answer is not enough: a browser says yes before asking.
    micExplained: async () => await setting<boolean>('mic_explained') === true,
    setMicExplained: () => change(() => putSetting('mic_explained', true)),

    // What the Routine Agent knows about each training day. Desk days are left out: they follow work hours.
    getUsualTimes: async (): Promise<(Usual & { weekday: number })[]> => {
      const user = await getUser(), asked = user?.gymTime;
      if (!asked) return [];
      const all = await starts();
      return user.freeDays.filter((d) => d.place !== 'office').map((d) => ({ weekday: d.weekday, ...usualTime(all, d.weekday, asked) }));
    },
    // Asks the agents which reminders the phone should hold now, and remembers them so the daily limit always holds.
    planReminders: () => change(async (): Promise<{ at: number[]; message: Message | null }> => {
      const c = await routineCheck();
      if (!c) return { at: [], message: null };
      const { commands, message } = coordinate({ type: 'routine.checked', ...c });
      const at = commands.flatMap((x) => (x.type === 'schedule_reminders' ? x.at : []));
      await putSetting('reminder_log', [...c.sent, ...at]);
      return { at, message };
    }),
    // false when it would be one reminder too many, or there is nothing left to remind about.
    snooze: (until: number) => change(async () => {
      const c = await routineCheck();
      if (!c || c.locked || !canSnooze(c, until)) return false;
      await putSetting('snooze', until);
      return true;
    }),
    // A tapped reminder opens the chat with its question, unless it no longer makes sense.
    openReminder: () => change(async () => {
      const c = await routineCheck();
      if (!c || c.locked || c.startedToday || c.restingToday || !c.days.some((d) => d.date === toDay(new Date(c.now)))) return;
      const { message } = await emit({ type: 'reminder.opened' });
      if (message) await post({ role: 'coach', text: `${message.title}. ${message.text}`, source: 'template', action: message.action ?? null });
    }),
    // "I'm lazy", "I'm busy" or "I'm tired": saved with the Motivation Agent's answer.
    giveMood: (mode: DayMode, text: string) => change(async (): Promise<ChatMessage[]> => {
      const user = await getUser();
      if (!user || trainingAllowed(user.screening, user.urgent !== null) === 'locked') throw new Error('Training is paused until you have been medically checked.');
      const { message } = await emit({ type: 'mood.given', mode, style: user.coachStyle });
      return [await post({ role: 'user', text, source: 'user', action: null }), await post({ role: 'coach', text: message!.text, source: 'template', action: message!.action ?? null })];
    }),

    // An offer to move a day the user keeps missing. null when there is nothing to suggest.
    getOffer: async (today: Day): Promise<Offer | null> => {
      const quietUntil = await setting<Day>('offer_after');
      if (quietUntil && today < quietUntil) return null;
      const list = await workouts('date >= ? AND date <= ?', [addDays(today, -21), addDays(today, 9)]);
      const pauses = await db.all<{ a: number; b: number | null }>('SELECT created_at AS a, resolved_at AS b FROM safety_events WHERE deleted_at IS NULL');
      const past = Array.from({ length: 21 }, (_, n) => addDays(today, -n - 1));
      const excused = past.filter((d) => pauses.some((p) => d >= toDay(new Date(p.a)) && (p.b === null || d <= toDay(new Date(p.b)))));
      const rests = await db.all<{ date: Day }>(`SELECT date FROM day_modes WHERE mode = 'tired' AND deleted_at IS NULL`);
      return moveOffer(list.filter((w) => w.kind === 'plan'), list.filter((w) => w.kind !== 'plan' && w.status !== 'planned').map((w) => w.date), [...excused, ...rests.map((r) => r.date)], today);
    },
    answerOffer: (offer: Offer, move: boolean, today: Day) => change(async () => {
      if (move) await db.run(`UPDATE planned_workouts SET date = ?, updated_at = ? WHERE id = ? AND status = 'planned'`, [offer.to, now(), offer.workoutId]);
      await putSetting('offer_after', addDays(today, LIMITS.reminders.askAgainDays));
    }),

    aiAllowed: async () => (await db.all('SELECT id FROM consents WHERE revoked_at IS NULL AND deleted_at IS NULL AND provider = ?', [AGREED])).length > 0,
    allowAi: (yes: boolean) => change(async () => {
      await db.run('UPDATE consents SET revoked_at = ?, updated_at = ? WHERE revoked_at IS NULL', [now(), now()]);
      if (yes) await insert('consents', { type: 'ai', provider: AGREED, granted_at: now() });
    }),
    getChat: async (): Promise<ChatMessage[]> => (await db.all<Omit<ChatMessage, 'workouts'> & { workouts: string | null }>('SELECT id, role, text, source, action, workouts FROM chat_messages ORDER BY created_at DESC, rowid DESC LIMIT 60')).reverse().map(({ workouts: made, ...m }) => (made ? { ...m, workouts: JSON.parse(made) as string[] } : m)),
    addChat: (m: Omit<ChatMessage, 'id'>): Promise<ChatMessage> => change(() => post(m)),
    clearChat: () => change(() => db.run('DELETE FROM chat_messages')),
    // Planned workouts that have not started, with the exercises the rules would also allow in each place.
    getChoices: async (today: Day) => {
      const input = planInput((await getUser())!), { facts } = await getFacts(today);
      const list = input.training === 'locked' ? [] : await ahead(today);
      return { facts, workouts: list.map((w) => ({ ...w, input, slots: slotsFor(w, input) })).filter((w) => w.slots.some((s) => s.options.length > 1)) };
    },
    choiceFits: (w: PlannedWorkout & { input: PlanInput }, picks: string[]) => withChoices(w, picks, w.input) !== null,
    // Checked again against today's answers, inside the same change that saves it. Returns how many workouts changed.
    applyChoices: (changes: readonly PlanChange[], today: Day): Promise<number> => change(async () => {
      const input = planInput((await getUser())!);
      if (input.training === 'locked') return 0;
      let done = 0;
      for (const w of await ahead(today)) {
        const next = changes.find((c) => c.id === w.id), better = next && withChoices(w, next.exercises, input);
        if (!better) continue;
        await db.run('UPDATE planned_exercises SET deleted_at = ?, updated_at = ? WHERE planned_workout_id = ? AND deleted_at IS NULL', [now(), now(), w.id]);
        await addExercises(w.id, better);
        done++;
      }
      return done;
    }),
    getSummaryFacts: async (id: string): Promise<string[]> => {
      const s = (await getSession(id))!, { units } = (await getUser())!;
      return [`Workout: ${s.title ?? FOCUS_NAMES[s.focus]}.${s.lightened ? ' It was a hard day, so the app made it lighter.' : ''}${s.kind === 'plan' ? '' : s.kind === 'free' ? ' Counted by the camera, without a plan.' : ' Guided by voice, not measured.'}`, ...s.items.map((i) => {
        const e = exercise(i.exerciseId), sets = i.logs.map((l) => `${l.weightKg === null ? '' : `${showWeight(l.weightKg, units)} ${units} for `}${l.reps} ${e.measure === 'seconds' ? 'seconds' : 'reps'}`);
        return `${e.name}: ${sets.join(', ') || 'not done'}.`;
      })];
    },
    saveCoachNote: (id: string, note: string) => change(() => db.run('UPDATE sessions SET coach_note = ?, updated_at = ? WHERE id = ?', [note, now(), id])),
    // What the user said about the workout. It is never part of what the coach is told.
    // What the coach knows. Only the list from coachFacts() is ever sent anywhere.
    getFacts,

    getProgress: async (today: Day) => {
      await queue; // a set that is still being saved belongs in here
      const sets = await allSets(), from = addDays(weekStart(today), -7 * (PROGRESS_WEEKS - 1));
      const plan = await workouts('date >= ? AND date <= ?', [from, today]);
      // The exercise trained in the most workouts, with weights first.
      const trained = new Map<string, Set<string>>();
      for (const x of sets.filter((x) => x.day >= from && exercise(x.exerciseId).measure === 'reps')) trained.set(x.exerciseId, (trained.get(x.exerciseId) ?? new Set()).add(x.sessionId));
      const main = [...trained].sort((a, b) => Number(exercise(b[0]).usesWeight) - Number(exercise(a[0]).usesWeight) || b[1].size - a[1].size)[0]?.[0] ?? null;
      const records = [...new Set(sets.map((x) => x.exerciseId))].filter((id) => exercise(id).usesWeight || exercise(id).measure === 'reps')
        .map((id) => bestSet(sets.filter((x) => x.exerciseId === id))!).sort((a, b) => (b.kg ?? 0) - (a.kg ?? 0) || b.reps - a.reps);
      const done = plan.filter((w) => w.status !== 'planned').length;
      return {
        main, bests: main ? weeklyBests(sets.filter((x) => x.exerciseId === main), today) : [], records, done,
        planned: Math.max(done, plan.filter((w) => w.kind === 'plan' && (w.date < today || w.status !== 'planned')).length),
        weeks: plan.length ? Array.from({ length: PROGRESS_WEEKS }, (_, n) => addDays(from, 7 * n)).filter((w) => w >= weekStart(plan[0].date) && w <= today).length : 1,
      };
    },
    getMetrics: (type: MetricId) => db.all<Metric>('SELECT id, date, value FROM body_metrics WHERE type = ? ORDER BY date', [type]),
    saveMetric: (type: MetricId, value: number, date: Day) => change(async () => {
      if (!metricOk(type, value)) throw new Error('That number does not look right.');
      await db.run('DELETE FROM body_metrics WHERE type = ? AND date = ?', [type, date]);
      await insert('body_metrics', { type, value, date });
    }),
    deleteMetric: (id: string) => change(() => db.run('DELETE FROM body_metrics WHERE id = ?', [id])),
    lastPhotoDay: async () => (await db.all<{ date: Day | null }>('SELECT MAX(date) AS date FROM progress_photos'))[0].date,
    getPhotos: (pose: Pose) => db.all<Photo>('SELECT id, date, pose, image FROM progress_photos WHERE pose = ? ORDER BY date, rowid', [pose]),
    addPhoto: (pose: Pose, image: string, date: Day) => change(() => insert('progress_photos', { pose, image, date })),
    deletePhoto: (id: string) => change(() => db.run('DELETE FROM progress_photos WHERE id = ?', [id])),

    // Everything the user has not deleted, in a form they can keep or take elsewhere.
    exportAll: async (): Promise<string> => {
      const out: Record<string, unknown> = { exportedAt: new Date(now()).toISOString() };
      for (const table of [...TABLES].reverse()) out[table] = await db.all(`SELECT * FROM ${table}${table === 'settings' ? '' : ' WHERE deleted_at IS NULL'}`);
      return JSON.stringify(out, null, 2);
    },

    saveAnswers: (a: Answers, today: Day) => change(async () => {
      const result = screen(a.screening);
      if (!result) throw new Error('Every health question needs an answer.');
      if (!isTime(a.gymTime)) throw new Error('That time does not look right.');
      const [old] = await db.all<{ theme: Theme; units: string; dumbbell_step: number | null; machine_step: number | null }>('SELECT theme, units, dumbbell_step, machine_step FROM profiles WHERE deleted_at IS NULL');
      for (const table of ['profiles', 'health_screenings', 'injuries', 'equipment', 'availability']) await clear(table);
      await insert('profiles', { name: a.name, birth_year: a.birthYear, height_cm: a.heightCm, weight_kg: a.weightKg, units: a.units, goal: a.goal, experience: a.experience, coach_style: a.coachStyle, work_start: a.workStart, work_end: a.workEnd, gym_time: a.gymTime, theme: old?.theme ?? 'dark', dumbbell_step: old?.units === a.units ? old.dumbbell_step : null, machine_step: old?.units === a.units ? old.machine_step : null });
      await insert('health_screenings', { answers: JSON.stringify(a.screening), result, rules_version: RULES_VERSION, created_at: now() });
      for (const body_area of a.injuries) await insert('injuries', { body_area });
      for (const type of a.equipment) await insert('equipment', { type });
      for (const d of a.freeDays) await insert('availability', { ...d });
      await replan(today);
    }),

    // Everyone starts with an empty profile, and the chat fills it in. Until the health question is answered, training stays gentle.
    startProfile: () => change(async () => {
      if (await getUser()) return;
      for (const table of ['profiles', 'health_screenings']) await clear(table);
      await insert('profiles', { name: '', birth_year: 0, height_cm: 0, weight_kg: 0, units: 'kg', goal: 'health', experience: 'beginner', coach_style: 'friendly', work_start: '09:00', work_end: '18:00', gym_time: null, theme: 'light' });
      await insert('health_screenings', { answers: '{}', result: 'see_doctor', rules_version: RULES_VERSION, created_at: now() });
    }),
    // Keeps what the user said about themselves in the chat, and plans again if it matters for the plan.
    learn: (l: Learned, today: Day) => change(async () => {
      const user = await getUser();
      if (!user || l.minor) return;
      const row = Object.entries({ name: l.name, goal: l.goal, experience: l.experience, gym_time: l.gymTime ?? (l.days && !user.gymTime ? '18:30' : undefined), height_cm: l.heightCm, weight_kg: l.weightKg }).filter(([, v]) => v !== undefined) as [string, Param][];
      if (row.length) await db.run(`UPDATE profiles SET ${row.map(([k]) => `${k} = ?`).join(', ')}, updated_at = ? WHERE deleted_at IS NULL`, [...row.map(([, v]) => v), now()]);
      for (const type of l.equipment ?? []) if (!user.equipment.includes(type)) await insert('equipment', { type });
      for (const body_area of l.sore ?? []) if (!user.injuries.includes(body_area)) await insert('injuries', { body_area });
      for (const area of l.healed ?? []) await db.run('UPDATE injuries SET deleted_at = ?, updated_at = ? WHERE body_area = ? AND deleted_at IS NULL', [now(), now(), area]);
      for (const day of l.days ?? []) {
        await db.run('UPDATE availability SET deleted_at = ?, updated_at = ? WHERE weekday = ? AND deleted_at IS NULL', [now(), now(), day]);
        await insert('availability', { weekday: day, place: l.place ?? 'gym', minutes: l.minutes ?? (l.place === 'office' ? 10 : l.place === 'home' ? 30 : 45) });
      }
      // A condition always makes training gentle again, also after an earlier "none of these".
      if (l.health && user.screening !== 'cleared') { await clear('health_screenings'); await insert('health_screenings', { answers: JSON.stringify({ condition: true }), result: 'see_doctor', rules_version: RULES_VERSION, created_at: now() }); }
      if (l.goal || l.experience || l.equipment || l.sore || l.healed || l.days || l.health) await replan(today);
    }),
    // The user corrects one thing the buddy goes by. Only what is given is changed.
    correct: (x: Partial<Pick<User, 'name' | 'purpose' | 'goal' | 'experience' | 'injuries' | 'equipment' | 'freeDays'>>, today: Day) => change(async () => {
      const row = (['name', 'goal', 'experience'] as const).filter((k) => x[k] !== undefined);
      if (row.length) await db.run(`UPDATE profiles SET ${row.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE deleted_at IS NULL`, [...row.map((k) => x[k]!), now()]);
      if (x.purpose !== undefined) await putSetting('purpose', withoutContacts(x.purpose ?? '').trim().slice(0, 200) || null);
      if (x.injuries) { await clear('injuries'); for (const body_area of x.injuries) await insert('injuries', { body_area }); }
      if (x.equipment) { await clear('equipment'); for (const type of x.equipment) await insert('equipment', { type }); }
      if (x.freeDays) { await clear('availability'); for (const d of x.freeDays) await insert('availability', d); }
      if (Object.keys(x).some((k) => k !== 'name' && k !== 'purpose')) await replan(today);
    }),
    // The one health question, asked in the chat when it is needed. none: the user read the whole list and none of it is true.
    answerHealth: (none: boolean, today: Day) => change(async () => {
      const answers: ScreeningAnswers = none ? Object.fromEntries(SCREENING.map((q) => [q.id, false])) : { condition: true };
      await clear('health_screenings');
      await insert('health_screenings', { answers: JSON.stringify(answers), result: none ? 'ok' : 'see_doctor', rules_version: RULES_VERSION, created_at: now() });
      await replan(today);
    }),

    // The user says a doctor has approved exercise.
    doctorCleared: (today: Day) => change(async () => {
      await db.run(`UPDATE health_screenings SET result = 'cleared', updated_at = ? WHERE deleted_at IS NULL AND result = 'see_doctor'`, [now()]);
      await replan(today);
    }),
    setPreference: (key: 'theme' | 'coach_style' | 'units' | 'gym_time' | 'dumbbell_step' | 'machine_step', value: string | number) => change(async () => {
      if (typeof value === 'number' && !(value > 0 && value <= 50)) throw new Error('That weight step does not look right.');
      if (key === 'gym_time' && !isTime(value)) throw new Error('That time does not look right.');
      // Steps are in the user's units, so a new unit goes back to its usual steps.
      const reset = key === 'units' && value !== (await getUser())?.units ? ', dumbbell_step = NULL, machine_step = NULL' : '';
      await db.run(`UPDATE profiles SET ${key} = ?${reset}, updated_at = ? WHERE deleted_at IS NULL`, [value, now()]);
    }),

    // Makes a short workout and opens it straight away. The planned one stays available.
    startQuick: (mode: DayMode, today: Day) => change(async () => {
      const user = await getUser(), open = await activeSession();
      if (!user) throw new Error('Set up your profile first.');
      if (open) return open;
      const [plan] = await db.all<{ id: string }>('SELECT id FROM plans WHERE week_start = ? AND deleted_at IS NULL', [weekStart(today)]);
      const id = await addWorkout(plan.id, quickWorkout(mode, today, { ...user, training: trainingAllowed(user.screening, user.urgent !== null) }), mode);
      // A light stretch still means a rest day from the plan.
      if (mode === 'tired') await rest(today); else await setMode(today, mode);
      return begin(id);
    }),
    // A set the camera saw outside any plan. Each one is saved at once, so nothing is lost when the app closes. Gives back the session it belongs to.
    saveLiveSet: (sessionId: string | null, set: { exerciseId: string; reps: number; rest: number | null; gaps: number[]; faults: (FormFault | null)[] }, day: Day) => change(async () => {
      const user = await getUser(), t = now();
      if (!user || trainingAllowed(user.screening, user.urgent !== null) === 'locked') throw new Error('Training is paused until you have been medically checked.');
      if (!Number.isInteger(set.reps) || set.reps < 1 || set.reps > 9999) throw new Error('That number does not look right.');
      let id = sessionId;
      if (!id) {
        await fillPlans(day);
        const [plan] = await db.all<{ id: string }>('SELECT id FROM plans WHERE week_start = ? AND deleted_at IS NULL', [weekStart(day)]), workout = uuid();
        id = uuid();
        await insert('planned_workouts', { id: workout, plan_id: plan.id, date: day, place: 'gym', focus: 'full', minutes: 0, status: 'done', kind: 'free' });
        await insert('sessions', { id, planned_workout_id: workout, started_at: t - Math.round(set.gaps.reduce((a, b) => a + b, 0) * 1000), ended_at: t, end_reason: 'finished' });
      }
      const [last] = await db.all<{ id: string; exerciseId: string; sets: number; position: number }>('SELECT id, exercise_id AS exerciseId, sets, position FROM session_exercises WHERE session_id = ? ORDER BY position DESC LIMIT 1', [id]);
      let item = last;
      if (!item || item.exerciseId !== set.exerciseId) {
        item = { id: uuid(), exerciseId: set.exerciseId, sets: 0, position: last ? last.position + 1 : 0 };
        await insert('session_exercises', { id: item.id, session_id: id, exercise_id: set.exerciseId, position: item.position, sets: 1, rep_min: set.reps, rep_max: set.reps, rest_seconds: 0, status: 'pending' });
      }
      await db.run('UPDATE session_exercises SET sets = ?, updated_at = ? WHERE id = ?', [item.sets + 1, t, item.id]);
      await insert('set_logs', { session_exercise_id: item.id, set_no: item.sets + 1, weight_kg: null, reps: set.reps, reps_left: null, rest_seconds: set.rest, completed_at: t, counted_by: 'camera', rep_seconds: JSON.stringify(set.gaps), form_faults: set.faults.length ? JSON.stringify(set.faults) : null });
      await db.run('UPDATE sessions SET ended_at = ?, updated_at = ? WHERE id = ?', [t, t, id]);
      return id;
    }),
    getLiveReport: async (id: string): Promise<LiveRow[]> => (await db.all<{ exerciseId: string; at: number; reps: number; rest: number | null; gaps: string | null; form: string | null }>(`SELECT e.exercise_id AS exerciseId, l.completed_at AS at, l.reps, l.rest_seconds AS rest, l.rep_seconds AS gaps, l.form_faults AS form
      FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id WHERE e.session_id = ? ORDER BY l.completed_at, e.position, l.set_no`, [id])).map((r) => ({ ...r, gaps: r.gaps ? JSON.parse(r.gaps) as number[] : [], form: r.form ? JSON.parse(r.form) as LiveRow['form'] : [] })),
    // Too tired or unwell: moves what was planned today, without asking for anything.
    restToday: (today: Day) => change(() => rest(today)),
    undoRest: (today: Day) => change(async () => {
      await db.run(`UPDATE planned_workouts SET date = moved_from, moved_from = NULL, updated_at = ? WHERE moved_from = ? AND status = 'planned' AND deleted_at IS NULL`, [now(), today]);
      await setMode(today, null);
    }),
    getDay: async (day: Day): Promise<DayState> => ({
      mode: await modeOf(day),
      movedTo: (await db.all<{ date: string }>(`SELECT date FROM planned_workouts WHERE moved_from = ? AND status = 'planned' AND deleted_at IS NULL LIMIT 1`, [day]))[0]?.date ?? null,
    }),

    ensurePlans: (today: Day) => change(() => fillPlans(today)),
    getWeek: (start: Day) => workouts('date >= ? AND date <= ?', [start, addDays(start, 6)]),
    // What the AI may use for a new workout, and the ones it made that are still ahead, so it can change them.
    getMaking: async (today: Day) => {
      const { facts } = await getFacts(today), made = [...await ahead(today, true), ...await ahead(today)].sort((a, b) => a.date.localeCompare(b.date));
      const user = (await getUser())!, unknown = [user.name ? null : 'what to call them', user.purpose || user.goal !== 'health' ? null : 'why they train'].filter((x) => x !== null);
      return { options: optionsFor(planInput(user)), facts: [user.name ? `Name: ${user.name}.` : null, unknown.length ? `You do not know yet: ${unknown.join(', ')}.` : null, ...facts, ...made.slice(0, 5).map((w) => `Workout ${w.title ? 'you made' : 'planned'}, ${w.date === today ? 'for today' : `for ${WEEKDAYS[weekday(w.date)]}`}, at ${w.place}, ${w.minutes} minutes: ${w.title ?? FOCUS_NAMES[w.focus]}: ${w.exercises.map((e) => `${e.exerciseId} ${e.sets} x ${e.repMax}, rest ${e.restSeconds}`).join('; ')}.`)].filter((x) => x !== null) };
    },
    // Each draft is checked against today's answers. A new workout takes the place of what was planned that day and not started. Gives back the new ones.
    addCustom: (drafts: readonly CustomDraft[], today: Day): Promise<string[]> => change(async () => {
      const input = planInput((await getUser())!), ids: string[] = [], days = new Set<Day>();
      await fillPlans(today);
      for (const draft of drafts) {
        const w = customWorkout(draft, input, today);
        if (!w || days.has(w.date)) continue;
        days.add(w.date);
        for (const old of [...await ahead(today), ...await ahead(today, true)]) if (old.date === w.date) await removeWorkout(old.id);
        const [plan] = await db.all<{ id: string }>('SELECT id FROM plans WHERE week_start = ? AND deleted_at IS NULL', [weekStart(w.date)]);
        ids.push(await addWorkout(plan.id, w, 'plan', w.title));
      }
      return ids;
    }),
    // A workout for what the user said, made without the AI.
    draftFor: async (text: string, turn: number): Promise<CustomDraft | null> => { const user = await getUser(); return user && planDraft(text, planInput(user), turn); },
    removeCustom: (id: string) => change(async () => { if ((await workouts(`id = ? AND title IS NOT NULL AND status = 'planned'`, [id])).length) await removeWorkout(id); }),
    getMade: async (ids: readonly string[]) => (ids.length ? workouts(`id IN (${ids.map(() => '?').join(',')})`, [...ids]) : []),
    // Every session with a set, or stopped for safety, from one day to another, newest first.
    getCalendar: async (from: Day, to: Day): Promise<DoneSession[]> => {
      await queue; // a set that is still being saved belongs in here
      const rows = await db.all<DoneExercise & Pick<DoneSession, 'id' | 'focus' | 'kind' | 'title'> & { started: number; ended: number; reason: EndReason | null; seen: number }>(`
        SELECT s.id, w.focus, w.kind, w.title, s.started_at AS started, COALESCE(s.ended_at, MAX(l.completed_at), s.started_at) AS ended, s.end_reason AS reason, e.exercise_id AS exerciseId,
          COUNT(l.id) AS sets, SUM(l.reps) AS amount, MAX(l.reps) AS best, MAX(l.weight_kg) AS kg, COALESCE(SUM(l.counted_by = 'camera'), 0) AS seen
        FROM sessions s JOIN planned_workouts w ON w.id = s.planned_workout_id LEFT JOIN session_exercises e ON e.session_id = s.id LEFT JOIN set_logs l ON l.session_exercise_id = e.id
        WHERE s.deleted_at IS NULL AND s.started_at >= ? AND s.started_at < ? GROUP BY s.id, e.exercise_id ORDER BY s.started_at DESC, MIN(e.position)`, [fromDay(from).getTime(), fromDay(addDays(to, 1)).getTime()]);
      const all = new Map<string, DoneSession>();
      for (const { id, focus, kind, title, started, ended, reason, seen, ...e } of rows) {
        const s = all.get(id) ?? { id, focus, kind, title, day: toDay(new Date(started)), at: started, minutes: Math.max(1, Math.round((ended - started) / 60_000)), byCamera: false, stopped: SYMPTOMS.some((x) => x.id === reason), exercises: [] };
        s.byCamera ||= seen > 0; if (e.sets) s.exercises.push(e); all.set(id, s);
      }
      return [...all.values()].filter((s) => s.exercises.length || s.stopped);
    },
    getWorkout: async (id: string) => (await workouts('id = ?', [id]))[0] ?? null,

    // Only one workout can be open at a time, so this returns the open one if there is one.
    // today is given when a later workout is started early, so it counts for the day it was really done.
    startSession: (workoutId: string, today?: Day) => change(async () => {
      if (today && !await activeSession()) await db.run(`UPDATE planned_workouts SET date = ?, updated_at = ? WHERE id = ? AND status = 'planned' AND date > ?`, [today, now(), workoutId, today]);
      return begin(workoutId);
    }),
    // Takes back the newest set, so a slip of the finger can be corrected.
    removeLastSet: (sessionId: string) => change(async () => {
      const [last] = await db.all<{ id: string; setNo: number; exerciseId: string }>(`SELECT l.id, l.set_no AS setNo, e.exercise_id AS exerciseId
        FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id JOIN sessions s ON s.id = e.session_id
        WHERE e.session_id = ? AND s.ended_at IS NULL AND e.status = 'pending' ORDER BY l.completed_at DESC, l.rowid DESC LIMIT 1`, [sessionId]);
      if (!last) return;
      await db.run('DELETE FROM set_logs WHERE id = ?', [last.id]);
      await db.run('UPDATE sessions SET rest_until = NULL, updated_at = ? WHERE id = ?', [now(), sessionId]);
      await emit({ type: 'set.removed', sessionId, exerciseId: last.exerciseId, setNo: last.setNo });
    }),

    // restSeconds: the rest the user really took before this set.
    logSet: (sessionId: string, item: Item, log: SetLog, restSeconds: number | null) => change(async () => {
      if (!Number.isInteger(log.reps) || log.reps < 0 || log.reps > 9999) throw new Error('That number does not look right.');
      if (log.weightKg !== null && !(log.weightKg >= 0 && log.weightKg <= 1000)) throw new Error('That weight does not look right.');
      const t = now();
      await insert('set_logs', { session_exercise_id: item.id, set_no: log.setNo, weight_kg: log.weightKg, reps: log.reps, reps_left: log.repsLeft, rest_seconds: restSeconds, completed_at: t, counted_by: log.countedBy ?? 'user',
        weight_by: log.seen?.weightBy ?? null, weight_confidence: log.seen?.confidence ?? null, count_sure: log.seen?.countSure == null ? null : Number(log.seen.countSure), rep_seconds: log.seen?.repSeconds.length ? JSON.stringify(log.seen.repSeconds) : null , form_faults: log.seen?.faults?.length ? JSON.stringify(log.seen.faults) : null });
      await db.run('UPDATE sessions SET rest_started = ?, rest_until = ?, updated_at = ? WHERE id = ?', [t, t + item.restSeconds * 1000, t, sessionId]);
      await emit({ type: 'set.logged', sessionId, exerciseId: item.exerciseId, setNo: log.setNo, weightKg: log.weightKg, reps: log.reps });
      const s = (await getSession(sessionId))!;
      // After the last set there is nothing left to make lighter.
      if (s.kind === 'plan' && nextStep(s.items.map((i) => ({ ...i, logged: i.logs.length })))) await notice(sessionId);
    }),
    // Only the user's own answer is ever saved as the cause.
    answerCheckIn: (sessionId: string, answer: CheckInAnswer) => change(async () => {
      const [c] = await db.all<{ id: string; item: string }>('SELECT id, session_exercise_id AS item FROM check_ins WHERE session_id = ? AND answer IS NULL', [sessionId]);
      if (!c) return;
      await db.run('UPDATE check_ins SET answer = ?, updated_at = ? WHERE id = ?', [answer, now(), c.id]);
      if (answer === 'pain') await db.run(`UPDATE session_exercises SET status = 'pain', updated_at = ? WHERE id = ?`, [now(), c.item]);
      if (answer !== 'fine') await lighten(sessionId, (await getUser())!);
    }),
    endRest: (sessionId: string) => change(() => db.run('UPDATE sessions SET rest_until = NULL, updated_at = ? WHERE id = ?', [now(), sessionId])),
    // Moves an exercise of this workout to be done now. The sets and weights stay as planned.
    doNow: (sessionId: string, itemId: string) => change(async () => {
      const s = await getSession(sessionId), steps = s?.items.map((i) => ({ ...i, logged: i.logs.length })) ?? [], step = nextStep(steps), chosen = steps.find((i) => i.id === itemId);
      if (!step || s!.endedAt !== null || !chosen || itemDone(chosen)) throw new Error('That exercise is not left in this workout.');
      const order = steps.map((i) => i.id).filter((id) => id !== itemId);
      order.splice(step.index, 0, itemId);
      for (const [position, id] of order.entries()) await db.run('UPDATE session_exercises SET position = ?, updated_at = ? WHERE id = ?', [position, now(), id]);
    }),
    skipExercise: (sessionId: string, itemId: string) => change(() => stopItem(sessionId, itemId, 'skipped')),
    endSession: (sessionId: string, reason: 'finished' | 'ended_early') => change(() => end(sessionId, reason)),

    // Also known without a profile, because the camera opens before there is one.
    openUrgent: async (): Promise<{ symptom: SymptomId } | null> => (await db.all<{ symptom: SymptomId }>('SELECT symptom FROM safety_events WHERE resolved_at IS NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1'))[0] ?? null,
    // Carries out exactly what the Safety Agent decides. An urgent symptom ends the workout and pauses training until the user says they were checked.
    reportSafety: (reason: StopReason, sessionId: string | null = null, itemId: string | null = null) => change(async () => {
      const { commands } = await emit({ type: 'safety.reported', sessionId, itemId, reason });
      for (const c of commands) {
        if (c.type === 'stop_exercise') await stopItem(c.sessionId, c.itemId, c.status);
        else if (c.type === 'pause_training') {
          await insert('safety_events', { session_id: c.sessionId, symptom: c.symptom, action_taken: onStop(c.symptom).title, created_at: now() });
          if (c.sessionId) await end(c.sessionId, c.symptom);
        }
      }
    }),
    resolveUrgent: () => change(async () => {
      await db.run('UPDATE safety_events SET resolved_at = ?, updated_at = ? WHERE resolved_at IS NULL', [now(), now()]);
      await emit({ type: 'safety.cleared' });
    }),

    // Finished workouts, newest first.
    getHistory: async (): Promise<PastWorkout[]> => (await db.all<Omit<PastWorkout, 'day' | 'minutes'> & { endedAt: number }>(`
      SELECT s.id, s.started_at AS startedAt, s.ended_at AS endedAt, s.end_reason AS endReason, w.focus, w.kind, w.title,
        (SELECT COUNT(*) FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id WHERE e.session_id = s.id) AS sets
      FROM sessions s JOIN planned_workouts w ON w.id = s.planned_workout_id WHERE s.ended_at IS NOT NULL AND s.deleted_at IS NULL ORDER BY s.started_at DESC`))
      .filter((s) => s.sets > 0 || SYMPTOMS.some((x) => x.id === s.endReason))
      .map(({ endedAt, ...s }) => ({ ...s, day: toDay(new Date(s.startedAt)), minutes: Math.max(1, Math.round((endedAt - s.startedAt) / 60000)) })),
    // What the user said on hard days. Their own words only, never a guess.
    getAnswers: async (): Promise<Answer[]> => (await db.all<{ id: string; at: number; answer: Answer['answer'] }>(`SELECT id, created_at AS at, answer FROM check_ins WHERE answer IS NOT NULL AND answer != 'fine' AND deleted_at IS NULL ORDER BY created_at DESC`))
      .map(({ at, ...a }) => ({ ...a, day: toDay(new Date(at)) })),

    // Each set of this exercise from the most recent earlier workout.
    lastTime: (exerciseId: string, currentSession: string) => db.all<LastTime>(`
      SELECT l.weight_kg AS weightKg, l.reps FROM set_logs l WHERE l.session_exercise_id = (
        SELECT e.id FROM session_exercises e JOIN sessions s ON s.id = e.session_id JOIN planned_workouts w ON w.id = s.planned_workout_id
        WHERE w.kind = 'plan' AND e.exercise_id = ? AND s.id != ? AND s.deleted_at IS NULL AND EXISTS (SELECT 1 FROM set_logs x WHERE x.session_exercise_id = e.id)
        ORDER BY s.started_at DESC LIMIT 1) ORDER BY l.set_no`, [exerciseId, currentSession]),

    // The heaviest set of the weighted exercise the user has trained most.
    getBest: async () => (await db.all<{ exerciseId: string; weightKg: number }>(`
      SELECT e.exercise_id AS exerciseId, MAX(l.weight_kg) AS weightKg FROM set_logs l JOIN session_exercises e ON e.id = l.session_exercise_id
      WHERE l.weight_kg > 0 AND l.reps > 0 GROUP BY e.exercise_id ORDER BY COUNT(DISTINCT e.session_id) DESC, MAX(l.completed_at) DESC LIMIT 1`))[0] ?? null,

    // Really removes the rows, unlike the soft deletes used for syncing.
    deleteEverything: async () => {
      await change(async () => { for (const table of TABLES) await db.run(`DELETE FROM ${table}`); });
      await db.exec('VACUUM');
    },
  };
}
export type Repo = Awaited<ReturnType<typeof openRepo>>;
