// Workout history and the advice drawn from it. No React Native APIs.
import { EXERCISES, cueFor, type ExerciseId } from './engine.ts';

export type SetRecord = { at: number; exercise: ExerciseId; goal: number; reps: number; clean: number; faults: Record<string, number>; repFaults?: string[][] };

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// The last seven days, oldest first.
export function week(sets: readonly SetRecord[], now = new Date()) {
  const trained = new Set(sets.map((s) => dayKey(new Date(s.at))));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
    return { label: DAYS[d.getDay()][0], name: DAYS[d.getDay()], done: trained.has(dayKey(d)) };
  });
}

export function topFault(set: SetRecord): [string, number] | null {
  return Object.entries(set.faults).sort((a, b) => b[1] - a[1])[0] ?? null;
}

export function advice(sets: readonly SetRecord[], exercise: ExerciseId) {
  const name = EXERCISES[exercise].name.toLowerCase();
  const last = sets.filter((s) => s.exercise === exercise).at(-1);
  if (!last) return `This is your first ${name} set with me. Start light and I will check your form.`;
  const fault = topFault(last);
  if (fault) return `Last ${name} set: ${last.clean} of ${last.reps} reps were clean. Focus on this: ${cueFor(exercise, fault[0]).toLowerCase()}.`;
  if (last.reps >= last.goal) return `Your last ${name} set was clean from start to finish. Try ${last.goal + 1} reps, or add a little weight.`;
  return `Your last ${name} set was clean, but stopped at ${last.reps} of ${last.goal}. Aim to finish it this time.`;
}
