// Puts together workouts for one person, from the exercises the app's rules allow them. The app checks and trims every number again.
import { LIMITS } from '@coachmate/config';
import { exercise } from '@coachmate/exercises';
import type { CustomDraft } from '@coachmate/rules';
import { NoObjectGeneratedError, parsePartialJson, type LanguageModel } from 'ai';
import { z } from 'zod';
import { again, ask } from './ai.ts';
import { SARVAM } from './config.ts';
import type { Ask } from './model.ts';
import { PERSONAS, reminder, list, SESSION_RULES, STYLES } from './prompt.ts';
import type { Spend } from './usage.ts';

export type SessionAsk = Ask & { options: { gym: string[]; home: string[] } };
export type Sessions = { sessions: CustomDraft[] };
export type SessionMaker = (a: SessionAsk, spend?: Spend) => Promise<Sessions>;

export const sessionMaker = (model: LanguageModel): SessionMaker => async (a, spend) => {
  const all = [...new Set([...a.options.gym, ...a.options.home])] as [string, ...string[]], places = (['gym', 'home'] as const).filter((p) => a.options[p].length) as ['gym' | 'home'];
  const schema = z.object({
    days: z.number(), // first, so the AI settles this before it writes any workout
    sessions: z.array(z.object({ title: z.string(), inDays: z.number(), place: z.enum(places), minutes: z.number(), exercises: z.array(z.object({ id: z.enum(all), sets: z.number(), amount: z.number(), rest: z.number() })) })),
  });
  const lines = all.map((id) => { const e = exercise(id); return `${id}: ${e.name}, ${e.pattern}, ${e.muscles}, ${e.measure}${e.perSide ? ' on each side' : ''}, at ${places.filter((p) => a.options[p].includes(id)).join(' or ')}`; });
  const go = (temperature?: number) => ask({
    model, name: 'custom_workouts', schema, spend, temperature, maxOutputTokens: 2500, timeout: SARVAM.timeouts.session, think: 'low',
    instructions: `${SESSION_RULES}\n\n${a.persona ? `Who you are. ${PERSONAS[a.persona]}\n\n` : ''}Style. ${STYLES[a.style]}\n\n${list('exercises', lines)}\n\n${list('facts', a.facts)}`,
    messages: a.messages.map((m, i) => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, content: i === a.messages.length - 1 ? `${m.text}\n\n${reminder(a)}` : m.text })),
  });
  // The model sometimes writes everything and then only blank space until it is cut off. What it had finished by then is still good.
  const finished = async (e: unknown) => {
    const { value } = await parsePartialJson(NoObjectGeneratedError.isInstance(e) ? e.text?.trimEnd() : undefined), got = schema.safeParse(value);
    if (!got.success) throw e;
    return got.data;
  };
  return again(async (t) => { const { days, sessions } = await go(t).catch(finished); return { sessions: sessions.filter((x) => x.exercises.some((e) => a.options[x.place].includes(e.id))).slice(0, Math.min(LIMITS.custom.sessions, Math.max(1, Math.round(days)))) }; });
};
