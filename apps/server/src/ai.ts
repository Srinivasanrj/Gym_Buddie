import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { AI_ACTIONS } from '@coachmate/rules';
import { APICallError, generateText, NoObjectGeneratedError, Output, type LanguageModel, type LanguageModelUsage } from 'ai';
import { z } from 'zod';
import { SARVAM } from './config.ts';
import { NoKeyError, type Ask, type CoachModel, type PlanModel } from './model.ts';
import { CAPTION_RULES, facts, list, PLAN_RULES, RULES, STYLES, SUMMARY_RULES } from './prompt.ts';
import type { Spend } from './usage.ts';

// Sarvam speaks the same language as OpenAI's chat service, so the Vercel AI SDK's general provider works with it.
export const sarvam = (key: string, fetcher?: typeof fetch) => createOpenAICompatible({ name: 'sarvam', baseURL: `${SARVAM.api}/v2`, headers: { 'api-subscription-key': key }, supportsStructuredOutputs: true, fetch: fetcher });

type Job<S extends z.ZodType> = { model: LanguageModel; name: string; schema: S; instructions: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxOutputTokens: number; timeout: number; think?: 'low'; temperature?: number; spend?: Spend };
async function ask<S extends z.ZodType>({ model, name, schema, instructions, messages, maxOutputTokens, timeout, think, temperature, spend }: Job<S>): Promise<z.infer<S>> {
  const count = (u: LanguageModelUsage | undefined) => { if (u) spend?.({ model: typeof model === 'string' ? model : model.modelId, input: u.inputTokens ?? 0, cached: u.inputTokenDetails?.cacheReadTokens ?? 0, output: u.outputTokens ?? 0 }); };
  try {
    const result = await generateText({
      model, instructions, messages, maxOutputTokens, temperature, maxRetries: 1, abortSignal: AbortSignal.timeout(timeout), output: Output.object({ schema, name }),
      providerOptions: { sarvam: { strictJsonSchema: true, ...(think && { reasoningEffort: think }) } },
    });
    count(result.usage);
    if (result.finishReason !== 'stop') throw new CutOff(`No usable answer: ${result.finishReason}`);
    return result.output as z.infer<S>;
  } catch (e) {
    if (NoObjectGeneratedError.isInstance(e)) count(e.usage); // it was paid for all the same
    if (APICallError.isInstance(e) && (e.statusCode === 401 || e.statusCode === 403)) throw new NoKeyError('The server has no working Sarvam key.');
    throw e;
  }
}

// The reply comes last on purpose: with it first, the model often filled the rest of its answer with blank space until it was cut off.
const Reply = z.object({ urgent: z.boolean(), action: z.enum(AI_ACTIONS), reply: z.string() });
class CutOff extends Error {}
const broken = (e: unknown) => e instanceof CutOff || NoObjectGeneratedError.isInstance(e);
// A broken answer is quick and rare, so it is asked for once more, a little differently: the same question can break in the same way.
const twice = <T>(go: (temperature?: number) => Promise<T>): Promise<T> => go().catch((e) => { if (broken(e)) return go(0.9); throw e; });
export function aiModel(model: LanguageModel): CoachModel {
  const once = (a: Ask, spend?: Spend, temperature?: number) => ask({
      model, temperature, name: 'coach_reply', schema: Reply, spend, maxOutputTokens: 600, timeout: SARVAM.timeouts.chat, instructions: `${RULES}\n\n${facts(a)}`,
      messages: a.messages.map((m) => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, content: m.text })),
  });
  // A little freer than usual, so the coach does not sound the same every time.
  return { reply: (a, spend) => twice((temperature = 0.7) => once(a, spend, temperature)) };
}

export function planModel(model: LanguageModel): PlanModel {
  return {
    async plan({ facts: known, workouts }, spend) {
      const ids = [...new Set(workouts.flatMap((w) => w.slots.flatMap((s) => s.options)))] as [string, ...string[]];
      const schema = z.object({ workouts: z.array(z.object({ id: z.enum(workouts.map((w) => w.id) as [string, ...string[]]), exercises: z.array(z.enum(ids)), why: z.string() })) });
      const { workouts: chosen } = await ask({
        model, name: 'workout_choices', schema, spend, maxOutputTokens: 4000, timeout: SARVAM.timeouts.plan, think: 'low', instructions: `${PLAN_RULES}\n\n${list('facts', known)}`,
        messages: [{ role: 'user', content: workouts.map((w) => `Workout ${w.id} (${w.focus}):\n${w.slots.map((s, i) => `${i + 1}. now ${s.now}; choose from: ${s.options.join(', ')}`).join('\n')}`).join('\n\n') }],
      });
      return chosen;
    },
    async summary({ style, facts: known }, spend) {
      const { summary } = await ask({
        model, name: 'workout_summary', schema: z.object({ summary: z.string() }), spend, maxOutputTokens: 1500, timeout: SARVAM.timeouts.plan, think: 'low',
        instructions: `${SUMMARY_RULES}\n\nStyle. ${STYLES[style]}`, messages: [{ role: 'user', content: list('facts', known) }],
      });
      return summary;
    },
  };
}

export type Writer = (facts: string[], spend?: Spend) => Promise<string>;
// The words under a reel, by an open model from Token Factory.
export const captionModel = (model: LanguageModel): Writer => async (known, spend) => (await twice((temperature) => ask({
  model, temperature, name: 'reel_caption', schema: z.object({ caption: z.string() }), spend, maxOutputTokens: 1500, timeout: SARVAM.timeouts.plan, think: 'low',
  instructions: CAPTION_RULES, messages: [{ role: 'user' as const, content: list('facts', known) }],
}))).caption.trim();
