// Workouts the AI puts together for one person. It picks the exercises, sets, reps and rest; these rules keep it safe and within the time.
import { LIMITS } from '@coachmate/config';
import { EXERCISES, type Exercise } from '@coachmate/exercises';
import { replyProblem } from './chat.ts';
import { addDays, type Day } from './dates.ts';
import { available, FOCUS_NAMES, secondsFor, type Focus, type PlanInput, type PlannedExercise, type PlannedWorkout } from './planning.ts';

export type CustomPlace = 'gym' | 'home';
// fit: the user named the time, so the workout has to fill it. warmUp: false when they do not want one.
// only: nothing besides the exercises they named. sets, reps: what they asked for in every exercise. named, setsSaid, amountSaid: this exercise, its sets or its reps came from the user, so the time never changes them.
export type CustomDraft = { title: string; inDays: number; place: CustomPlace; minutes: number; fit?: boolean; warmUp?: boolean; only?: boolean; sets?: number; reps?: number; exercises: { id: string; sets: number; amount: number; rest: number; named?: boolean; setsSaid?: boolean; amountSaid?: boolean }[] };
export type CustomWorkout = PlannedWorkout & { title: string };

// Everything this person may do in each place. Only these are ever offered to the AI.
export const optionsFor = (input: PlanInput): Record<CustomPlace, string[]> => {
  const ids = (place: CustomPlace) => (input.training === 'locked' ? [] : EXERCISES.filter((e) => available(e, place, input)).map((e) => e.id));
  return { gym: ids('gym'), home: ids('home') };
};
const within = (n: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, Math.round(Number.isFinite(n) ? n : least)));

function dose(e: Exercise, want: CustomDraft['exercises'][number], input: PlanInput): PlannedExercise {
  const C = LIMITS.custom, sets: readonly [number, number] = [1, input.experience === 'beginner' ? C.sets.beginner : C.sets.most];
  if (e.pattern === 'warmup') { const s = within(want.amount, C.warmUp); return { exerciseId: e.id, sets: 1, repMin: Math.min(s, 120), repMax: s, restSeconds: 0 }; }
  if (e.measure === 'seconds') { const s = within(want.amount, C.seconds); return { exerciseId: e.id, sets: within(want.sets, sets), repMin: want.amountSaid ? s : Math.max(10, s - 10), repMax: s, restSeconds: within(want.rest, C.rest) }; }
  const reps = within(want.amount, C.reps);
  return { exerciseId: e.id, sets: within(want.sets, sets), repMin: Math.max(1, reps - 2), repMax: reps, restSeconds: within(want.rest, C.rest) };
}
function focusOf(list: Exercise[]): Focus {
  const real = new Set(list.filter((e) => e.pattern !== 'warmup' && e.pattern !== 'mobility' && e.pattern !== 'core').map((e) => e.pattern));
  if (!real.size) return list.some((e) => e.pattern === 'core') ? 'full' : 'mobility';
  if ([...real].every((p) => p === 'push' || p === 'pull')) return 'upper';
  return [...real].every((p) => p === 'legs' || p === 'hinge') ? 'lower' : 'full';
}

