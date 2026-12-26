import type { BodyArea, Equipment, Place } from '@coachmate/exercises';
import type { ActionId, Cause, CheckInAnswer, CoachStyle, DayMode, Experience, Focus, FreeDay, Goal, ReelSet, ScreeningAnswers, ScreeningResult, SessionItem, SymptomId, Units } from '@coachmate/rules';

export type Param = string | number | null;
// The few operations the app needs, so the same SQL runs on phones, on the web and in tests.
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: Param[]): Promise<void>;
  all<T>(sql: string, params?: Param[]): Promise<T[]>;
  tx<T>(work: () => Promise<T>): Promise<T>;
}

export type { Units };
export type Steps = { dumbbells: number; machine: number }; // smallest weight jumps, in the user's units
export type Theme = 'system' | 'light' | 'dark';
export type Answers = {
  name: string; birthYear: number; heightCm: number; weightKg: number; units: Units;
  goal: Goal; experience: Experience; coachStyle: CoachStyle;
  workStart: string; workEnd: string; gymTime: string;
  screening: ScreeningAnswers;
  injuries: BodyArea[]; equipment: Equipment[]; freeDays: FreeDay[];
};
export type User = Omit<Answers, 'screening' | 'gymTime'> & {
  gymTime: string | null; // null only for a profile made before the app asked
  theme: Theme; steps: Steps; screening: ScreeningResult; urgent: { id: string; symptom: SymptomId } | null };

export type PlanExercise = { exerciseId: string; sets: number; repMin: number; repMax: number; restSeconds: number };
export type PlanChange = { id: string; date: string; exercises: string[] };
export type WorkoutStatus = 'planned' | 'done' | 'partial';
export type Workout = { id: string; date: string; place: Place; focus: Focus; minutes: number; status: WorkoutStatus; kind: 'plan' | DayMode; movedFrom: string | null; exercises: PlanExercise[] };
export type DayState = { mode: DayMode | null; movedTo: string | null };

// What the camera knows about a set. Only written, for later comparison.
export type Seen = { weightBy: 'camera' | 'confirmed' | null; confidence: number | null; countSure: boolean | null; repSeconds: number[] };
export type SetLog = { setNo: number; weightKg: number | null; reps: number; repsLeft: number | null; countedBy?: 'user' | 'camera'; seen?: Seen };
export type Item = PlanExercise & { id: string; status: SessionItem['status']; targetKg: number | null; reason: string | null; logs: SetLog[] };
// answer is null while the coach is still waiting for one.
export type CheckIn = { id: string; itemId: string; noticed: 'reps' | 'rest'; value: number | null; usual: number | null; guess: Cause | null; answer: CheckInAnswer | null };
export type EndReason = 'finished' | 'ended_early' | SymptomId;
export type Session = {
  id: string; workoutId: string; focus: Focus; kind: Workout['kind']; startedAt: number; endedAt: number | null; endReason: EndReason | null;
  restUntil: number | null; restStarted: number | null; lightened: boolean; coachNote: string | null; userNote: string | null; checkIn: CheckIn | null; items: Item[];
};

export type PastWorkout = { id: string; day: string; startedAt: number; minutes: number; focus: Focus; kind: Workout['kind']; sets: number; endReason: EndReason };
// A finished workout, as shown in a reel. kg is all weight moved: weight times reps.
export type ReelFacts = { id: string; at: number; day: string; focus: Focus; minutes: number; records: number; kg: number; reps: number; sets: (ReelSet & { itemId: string; setNo: number })[] };
export type Answer = { id: string; day: string; answer: Exclude<CheckInAnswer, 'fine'> };
export type ChatMessage = { id: string; role: 'user' | 'coach'; text: string; source: 'user' | 'ai' | 'template' | 'safety_rule'; action: ActionId | null };
export type Metric = { id: string; date: string; value: number }; // kg or cm
export type Pose = 'front' | 'side' | 'back';
export type Photo = { id: string; date: string; pose: Pose; image: string }; // image: a data URI
