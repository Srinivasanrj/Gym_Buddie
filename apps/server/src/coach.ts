import { LIMITS } from '@coachmate/config';
import { EXERCISES } from '@coachmate/exercises';
import { freshWords, goodChoice, isNote, type Done, isAiAction, isLanguage, isPersona, replyProblem, urgentInText, withoutContacts, type ActionId, type SymptomId } from '@coachmate/rules';
import { NoKeyError, type Ask, type Choice, type CoachModel, type PlanAsk, type PlanModel, type SummaryAsk, type Turn } from './model.ts';
import type { Writer } from './ai.ts';
import type { Extras, Sorted } from './extras.ts';
import type { Translate } from './reelvoice.ts';
import type { Spend } from './usage.ts';

export type Answer = { status: number; body: { source: 'safety_rule'; symptom: SymptomId | null } | ({ source: 'ai'; reply: string; action: ActionId } & Done) | { error: 'bad_request' | 'no_key' | 'unusable' | 'unavailable' } };
type Failure = Extract<Answer['body'], { error: string }>;

const KNOWN = new Set(EXERCISES.map((e) => e.id));
const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
// Reads the messages the AI SDK's useChat sends. Only plain text is taken; anything else in them is refused.
const turn = (m: unknown) => {
  const { role, parts } = (m ?? {}) as { role?: unknown; parts?: unknown };
  if ((role !== 'user' && role !== 'assistant') || !Array.isArray(parts) || !parts.length || !parts.every((p) => p?.type === 'text' && typeof p.text === 'string')) return null;
  return { role: role === 'user' ? 'user' as const : 'coach' as const, text: parts.map((p) => p.text).join('') };
};
const ids = (x: unknown): x is string[] => Array.isArray(x) && x.length <= KNOWN.size && x.every((id) => typeof id === 'string' && KNOWN.has(id));
export function readAsk(x: unknown): Ask | null {
  const { persona, style, facts, options, messages: sent } = (x ?? {}) as Record<string, unknown>, messages = Array.isArray(sent) ? sent.map(turn) : null;
  if (style !== 'friendly' && style !== 'strict' && style !== 'funny') return null;
  if (!Array.isArray(facts) || facts.length > 40 || !facts.every((f) => text(f, 600))) return null;
  if (!messages?.length || messages.length > LIMITS.chat.history + 1) return null;
  const { gym, home } = (options ?? {}) as { gym?: unknown; home?: unknown };
  if (options !== undefined && !(ids(gym) && ids(home))) return null;
  const turns = messages.filter((m) => m !== null && text(m.text, 1000)) as Turn[];
  if (turns.length !== messages.length || turns[0].role !== 'user' || turns.at(-1)!.role !== 'user' || turns.at(-1)!.text.length > LIMITS.chat.messageMaxChars) return null;
  return { ...(isPersona(persona) && { persona }), ...(ids(gym) && ids(home) && { options: { gym, home } }), style, facts, messages: turns.map((m) => ({ ...m, text: withoutContacts(m.text) })) };
}

export async function answer(input: unknown, model: CoachModel, spend?: Spend, sort?: Extras['sort']): Promise<Answer> {
  const ask = readAsk(input);
  if (!ask) return { status: 400, body: { error: 'bad_request' } };
  // The phone checks this too. It is repeated here so no app version can skip it.
  const symptom = urgentInText(ask.messages.at(-1)!.text);
  if (symptom) return { status: 200, body: { source: 'safety_rule', symptom } };
  try {
    // Sarvam Prism sorts the message at the same time. It can only make an answer safer or offer a better button, so without it the chat still works.
    const sorting: Promise<Sorted | null> = sort && !isNote(ask.messages.at(-1)!.text) ? sort(ask.messages.at(-1)!.text, spend ?? (() => {})).catch((e) => { console.warn(`Not sorted: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`); return null; }) : Promise.resolve(null);
    const [replied, sorted] = await Promise.allSettled([model.reply(ask, spend), sorting]), about = sorted.status === 'fulfilled' ? sorted.value : null;
    if (about?.urgent) return { status: 200, body: { source: 'safety_rule', symptom: null } };
    if (replied.status === 'rejected') throw replied.reason;
    const r = replied.value;
    if (r.urgent) return { status: 200, body: { source: 'safety_rule', symptom: null } };
    const problem = replyProblem(r.reply, ask.facts);
    if (problem) { console.warn(`Reply not used: ${problem}`); return { status: 502, body: { error: 'unusable' } }; }
    // Advice about pain may be said twice, and a new workout is always announced. Anything else the buddy already said is left out.
    const words = about?.need === 'pain' || r.sessions ? r.reply : freshWords(r.reply, ask.messages.filter((m) => m.role === 'coach').map((m) => m.text));
    const action = isAiAction(r.action) ? r.action : 'none', { memory, sessions, persona } = r;
    return { status: 200, body: { source: 'ai', reply: tidy(words), action: sessions ? action : actionFor(action, about), ...(memory && { memory }), ...(sessions && { sessions }), ...(persona && { persona }) } };
  } catch (e) { return failed(e); }
}

