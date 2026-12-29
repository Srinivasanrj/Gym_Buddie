// Holds a workout the AI made to what the user asked for: the exercises they named, the sets, the reps and the place.
// The safety rules come after this, in customWorkout, and still have the last word.
import { LIMITS } from '@coachmate/config';
import { EXERCISES, type Exercise } from '@coachmate/exercises';
import type { CustomDraft, CustomPlace } from './custom.ts';

// sets, amount and reps: 0 when they did not say it. amount is reps, or seconds for a hold.
export type Wishes = { exercises: { id: string; sets: number; amount: number }[]; only: boolean; sets: number; reps: number; place: CustomPlace | null };

const known = (id: string): Exercise | undefined => EXERCISES.find((e) => e.id === id), kind = (e: Exercise) => e.name.toLowerCase().replace(/ machine$/, '').split(' ').at(-1);
// The same exercise, or the same movement in a form this person can do there: a squat without the dumbbell.
const possible = (id: string, here: readonly string[]): string | null => {
  const e = known(id);
  return !e ? null : here.includes(id) ? id : here.find((x) => kind(known(x)!) === kind(e) && known(x)!.pattern === e.pattern) ?? null;
};

export function keepWishes(drafts: readonly CustomDraft[], w: Wishes, allowed: Record<CustomPlace, readonly string[]>): { sessions: CustomDraft[]; missing: string[] } {
  const found = new Set<string>(), one = drafts.length === 1, fits = (place: CustomPlace) => w.exercises.filter((x) => possible(x.id, allowed[place])).length;
  const placeOf = (d: CustomDraft): CustomPlace => {
    if (w.place && allowed[w.place].length) return w.place;
    const other = d.place === 'gym' ? 'home' : 'gym';
    return one && fits(other) > fits(d.place) ? other : d.place;
  };
  const sessions = drafts.map((d, day): CustomDraft => {
    const place = placeOf(d), own = new Map(d.exercises.map((e) => [e.id, e])), said = new Map<string, Wishes['exercises'][number]>();
    for (const x of w.exercises) {
      const id = possible(x.id, allowed[place]);
      // With several days, a named exercise stays on the days the AI gave it. One that it left out goes into the first day.
      if (!id || (!one && !own.has(id) && (day > 0 || drafts.some((o) => o.exercises.some((e) => e.id === id))))) continue;
      found.add(x.id);
      if (!said.has(id)) said.set(id, { ...x, id });
    }
    const others = d.exercises.filter((e) => !said.has(e.id)), warm = others.filter((e) => known(e.id)?.pattern === 'warmup'), rest = others.filter((e) => !warm.includes(e)), only = w.only && one && said.size > 0;
    const named = [...said.keys()].map((id) => own.get(id) ?? { id, sets: 3, amount: known(id)!.measure === 'seconds' ? 30 : LIMITS.reps.aim, rest: 60 });
    return {
      ...d, place, ...(only && { only }), ...(w.sets > 0 && { sets: w.sets }), ...(w.reps > 0 && { reps: w.reps }),
      exercises: [...(only && d.warmUp !== true ? [] : warm), ...named, ...(only ? [] : rest)].map((e) => {
        const x = known(e.id), mine = said.get(e.id);
        if (!x || x.pattern === 'warmup') return e;
        const reps = x.measure === 'reps', sets = mine?.sets || w.sets, amount = mine?.amount || (reps ? w.reps : 0);
        // A set ends at 10 reps, unless they asked for another number.
        return { ...e, sets: sets || e.sets, amount: amount || (reps ? Math.min(e.amount, LIMITS.reps.aim) : e.amount), ...(mine && { named: true }), ...(sets > 0 && { setsSaid: true }), ...(amount > 0 && { amountSaid: true }) };
      }),
    };
  });
  return { sessions, missing: w.exercises.filter((x) => !found.has(x.id)).map((x) => known(x.id)?.name ?? x.id) };
}
