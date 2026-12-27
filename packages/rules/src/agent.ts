// What the AI may do through its tools, and the checks on it. The phone carries it out and checks it again.
import type { BodyArea, Equipment, Place } from '@coachmate/exercises';
import type { CustomDraft } from './custom.ts';
import type { Learned } from './learn.ts';
import type { Persona } from './persona.ts';
import type { Experience, Goal } from './planning.ts';

export const REMEMBER = {
  goals: ['health', 'strength', 'muscle', 'lose_weight'] as const satisfies readonly Goal[], levels: ['beginner', 'intermediate'] as const satisfies readonly Experience[],
  areas: ['neck', 'shoulder', 'wrist_elbow', 'lower_back', 'hip', 'knee', 'ankle'] as const satisfies readonly BodyArea[],
  equipment: ['dumbbells', 'bench', 'band'] as const satisfies readonly Equipment[], places: ['gym', 'home', 'office'] as const satisfies readonly Place[],
  days: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const,
};
export type Memory = Learned & { purpose?: string };
// What the agent did while it answered. sessions: new workouts. persona: who the buddy should be from now on.
export type Done = { memory?: Memory; sessions?: CustomDraft[]; persona?: Persona };

// Messages from the app to the AI, never shown and never saved. They start the conversation, or tell it what just happened.
const NOTE = '[App note] ';
export const NOTES = {
  opened: `${NOTE}The user has just opened a new chat and has not said anything yet. Write the first message.`,
  healthy: `${NOTE}The user has just answered the health question. Nothing on the list applies, so full workouts are allowed now. Go on with what they wanted before. If that was a workout, make it now.`,
};
export const isNote = (text: string) => text.startsWith(NOTE);

const pick = <T extends string>(x: unknown, all: readonly T[]): T | undefined => all.find((v) => v === x);
const picks = <T extends string>(x: unknown, all: readonly T[]): T[] | undefined => { const got = Array.isArray(x) ? all.filter((v) => x.includes(v)) : []; return got.length ? got : undefined; };
const words = (x: unknown, max: number) => (typeof x === 'string' && x.trim() ? x.replace(/\s+/g, ' ').trim().slice(0, max) : undefined);
// Takes only what is known and possible, and drops the rest.
export function readMemory(x: unknown): Memory | null {
  const { name, purpose, goal, experience, equipment, sore, healed, days, place, minutes, gymTime, condition, under18 } = (x ?? {}) as Record<string, unknown>;
  const called = words(name, 40), numbers = Array.isArray(days) ? [...new Set(days.map((d) => (typeof d === 'number' ? d : REMEMBER.days.indexOf(String(d).toLowerCase() as 'monday'))).filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort() : [];
  const out: Memory = {
    name: called && /^\p{L}[\p{L}\p{M} .'’-]*$/u.test(called) ? called[0].toUpperCase() + called.slice(1) : undefined, purpose: words(purpose, 200),
    goal: pick(goal, REMEMBER.goals), experience: pick(experience, REMEMBER.levels), equipment: picks(equipment, REMEMBER.equipment), sore: picks(sore, REMEMBER.areas), healed: picks(healed, REMEMBER.areas),
    days: numbers.length ? numbers : undefined, place: pick(place, REMEMBER.places), minutes: typeof minutes === 'number' && minutes >= 5 && minutes <= 90 ? Math.round(minutes) : undefined,
    gymTime: typeof gymTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(gymTime) ? gymTime : undefined, health: condition === true ? true : undefined, minor: under18 === true ? true : undefined,
  };
  if (out.sore && out.healed) out.healed = out.healed.filter((a) => !out.sore!.includes(a));
  for (const k of Object.keys(out) as (keyof Memory)[]) if (out[k] === undefined) delete out[k];
  return Object.keys(out).length ? out : null;
}
// Later news wins; lists grow.
export function joinMemory(a: Memory | undefined, b: Memory): Memory {
  const both = <T,>(x?: T[], y?: T[]) => (x || y ? [...new Set([...(x ?? []), ...(y ?? [])])] : undefined), out = { ...a, ...b, sore: both(a?.sore, b.sore), healed: both(a?.healed, b.healed), equipment: both(a?.equipment, b.equipment), days: both(a?.days, b.days) };
  for (const k of Object.keys(out) as (keyof Memory)[]) if (out[k] === undefined) delete out[k];
  return out;
}
