// "Plan a workout for me." Whether the user asks for that, and a workout made by fixed rules for when the AI is slow or not there.
import { LIMITS } from '@coachmate/config';
import { EXERCISES, type Pattern } from '@coachmate/exercises';
import { optionsFor, type CustomDraft } from './custom.ts';
import type { PlanInput } from './planning.ts';

const tidy = (text: string) => text.toLowerCase().replace(/[’`]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const THING = '(?:workouts?|work out|routine|training|exercises?|session)';
const ASKS = new RegExp(`\\b(?:plan|make|create|build|design|prepare|put together)\\b(?: \\S+){0,5} ${THING}\\b|\\b(?:give|get|need|want|suggest)(?: me)? (?:a|an|another|some|new|\\d+)\\b(?: \\S+){0,4} ${THING}\\b|\\b(?:workout|exercise|training) plan\\b`);
const OTHER = /\b(?:don't|do not|not|never|stop|end|finish|skip|what|what's|why|when|who|which|music|songs?|playlist|harder|easier)\b/;
export const planAsked = (text: string): boolean => { const t = tidy(text); return ASKS.test(t) && !OTHER.test(t); };

const WORDS: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60 };
// How long, if they said it.
export function minutesAsked(text: string): number | null {
  const t = tidy(text), n = /\b(\d{1,3}) ?min/.exec(t)?.[1], word = /\b(forty five|five|ten|fifteen|twenty|thirty|forty|sixty) min/.exec(t)?.[1];
  const said = n ? Number(n) : word ? WORDS[word] : /\bhalf (?:an |a )?hour\b/.test(t) ? 30 : /\b(?:an|one|1) hour\b/.test(t) ? 60 : null;
  return said === null ? null : Math.min(LIMITS.custom.minutes[1], Math.max(LIMITS.custom.minutes[0], said));
}
const PARTS: [RegExp, string, Pattern[]][] = [
  [/\b(?:legs?|lower body|glutes?|thighs?)\b/, 'Legs', ['legs', 'hinge']], [/\b(?:upper body|chest|arms?|shoulders?|back|push|pull)\b/, 'Upper Body', ['push', 'pull']],
  [/\b(?:core|abs|belly|stomach)\b/, 'Core', ['core']], [/\b(?:stretch(?:es|ing)?|mobility|yoga)\b/, 'Stretch', ['mobility']],
];
// A workout at home for what they asked. turn: another number gives other exercises. null: nothing is safe for them.
export function planDraft(text: string, input: PlanInput, turn = 0): CustomDraft | null {
  const t = tidy(text), minutes = minutesAsked(text) ?? LIMITS.lazyMinutes, [, name, wanted] = PARTS.find(([re]) => re.test(t)) ?? [null, 'Full Body', ['legs', 'push', 'core', 'hinge', 'pull'] as Pattern[]];
  const home = new Set(optionsFor(input).home), all = EXERCISES.filter((e) => home.has(e.id) && e.pattern !== 'warmup'), fits = all.filter((e) => wanted.includes(e.pattern)), from = fits.length ? fits : all;
  if (!from.length) return null;
  // One of each kind in turn, so it is never all the same.
  const groups = [...new Set(from.map((e) => e.pattern))].sort((a, b) => wanted.indexOf(a) - wanted.indexOf(b)).map((p) => { const g = from.filter((e) => e.pattern === p), at = turn % g.length; return [...g.slice(at), ...g.slice(0, at)]; });
  const picked = Array.from({ length: Math.max(...groups.map((g) => g.length)) }, (_, i) => groups.flatMap((g) => g[i] ?? [])).flat().slice(0, Math.min(LIMITS.custom.exercises, Math.max(1, Math.round(minutes / 2.5))));
  return { title: `${minutes} Minute ${fits.length ? name : 'Easy Moves'}`, inDays: 0, place: 'home', minutes, fit: true, exercises: picked.map((e) => ({ id: e.id, sets: 2, amount: e.measure === 'seconds' ? 30 : 10, rest: 30 })) };
}
