// The buddy as an agent: the AI leads the conversation and does things only through these tools. Nothing it does here is final:
// the app checks each result against the user's own answers before anything is saved. Danger is also caught by fixed rules, outside the AI.
import { EXERCISES } from '@coachmate/exercises';
import { AI_ACTIONS, isNote, joinMemory, keepWishes, saidNumbers, type Wishes, NOTES, PERSONAS, readMemory, REMEMBER, type ActionId, type Done, type Persona } from '@coachmate/rules';
import { APICallError, generateText, stepCountIs, tool, type LanguageModel, type LanguageModelUsage, type ModelMessage } from 'ai';
import { z } from 'zod';
import { again, CutOff } from './ai.ts';
import { SARVAM } from './config.ts';
import { honest } from './honest.ts';
import { rightTongue, tongueOf } from './language.ts';
import { NoKeyError, type Ask, type CoachModel } from './model.ts';
import { facts, reminder, RULES, theirs } from './prompt.ts';
import type { SessionMaker } from './session.ts';
import type { Spend } from './usage.ts';

type Turn = Done & { action: ActionId; urgent: boolean };
const OFFERS = AI_ACTIONS.filter((a) => a !== 'none') as [ActionId, ...ActionId[]];

const IDS = EXERCISES.map((e) => e.id) as [string, ...string[]];
// The sets and reps in the user's own words, when the AI left them out. The AI's summary counts only for a number the user wrote earlier.
function fillNumbers(w: Wishes, texts: string[], request: string) {
  const now = saidNumbers(texts.at(-1) ?? ''), before = texts.slice(0, -1).map(saidNumbers), sum = saidNumbers(request);
  const find = (k: 'sets' | 'reps') => now[k] || (before.some((b) => b[k] === sum[k]) ? sum[k] : 0);
  const part = w.exercises.length > 0 && !w.only; // "a leg day with lunges, 3 sets of 12": the numbers belong to the lunges
  const fill = (k: 'sets' | 'reps', of: 'sets' | 'amount') => {
    if (w[k] || w.exercises.some((e) => e[of] && (k === 'sets' || inReps(e.id)))) return;
    if (part) { for (const e of w.exercises) if (k === 'sets' || inReps(e.id)) e[of] = find(k); } else w[k] = find(k);
  };
  fill('sets', 'sets'); fill('reps', 'amount');
}
const inReps = (id: string) => EXERCISES.find((e) => e.id === id)?.measure === 'reps';
const unasked = (a: Ask) => a.facts.some((f) => f.includes('until the user has answered the health question'));
// How to open depends only on what is known, so the agent is told which of the two it is.
const opening = (a: Ask) => { const name = a.facts.find((f) => f.startsWith('Name: '))?.slice(6).replace(/\.$/, ''); return name ? `You already know them: this is ${name}. Greet them by name, pick up one real thing from the facts, and do not introduce yourself or ask who they are.` : 'You have not met them yet. Say in one short line that you are their gym buddy, and ask what to call them.'; };
// The app fits a workout to the time the user named, and shows how long it takes. Any other number would only contradict that.
const untimed = (text: string, asked: number | undefined) => text.replace(/(?:\b(?:about|around|roughly) )?\b(\d+)[- ]?min(?:ute)?s?\b(?: long)?\s?/gi, (all, n) => (Number(n) === asked ? all : ''));
function toolsFor(a: Ask, did: Turn, make?: SessionMaker, spend?: Spend) {
  const always = {
    emergency: tool({
      description: 'Call this at once if the user may have chest pain, fainting, dizziness or unusual breathlessness now, or may be in danger or thinking of harming themselves, in any language. The app then shows emergency advice instead of your reply. Not for a sore or painful knee, shoulder, back, other joint or muscle: save that with remember if you can, and answer it yourself.',
      inputSchema: z.object({ sign: z.enum(['chest_pain', 'fainting_or_dizziness', 'breathlessness', 'self_harm_or_danger', 'only_joint_or_muscle_pain']).optional().describe('What the newest message says. only_joint_or_muscle_pain: a knee, shoulder, back, neck, arm or leg hurts, also when it hurts a lot, and nothing else on this list') }),
      // The model often calls this for a sore knee too. That gets an answer, not an alarm. With no sign named, it counts as an emergency.
      execute: async ({ sign }) => {
        if (sign === 'only_joint_or_muscle_pain') return { shown: false, why: 'This is not an emergency. Save the sore part with remember if you can. Then tell them to stop what hurts, and to see a doctor or physiotherapist if it stays.' };
        did.urgent = true; return { shown: true };
      },
    }),
    show_button: tool({
      description: `Shows one button under your reply, which the user may tap. today: go to today's workout. camera: open the camera and start training now, with no plan. lazy: a voice-guided 10-minute home workout. busy: 3 minutes at a desk. tired: a light stretch or a rest day, for someone tired or unwell. plan: what is coming up in their calendar. progress: what they have done.${a.options ? ' health: the health question.' : ''}`,
      inputSchema: z.object({ button: z.enum(OFFERS) }), execute: async ({ button }) => { did.action = button; return { shown: true, note: 'Nothing has opened or started. Only the user can do that, with a tap. Never say that you are opening or starting it.' }; },
    }),
  };
  const { options } = a;
  if (!options) return always; // on the camera page the buddy only talks
  return {
    ...always,
    just_talk: tool({
      description: 'Nothing to save, make, change or show: the newest message tells you nothing new about the user and asks for nothing but an answer.',
      inputSchema: z.object({}), execute: async () => ({ ok: true }),
    }),
    remember: tool({
      description: 'Saves what the user tells you about themselves, so that you know it next time. Call it every time they tell or correct any of this, such as a name alone, a reason, a sore knee or free days, in any language. Fill in only what the user said and the facts do not say yet. Never guess.',
      inputSchema: z.object({
        name: z.string().optional().describe('What to call them'), purpose: z.string().optional().describe('Why they train, in their own words, such as an event or a feeling. Nothing about illness.'),
        goal: z.enum(REMEMBER.goals).optional().describe('Only if it is clear from what they said'), experience: z.enum(REMEMBER.levels).optional().describe('intermediate: training for 6 months or more'),
        sore: z.array(z.enum(REMEMBER.areas)).optional().describe('Parts that hurt or are injured now'), healed: z.array(z.enum(REMEMBER.areas)).optional().describe('Parts they say are fine again'),
        equipment: z.array(z.enum(REMEMBER.equipment)).optional().describe('What they have at home'), days: z.array(z.enum(REMEMBER.days)).optional().describe('Weekdays on which they usually can train. Not for one single workout.'),
        place: z.enum(REMEMBER.places).optional().describe('Only together with days'), minutes: z.number().optional().describe('Only together with days'), gymTime: z.string().optional().describe('Usual time to train, as HH:MM, 24 hours'),
        condition: z.boolean().optional().describe('true: they told you about a heart problem, high blood pressure, diabetes, asthma, pregnancy, recent surgery or the like'), under18: z.boolean().optional().describe('true: they said they are under 18'),
      }),
      execute: async (x) => { const memory = readMemory(x); if (!memory) return { saved: 'nothing' }; did.memory = joinMemory(did.memory, memory); return { saved: Object.keys(memory) }; },
    }),
    make_workout: tool({
      description: 'Makes one or more new workouts for the user, or a changed version of one you made, and puts them in their calendar. Use it whenever they ask for a workout, a split or a plan, or want theirs harder, easier, shorter or different. Call it also when the health question is still open. Not for a question about training.',
      inputSchema: z.object({ days: z.number().describe('On how many days. 1, unless they clearly ask for several days, a split or a week'), minutes: z.number().describe('How many minutes they said, such as 7, 12 or 60 for an hour. Any time is fine. When they only change a workout, its minutes from before. 0 if they never named a time'), warm_up: z.enum(['skip', 'wanted', 'not_said']).describe('skip: they do not want a warm-up'), request: z.string().describe('What they want, complete and in English: muscles, place, day, how hard, and what to change'),
        exercises: z.array(z.object({ id: z.enum(IDS), sets: z.number().optional().describe('Only if they said it for this one'), reps: z.number().optional().describe('Reps, or seconds for a hold. Only if they said it for this one') })).optional().describe('Every exercise they named themselves, in their order. Leave it out if they named none, and never add your own ideas. Nothing they do not want'),
        only: z.boolean().optional().describe('true: they listed the exercises and want just those, such as "squats and push-ups". false: they want them as part of a bigger workout, such as "a leg day with lunges"'),
        sets: z.number().optional().describe('Sets for every exercise, only if they said a number'), reps: z.number().optional().describe('Reps for every exercise, only if they said a number'), place: z.enum(['gym', 'home']).optional().describe('Only if they said where') }),
      execute: async ({ days, minutes: named, warm_up, request, exercises, only, sets, reps, place }) => {
        const minutes = named > 0 ? Math.round(named) : 0, warmUp = warm_up === 'not_said' ? undefined : warm_up === 'wanted';
        if (unasked(a)) { did.action = 'health'; return { made: false, why: 'They have to answer one short health question first. It is shown under your reply. Tell them in a few words that you need that first, then you build it.' }; }
        const hurt = new Set(did.memory?.sore ?? []), safe = (ids: string[]) => ids.filter((id) => !EXERCISES.find((e) => e.id === id)?.avoidFor.some((x) => hurt.has(x)));
        const allowed = { gym: safe(options.gym), home: safe(options.home) };
        if (!make || (!allowed.gym.length && !allowed.home.length)) return { made: false, why: 'Training is not possible for them right now.' };
        const count = (n: number | undefined) => (n && n > 0 ? Math.round(n) : 0), wishes: Wishes = { exercises: (exercises ?? []).map((e) => ({ id: e.id, sets: count(e.sets), amount: count(e.reps) })), only: !!only, sets: count(sets), reps: count(reps), place: place ?? null };
        fillNumbers(wishes, a.messages.filter((m) => m.role === 'user').map((m) => m.text), request);
        const must = [wishes.exercises.length > 0 && `${only ? 'only these exercises' : 'with these exercises'}: ${wishes.exercises.map((e) => e.id).join(', ')}`, wishes.sets > 0 && `${wishes.sets} sets of each`, wishes.reps > 0 && `${wishes.reps} reps`, place && `at ${place === 'gym' ? 'the gym' : 'home'}`];
        try {
          const { sessions: all } = await make({ ...a, options: allowed, messages: [...a.messages.slice(0, -1), { role: 'user', text: `${request} (${[days > 1 ? `${Math.round(days)} days` : 'one workout only', minutes > 0 && `${minutes} minutes`, warmUp === false && 'no warm-up', ...must].filter(Boolean).join(', ')})` }] }, spend);
          const { sessions, missing } = keepWishes(all.slice(0, Math.max(1, Math.round(days))).map((s) => ({ ...s, ...(minutes > 0 && { minutes, fit: true }), ...(warmUp !== undefined && { warmUp }) })), wishes, allowed);
          if (!sessions.length) return { made: false, why: 'Nothing suitable was found.' };
          did.sessions = sessions; did.action = 'none';
          return { made: sessions.map((s) => ({ title: s.title, day: s.inDays === 0 ? 'today' : s.inDays === 1 ? 'tomorrow' : `in ${s.inDays} days`, place: s.place, exercises: s.exercises.length })), ...(missing.length > 0 && { left_out: `${missing.join(', ')}: not possible for them there, because of the place, what they have, or something that hurts. Say so in a few words.` }), note: 'They can already see it. Say in one short line that it is ready, or why it suits them. Do not describe it or say how long it takes, and do not mention the app, details or a button.' };
        } catch (e) { console.warn(`No workout: ${e instanceof Error ? e.name : 'unknown'}`); return { made: false, why: 'It did not work this time. Ask them to try again in a moment.' }; }
      },
    }),
    change_buddy: tool({
      description: `Changes who you are. Call it when the user wants you to be or talk like someone else, such as a girl, a guy, bestie or bro. ${PERSONAS.map((p) => `${p.id}: ${p.about}`).join(' ')}`,
      inputSchema: z.object({ who: z.enum(['bro', 'bestie']) }), execute: async ({ who }) => { did.persona = who as Persona; return { changed: who, note: 'Talk like that from now on, also in this reply.' }; },
    }),
  };
}

