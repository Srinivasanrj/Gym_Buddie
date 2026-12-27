import type { Db } from './types.ts';

// Each entry upgrades the database by one version. Never edit one that has shipped: add another.
// Synced tables carry updated_at and deleted_at, ready for syncing.
export const MIGRATIONS = [`
  CREATE TABLE profiles (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, birth_year INTEGER NOT NULL, height_cm REAL NOT NULL, weight_kg REAL NOT NULL,
    units TEXT NOT NULL, goal TEXT NOT NULL, experience TEXT NOT NULL, coach_style TEXT NOT NULL,
    work_start TEXT NOT NULL, work_end TEXT NOT NULL, theme TEXT NOT NULL DEFAULT 'system',
    updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE health_screenings (
    id TEXT PRIMARY KEY, answers TEXT NOT NULL, result TEXT NOT NULL CHECK (result IN ('ok','see_doctor','cleared')),
    rules_version INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE injuries (id TEXT PRIMARY KEY, body_area TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE equipment (id TEXT PRIMARY KEY, type TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE availability (
    id TEXT PRIMARY KEY, weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), place TEXT NOT NULL,
    minutes INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE plans (id TEXT PRIMARY KEY, week_start TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE planned_workouts (
    id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plans(id), date TEXT NOT NULL, place TEXT NOT NULL, focus TEXT NOT NULL,
    minutes INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('planned','done','partial')),
    updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE planned_exercises (
    id TEXT PRIMARY KEY, planned_workout_id TEXT NOT NULL REFERENCES planned_workouts(id), exercise_id TEXT NOT NULL,
    position INTEGER NOT NULL, sets INTEGER NOT NULL, rep_min INTEGER NOT NULL, rep_max INTEGER NOT NULL,
    rest_seconds INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY, planned_workout_id TEXT NOT NULL REFERENCES planned_workouts(id), started_at INTEGER NOT NULL,
    ended_at INTEGER, end_reason TEXT, rest_started INTEGER, rest_until INTEGER,
    updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE session_exercises (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), exercise_id TEXT NOT NULL, position INTEGER NOT NULL,
    sets INTEGER NOT NULL, rep_min INTEGER NOT NULL, rep_max INTEGER NOT NULL, rest_seconds INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','skipped','pain','unsafe')), updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE set_logs (
    id TEXT PRIMARY KEY, session_exercise_id TEXT NOT NULL REFERENCES session_exercises(id), set_no INTEGER NOT NULL,
    weight_kg REAL, reps INTEGER NOT NULL, reps_left INTEGER, rest_seconds INTEGER, completed_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL, deleted_at INTEGER, UNIQUE (session_exercise_id, set_no));
  CREATE TABLE safety_events (
    id TEXT PRIMARY KEY, session_id TEXT REFERENCES sessions(id), symptom TEXT NOT NULL, action_taken TEXT NOT NULL,
    created_at INTEGER NOT NULL, resolved_at INTEGER, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE INDEX workouts_by_date ON planned_workouts(date);
  CREATE INDEX logs_by_exercise ON session_exercises(exercise_id);
`, `
  ALTER TABLE profiles ADD COLUMN dumbbell_step REAL;
  ALTER TABLE profiles ADD COLUMN machine_step REAL;
  ALTER TABLE planned_workouts ADD COLUMN kind TEXT NOT NULL DEFAULT 'plan';
  ALTER TABLE planned_workouts ADD COLUMN moved_from TEXT;
  ALTER TABLE sessions ADD COLUMN lightened INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE session_exercises ADD COLUMN target_weight_kg REAL;
  ALTER TABLE session_exercises ADD COLUMN reason TEXT;
  CREATE TABLE check_ins (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE REFERENCES sessions(id), session_exercise_id TEXT NOT NULL REFERENCES session_exercises(id),
    noticed TEXT NOT NULL CHECK (noticed IN ('reps','rest')), guess TEXT, answer TEXT, created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE day_modes (id TEXT PRIMARY KEY, date TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('lazy','busy','tired')), updated_at INTEGER NOT NULL, deleted_at INTEGER);
`, `
  ALTER TABLE check_ins ADD COLUMN value REAL;
  ALTER TABLE check_ins ADD COLUMN usual REAL;
`, `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE consents (id TEXT PRIMARY KEY, type TEXT NOT NULL CHECK (type IN ('ai')), granted_at INTEGER NOT NULL, revoked_at INTEGER, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE chat_messages (
    id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('user','coach')), text TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('user','ai','template','safety_rule')), action TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE TABLE body_metrics (
    id TEXT PRIMARY KEY, date TEXT NOT NULL, type TEXT NOT NULL, value REAL NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, UNIQUE (type, date));
  -- Never synced: photos stay on this device.
  CREATE TABLE progress_photos (id TEXT PRIMARY KEY, date TEXT NOT NULL, pose TEXT NOT NULL CHECK (pose IN ('front','side','back')), image TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
`, `
  -- The shared log every agent reads. No foreign key: an event stays true even if what it is about goes away.
  CREATE TABLE events (
    id TEXT PRIMARY KEY, at INTEGER NOT NULL, type TEXT NOT NULL, agents TEXT NOT NULL, session_id TEXT, data TEXT NOT NULL,
    updated_at INTEGER NOT NULL, deleted_at INTEGER);
  CREATE INDEX events_by_time ON events(at);
`, `
  ALTER TABLE profiles ADD COLUMN gym_time TEXT;
`, `
  -- Who counted the set: the user, or the camera.
  ALTER TABLE set_logs ADD COLUMN counted_by TEXT NOT NULL DEFAULT 'user';
`, `
  -- Which company the user agreed to. An earlier yes was for another one, so it does not count for Sarvam.
  ALTER TABLE consents ADD COLUMN provider TEXT NOT NULL DEFAULT 'anthropic';
  -- The AI's words after a workout.
  ALTER TABLE sessions ADD COLUMN coach_note TEXT;
`, `
  -- What the camera did. weight_by: 'camera' read it, 'confirmed' the user said yes to it, empty when typed or kept from the set before.
  ALTER TABLE set_logs ADD COLUMN weight_by TEXT CHECK (weight_by IN ('camera','confirmed'));
  ALTER TABLE set_logs ADD COLUMN weight_confidence REAL;
  -- 1 when the whole set was seen, 0 when the user was asked about the count.
  ALTER TABLE set_logs ADD COLUMN count_sure INTEGER;
  ALTER TABLE set_logs ADD COLUMN rep_seconds TEXT; -- a list, one number for each rep
`, `
  -- Every set is now 10 reps. Changes what is still ahead or open. Timed exercises are 40 seconds or more, so they stay.
  UPDATE planned_exercises SET rep_min = 8, rep_max = 10 WHERE rep_max <= 25 AND planned_workout_id IN (SELECT id FROM planned_workouts WHERE status = 'planned');
  UPDATE session_exercises SET rep_min = MIN(rep_min, 8), rep_max = 10 WHERE rep_max BETWEEN 11 AND 25 AND session_id IN (SELECT id FROM sessions WHERE ended_at IS NULL);
`, `
  -- Not used any more: notes are kept in settings. The step stays, so data saved by a test build still opens.
  ALTER TABLE sessions ADD COLUMN user_note TEXT;
`, `
  -- What was wrong in each rep that was judged: a list of names, or null for a good rep.
  ALTER TABLE set_logs ADD COLUMN form_faults TEXT;
`, `
  -- title: only for a workout the AI made for the user. workouts: the ones a message shows, as a list of ids.
  ALTER TABLE planned_workouts ADD COLUMN title TEXT;
  ALTER TABLE chat_messages ADD COLUMN workouts TEXT;
`];

export async function migrate(db: Db): Promise<void> {
  const [{ user_version: version }] = await db.all<{ user_version: number }>('PRAGMA user_version');
  if (version > MIGRATIONS.length) throw new Error('This data was saved by a newer version of the app. Please update the app.');
  for (let v = version; v < MIGRATIONS.length; v++) {
    await db.tx(async () => { await db.exec(MIGRATIONS[v]); await db.exec(`PRAGMA user_version = ${v + 1}`); });
  }
}

// Children first, so nothing points at a missing row.
export const TABLES = ['events', 'settings', 'consents', 'chat_messages', 'body_metrics', 'progress_photos', 'day_modes', 'check_ins', 'safety_events', 'set_logs', 'session_exercises', 'sessions', 'planned_exercises', 'planned_workouts', 'plans', 'availability', 'equipment', 'injuries', 'health_screenings', 'profiles'];
