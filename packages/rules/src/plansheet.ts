// A trainer's plan on paper, fitted into the workouts the app already made. Fixed rules only.
import { EXERCISES } from '@coachmate/exercises';
import { goodChoice, type Slot } from './choices.ts';

const SAME: Record<string, string> = { db: 'dumbbell', rdl: 'romanian deadlift', ohp: 'shoulder press', overhead: 'shoulder', military: 'shoulder', pushup: 'push up', pressup: 'push up', hamstring: 'leg' };
const LOOSE = new Set(['machine', 'the', 'a', 'with', 'and', 'standing', 'seated', 'easy', 'slow', 'dumbbell', 'one', 'arm', 'of', 'on']);
const words = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, ' ').replace(/\bpull down/, 'pulldown').trim().split(' ').map((w) => (w.length > 2 && !w.endsWith('ss') ? w.replace(/s$/, '') : w)).flatMap((w) => (SAME[w] ?? w).split(' ')).filter(Boolean);
// Every exercise the written name could mean. Empty when the app does not know it: it never guesses a different movement.
export function exercisesNamed(name: string): string[] {
  const said = words(name), main = said.filter((w) => !LOOSE.has(w));
  if (!main.length) return [];
  const all = EXERCISES.map((e) => ({ id: e.id, words: words(e.name) }));
  const exact = all.filter((e) => e.words.join() === said.join());
  // All the words that matter must be the same on both sides, or the paper says a shorter name such as "squats".
  const same = exact.length ? exact : all.filter((e) => { const own = e.words.filter((w) => !LOOSE.has(w)); return main.every((w) => own.includes(w)) && own.every((w) => main.includes(w)); });
  return (same.length ? same : all.filter((e) => main.every((w) => e.words.includes(w)))).map((e) => e.id);
}
// Puts the exercises on the paper into places where the rules already allow them. Everything else stays as it was.
// wanted: for each line on the paper, the exercises it could mean. At most one of them is used.
export function fitPlan(slots: readonly Slot[], wanted: readonly (readonly string[])[]): string[] {
  const all = wanted.flat(), picks = slots.map((s) => s.now);
  for (const line of wanted) {
    if (line.some((id) => picks.includes(id))) continue;
    for (const id of line) {
      const at = slots.findIndex((s, i) => s.options.includes(id) && !all.includes(picks[i]));
      if (at !== -1) { picks[at] = id; break; }
    }
  }
  return goodChoice(slots, picks) ? picks : slots.map((s) => s.now);
}
