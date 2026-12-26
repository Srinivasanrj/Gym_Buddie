// How much to lift next time. Fixed rules only: a language model may explain a result, never decide it.
import { LIMITS } from '@coachmate/config';

export type Units = 'kg' | 'lb';
const LB = 2.2046226;
// Weights are stored in kg. Pounds are shown to the nearest half.
export const showWeight = (kg: number, units: Units) => (units === 'kg' ? Math.round(kg * 100) / 100 : Math.round(kg * LB * 2) / 2);
export const toKg = (value: number, units: Units) => (units === 'kg' ? value : value / LB);

export type PastSet = { setNo: number; weightKg: number | null; reps: number; repsLeft: number | null; restSeconds: number | null };
export type PastSession = {
  plannedSets: number; repMin: number;
  status: 'pending' | 'skipped' | 'pain' | 'unsafe';
  lightened: boolean;      // made easier on a hard day, so it says nothing about normal strength
  sets: PastSet[];
};
export type Prescription = { sets: number; repMin: number; repMax: number };
export type Suggestion = Prescription & { weightKg: number | null; change: 'first' | 'up' | 'build' | 'same' | 'down' | 'easier'; reason: string };

const P = LIMITS.progress;
const round = (n: number) => Math.round(n * 100) / 100;

// past: this exercise's earlier workouts, newest first. step: the smallest jump the user can make, in their units.
export function suggestWeight(past: PastSession[], plan: Prescription, step: number, units: Units): Suggestion {
  const weightOf = (s: PastSession) => { const kg = s.sets.at(-1)?.weightKg; return kg == null ? null : showWeight(kg, units); };
  const make = (weight: number, change: Suggestion['change'], reason: string, own: Partial<Prescription> = {}): Suggestion =>
    ({ ...plan, ...own, weightKg: toKg(weight, units), change, reason });
  const say = (weight: number) => `${weight} ${units}`;
  // Used when no smaller weight is close enough: the same weight, but less of it.
  const easier = (weight: number, why: string) => (plan.sets > 1
    ? make(weight, 'easier', `${why} Stay at ${say(weight)} and do one set fewer.`, { sets: plan.sets - 1 })
    : make(weight, 'easier', `${why} Stay at ${say(weight)} and do fewer reps.`, { repMin: Math.max(1, plan.repMin - 2), repMax: Math.max(1, plan.repMax - 2) }));

  const known = past.find((s) => weightOf(s) !== null);
  if (!known) return { ...plan, weightKg: null, change: 'first', reason: 'First time with this one. Start light, with 2 or 3 reps to spare.' };

  // Pain comes before everything else, even on a hard day.
  const latest = past[0];
  if (latest.status === 'pain' || latest.status === 'unsafe') {
    const weight = weightOf(latest) ?? weightOf(known)!, lower = round(weight - step);
    const why = latest.status === 'pain' ? 'You stopped because of pain last time.' : 'You could not finish safely last time.';
    return lower > 0 ? make(lower, 'down', `${why} Go lighter, and stop if it hurts.`) : easier(weight, why);
  }

  const normal = past.filter((s) => !s.lightened && weightOf(s) !== null);
  if (!normal.length) return make(weightOf(known)!, 'same', 'Last time was a hard day, so there is no change yet.');
  const last = normal[0], weight = weightOf(last)!;
  const failed = (s: PastSession) => s.sets.some((x) => x.reps < s.repMin) && weightOf(s) === weight;

  if (normal.length >= P.failedSessions && normal.slice(0, P.failedSessions).every(failed)) {
    const why = 'The last two workouts fell short of the target.';
    for (let lower = round(weight - step); lower > 0 && lower >= weight * (1 - P.reduceMax) - 0.001; lower = round(lower - step)) {
      if (lower <= weight * (1 - P.reduceMin) + 0.001) return make(lower, 'down', `${why} Drop to ${say(lower)} and build back up.`);
    }
    return easier(weight, why);
  }
  if (failed(last)) return make(weight, 'same', `Last time was short of ${last.repMin} reps. Stay at ${say(weight)} and try again.`);

  const reached = (s: PastSession) => s.sets.length >= Math.max(s.plannedSets, plan.sets)
    && s.sets.every((x) => x.reps >= plan.repMax && x.weightKg !== null && showWeight(x.weightKg, units) >= weight);
  if (!reached(last)) return make(weight, 'same', `Stay at ${say(weight)} until every set reaches ${plan.repMax} reps.`);
  if (last.sets.some((x) => x.repsLeft !== null && x.repsLeft < P.minRepsLeft)) return make(weight, 'same', `Every set reached ${plan.repMax}, but with nothing to spare. Stay at ${say(weight)} once more.`);

  const next = round(weight + step), bigJump = step > weight * P.bigJump + 0.001;
  const ready = normal.slice(0, P.bigJumpAfter);
  if (bigJump && !(ready.length === P.bigJumpAfter && ready.every((s) => weightOf(s) === weight && reached(s)))) {
    return make(weight, 'build', `The next weight is a big jump. Stay at ${say(weight)} until every set reaches ${plan.repMax} reps in ${P.bigJumpAfter} workouts in a row.`);
  }
  return make(next, 'up', `Every set reached ${plan.repMax} reps${bigJump ? ` ${P.bigJumpAfter} times in a row` : ''}${last.sets.every((x) => x.repsLeft !== null) ? ' with some to spare' : ''}. Go up to ${say(next)}.`);
}

// The next weight down for a hard day. Stays the same when there is nothing lighter.
export function lighterWeight(kg: number, step: number, units: Units): number {
  const weight = showWeight(kg, units);
  let lower = weight;
  while (lower - step > 0 && lower > weight * (1 - LIMITS.badDay.lighterBy) + 0.001) lower = round(lower - step);
  return lower === weight ? kg : toKg(lower, units);
}