// The model sometimes adds the name of a button as a last, loose sentence. The app shows the button itself, so that sentence goes.
const LOOSE = /(?<=[.!?…।]["”’]?)\s+(?:(?:see|choose|pick|select|open|check)\s+)?(?:(?:their|your|my|the)\s+)?(?:progress|plan|rest|today|lazy|busy|tired|none)[.!]?\s*$/i;
export const tidy = (reply: string) => reply.trim().replace(LOOSE, '');

// Pain never gets a button that starts a workout. A clear mood gets its own workout when the coach offered nothing.
export function actionFor(action: ActionId, about: Sorted | null): ActionId {
  if (!about || about.need === 'other') return action;
  if (about.need === 'pain') return action === 'plan' || action === 'progress' ? action : 'none';
  return action === 'none' ? about.need : action;
}

export function failed(e: unknown): { status: number; body: Failure } {
  // Never log what the user wrote.
  console.error(e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : 'Unknown AI error');
  return e instanceof NoKeyError ? { status: 503, body: { error: 'no_key' } } : { status: 502, body: { error: 'unavailable' } };
}

const known = (x: unknown): x is string => typeof x === 'string' && KNOWN.has(x);
export function readPlan(x: unknown): PlanAsk | null {
  const { facts, workouts } = (x ?? {}) as { facts?: unknown; workouts?: unknown };
  if (!Array.isArray(facts) || facts.length > 40 || !facts.every((f) => text(f, 600)) || !Array.isArray(workouts) || !workouts.length || workouts.length > 14) return null;
  const good = workouts.every((w) => /^\d{1,2}$/.test(w?.id) && text(w.focus, 40) && Array.isArray(w.slots) && w.slots.length > 0 && w.slots.length <= 20
    && w.slots.every((s: { now?: unknown; options?: unknown } | null) => known(s?.now) && Array.isArray(s?.options) && s.options.length > 0 && s.options.length <= 30 && s.options.every(known)));
  return good && new Set(workouts.map((w) => w.id)).size === workouts.length ? { facts, workouts } : null;
}
// Every choice is checked against the lists that were sent. One wrong exercise drops that whole workout, never the rest.
export async function plan(input: unknown, model: PlanModel, spend?: Spend): Promise<{ status: number; body: { workouts: Choice[] } | Failure }> {
  const ask = readPlan(input);
  if (!ask) return { status: 400, body: { error: 'bad_request' } };
  try {
    const chosen = await model.plan(ask, spend);
    const workouts = ask.workouts.flatMap((w) => {
      const c = chosen.find((x) => x.id === w.id);
      return c && goodChoice(w.slots, c.exercises) ? [{ id: w.id, exercises: c.exercises, why: replyProblem(c.why, []) ? '' : c.why.trim() }] : [];
    });
    return workouts.length ? { status: 200, body: { workouts } } : { status: 502, body: { error: 'unusable' } };
  } catch (e) { return failed(e); }
}

// The rules check the English words. Only then are they put into the user's language.
async function inTheirWords(words: string, language: unknown, spend: Spend, translate?: Translate) {
  if (!translate || !isLanguage(language) || language === 'en-IN') return words;
  try { return await translate(words, language, spend); } catch (e) { console.error(e instanceof Error ? e.message.slice(0, 200) : 'No translation'); return words; }
}
export async function caption(input: unknown, write: Writer, spend: Spend = () => {}, translate?: Translate): Promise<{ status: number; body: { caption: string } | Failure }> {
  const { facts, language } = (input ?? {}) as { facts?: unknown; language?: unknown };
  if (!Array.isArray(facts) || !facts.length || facts.length > 20 || !facts.every((f) => text(f, 200))) return { status: 400, body: { error: 'bad_request' } };
  try {
    const words = await write(facts.map((f) => withoutContacts(f)), spend);
    return replyProblem(words, facts) ? { status: 502, body: { error: 'unusable' } } : { status: 200, body: { caption: await inTheirWords(words, language, spend, translate) } };
  } catch (e) { return failed(e); }
}

export async function summary(input: unknown, model: PlanModel, spend: Spend = () => {}, translate?: Translate): Promise<{ status: number; body: { summary: string } | Failure }> {
  const { style, facts, language } = (input ?? {}) as Partial<SummaryAsk> & { language?: unknown };
  if ((style !== 'friendly' && style !== 'strict' && style !== 'funny') || !Array.isArray(facts) || !facts.length || facts.length > 40 || !facts.every((f) => text(f, 600))) return { status: 400, body: { error: 'bad_request' } };
  try {
    const words = (await model.summary({ style, facts }, spend)).trim();
    return replyProblem(words, facts) ? { status: 502, body: { error: 'unusable' } } : { status: 200, body: { summary: await inTheirWords(words, language, spend, translate) } };
  } catch (e) { return failed(e); }
}