// make: puts workouts together. Without it, the agent can do everything else.
export function aiModel(model: LanguageModel, make?: SessionMaker): CoachModel {
  const id = typeof model === 'string' ? model : model.modelId;
  const count = (u: LanguageModelUsage | undefined, spend?: Spend) => { if (u) spend?.({ model: id, input: u.inputTokens ?? 0, cached: u.inputTokenDetails?.cacheReadTokens ?? 0, output: u.outputTokens ?? 0 }); };
  const talk = async (a: Ask, messages: ModelMessage[], did: Turn, spend?: Spend, temperature?: number, tools = true): Promise<string> => {
    try {
      const r = await generateText({
        model, instructions: `${RULES}\n\n${facts(a)}`, messages, temperature, maxRetries: 2, maxOutputTokens: 700, abortSignal: AbortSignal.timeout(tools && a.options ? SARVAM.timeouts.agent : SARVAM.timeouts.chat),
        ...(tools && { tools: toolsFor(a, did, make, spend), stopWhen: [stepCountIs(5), () => did.urgent],
          // It has to decide what to do before it speaks. Otherwise it sometimes only says that it saved or changed something.
          ...(a.options && !isNote(a.messages.at(-1)!.text) && { prepareStep: ({ stepNumber }: { stepNumber: number }) => (stepNumber === 0 ? { toolChoice: 'required' as const } : undefined) }) }),
      });
      count(r.totalUsage, spend);
      const text = r.text.replace(/\s+/g, ' ').trim();
      if (did.urgent) return text;
      if (!text || r.finishReason === 'length') throw new CutOff(`No usable answer: ${r.finishReason}`);
      return text;
    } catch (e) {
      if (APICallError.isInstance(e) && (e.statusCode === 401 || e.statusCode === 403)) throw new NoKeyError('The server has no working Sarvam key.');
      if (e instanceof Error && e.name === 'AI_ToolChoiceViolationError') throw new CutOff('It did not decide what to do.'); // rare, and asked for again
      throw e;
    }
  };
  return {
    async reply(a, spend) {
      const said = theirs(a), last = a.messages.length - 1, tongue = said.length ? tongueOf(said.at(-1)!, said.slice(0, -1)) : { kind: 'english' as const };
      const messages: ModelMessage[] = a.messages.map((m, i) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: i === last ? `${m.text}${m.text === NOTES.opened ? ` ${opening(a)}` : ''}\n\n${reminder(a)}` : m.text }));
      let did: Turn = { action: 'none', urgent: false };
      // What was done is kept if only the words are missing, so a workout is never made twice.
      let tries = 0;
      const words = await again(async (temperature) => {
        tries++;
        if (did.sessions) return talk(a, [...messages, { role: 'user', content: `[App note] The workout is made and shown: ${did.sessions.map((x) => x.title).join(', ')}. Tell them in one short sentence. ${reminder(a)}` }], did, spend, temperature, false);
        if (tries === 3 && did.memory) return talk(a, messages, did, spend, temperature, false); // it did its work twice and only the words are missing
        did = { action: 'none', urgent: false };
        return talk(a, messages, did, spend, temperature);
      });
      // On the camera page the camera really is on.
      const { text, claimed } = a.options && !did.urgent ? honest(words) : { text: words, claimed: false };
      if (claimed && did.action === 'none' && !did.sessions) did.action = unasked(a) ? 'health' : 'camera';
      // Talking about the health question without showing it would leave the user stuck.
      if (did.action === 'none' && !did.sessions && a.options && unasked(a) && /health question/i.test(text)) did.action = 'health';
      if (did.urgent || rightTongue(text, tongue)) return { ...did, reply: did.sessions ? untimed(text, did.sessions[0].fit ? did.sessions[0].minutes : undefined) : text };
      // It slipped into another language. Said again on its own: beside the earlier messages, the model often falls back into their language.
      const asked = a.messages[last].text, second = await talk(a, [{ role: 'user', content: `${isNote(asked) ? '' : `The user said: "${asked}"\n`}Your draft was: "${text}"\nThe draft is in the wrong language. Say the same thing again. ${reminder(a)}` }], did, spend, undefined, false).catch(() => null);
      return { ...did, reply: second && rightTongue(second, tongue) ? (a.options ? honest(second).text : second) : text };
    },
  };
}