// Fills the time the user has: first up to 3 sets, then more exercises of the same kind, then more sets, core and stretches, and last a longer rest.
function fill(list: PlannedExercise[], allowed: Exercise[], input: PlanInput, room: number, draft: CustomDraft, fixed: Set<string>) {
  const C = LIMITS.custom, known = (p: PlannedExercise) => allowed.find((e) => e.id === p.exerciseId)!, warm = (p: PlannedExercise) => known(p).pattern === 'warmup';
  const time = () => list.reduce((n, p) => n + secondsFor(p, known(p)), 0), kinds = new Set(list.filter((p) => !warm(p)).map((p) => known(p).pattern)), most = input.experience === 'beginner' ? C.sets.beginner : C.sets.most;
  // Does one step, and takes it back if it goes over the time.
  const grow = (p: PlannedExercise, key: 'sets' | 'restSeconds', by: number, top: number) => { if (warm(p) || (key === 'sets' && fixed.has(p.exerciseId)) || p[key] + by > top) return false; p[key] += by; if (time() <= room) return true; p[key] -= by; return false; };
  const byLeast = (key: 'sets' | 'restSeconds') => [...list].sort((a, b) => a[key] - b[key]);
  const moreSets = (top: number) => byLeast('sets').some((p) => grow(p, 'sets', 1, top));
  const another = (fits: (e: Exercise) => boolean) => {
    if (draft.only || list.length >= C.exercises) return false;
    return allowed.some((e) => {
      if (!fits(e) || list.some((p) => p.exerciseId === e.id)) return false;
      for (const sets of draft.sets ? [draft.sets] : [Math.min(3, most), 2, 1]) { list.push(dose(e, { id: e.id, sets, amount: e.measure === 'seconds' ? 30 : draft.reps ?? LIMITS.reps.aim, rest: 60 }, input)); if (time() <= room) { if (draft.sets) fixed.add(e.id); return true; } list.pop(); }
      return false;
    });
  };
  while (moreSets(Math.min(3, most)) || another((e) => kinds.has(e.pattern) && e.pattern !== 'warmup') || moreSets(most) || another((e) => e.pattern === 'core') || another((e) => e.pattern === 'mobility') || byLeast('restSeconds').some((p) => grow(p, 'restSeconds', 5, 120)));
}

// null when nothing in the draft is allowed.
export function customWorkout(draft: CustomDraft, input: PlanInput, today: Day): CustomWorkout | null {
  const allowed = new Set(optionsFor(input)[draft.place]), seen = new Set<string>(), minutes = within(draft.minutes, LIMITS.custom.minutes);
  const known = (id: string) => EXERCISES.find((e) => e.id === id)!, noWarmUp = draft.warmUp === false || (draft.fit && draft.warmUp !== true && minutes < LIMITS.warmUpMinMinutes);
  const wanted = draft.exercises.filter(({ id }) => allowed.has(id) && !(noWarmUp && known(id).pattern === 'warmup') && !seen.has(id) && seen.add(id)).slice(0, LIMITS.custom.exercises);
  const list = wanted.map((w) => dose(known(w.id), w, input));
  const time = () => list.reduce((n, p) => n + secondsFor(p, known(p.exerciseId)), 0), room = minutes * 60 * (draft.fit ? 1 : 1.1);
  // Too long for the time there is: one set less where there are the most, and then one exercise less.
  // What the user named themselves stays, also when that takes longer.
  const asked = (key: 'named' | 'setsSaid') => new Set(wanted.filter((w) => w[key]).map((w) => w.id)), named = asked('named'), fixed = asked('setsSaid');
  while (time() > room) {
    const most = list.filter((p) => !fixed.has(p.exerciseId)).reduce<PlannedExercise | null>((a, b) => (a && a.sets > b.sets ? a : b), null), extra = list.findLastIndex((p) => !named.has(p.exerciseId));
    if (most && (most.sets > 2 || (list.length <= 5 && most.sets > 1))) most.sets--; else if (list.length > 1 && extra >= 0) list.splice(extra, 1); else if (most && most.sets > 1) most.sets--; else break;
  }
  if (!list.some((p) => known(p.exerciseId).pattern !== 'warmup')) return null;
  if (draft.fit) fill(list, [...allowed].map(known), input, input.training === 'gentle' ? Math.min(room, LIMITS.gentleMaxMinutes * 60) : room, draft, fixed);
  const focus = focusOf(list.map((p) => known(p.exerciseId))), title = draft.title.replace(/\s+/g, ' ').trim().slice(0, 40);
  return { title: title.length > 1 && !replyProblem(title, []) ? title : FOCUS_NAMES[focus], date: addDays(today, within(draft.inDays, [0, 6])), place: draft.place, focus, minutes: Math.max(1, Math.min(time() > room ? Infinity : minutes, Math.ceil(time() / 60))), exercises: list };
}
