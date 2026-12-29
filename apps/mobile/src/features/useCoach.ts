import { useChat } from '@ai-sdk/react';
import { LIMITS } from '@coachmate/config';
import { ACTIONS, ADULTS_ONLY, HEALTH_NOTE, isAiAction, learnedReply, learnFrom, moodInText, NOTES, personaInText, PICKED, planAsked, readMemory, replyProblem, savedLine, withoutContacts, SYMPTOMS, type Done, type Memory, type Persona, urgentInText, urgentReply, URGENT_UNSURE, type ActionId, type SymptomId } from '@coachmate/rules';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { COACH_URL } from '../ai';
import type { ChatMessage } from '../db/types';
import { hush, say, setVoicePersona } from '../platform/voice';
import { today, useUser } from '../state';

// checked: it passed the rules on this phone. Replies are never shown before that.
type Meta = { source: ChatMessage['source']; action: ActionId | null; symptom?: SymptomId | null; checked?: boolean; workouts?: string[] } & Done;
export type CoachMessage = UIMessage<Meta>;
type Told = Omit<ChatMessage, 'id'>;

export const textOf = (m: CoachMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');
const toUi = (m: ChatMessage): CoachMessage => ({ id: m.id, role: m.role === 'user' ? 'user' : 'assistant', metadata: { source: m.source, action: m.action, checked: true, workouts: m.workouts }, parts: [{ type: 'text', text: m.text }] });
const coach = (text: string, action: ActionId | null = null, source: Told['source'] = 'template'): Told => ({ role: 'coach', text, source, action });
const mine = (text: string): Told => ({ role: 'user', text, source: 'user', action: null });
// A saved line, written by hand, so the user still gets something useful. It says that it is not an answer.
type Sorry = (why: string) => Told;
const WHY = { busy: 'That is a lot of questions. Give me a few minutes.', key: 'The coach server has no AI key yet, so I cannot chat freely.', bad: 'I could not give a good answer to that. Try asking another way.', off: 'My AI is slow or offline right now, so this is a saved tip, not an answer.', late: 'That took too long.', alone: 'I cannot chat freely without the AI.' };
// The agent never sees these, or it would say them again as its own words.
const isSorry = (m: CoachMessage) => m.metadata?.source === 'template' && Object.values(WHY).some((w) => textOf(m).startsWith(w));

function whyNot(error: unknown, sorry: Sorry): Told {
  const text = error instanceof Error ? error.message : '';
  if (text.includes('"busy"')) return sorry(WHY.busy);
  if (text.includes('"no_key"')) return sorry(WHY.key);
  if (text.includes('"unusable"')) return sorry(WHY.bad);
  return sorry(WHY.off);
}
// Only plain words go out. Emergencies are left out, and so are email addresses and phone numbers.
// The conversation must start with the user, so before the buddy's own first message goes the note that asked for it.
function outgoing(messages: CoachMessage[]) {
  const list = messages.filter((m, i) => i === messages.length - 1 || (m.metadata?.checked && m.metadata.source !== 'safety_rule' && !isSorry(m) && messages[i + 1]?.metadata?.source !== 'safety_rule' && !(m.role === 'user' && urgentInText(textOf(m))))).slice(-LIMITS.chat.history);
  const sent = list.map((m) => ({ id: m.id, role: m.role, parts: [{ type: 'text', text: withoutContacts(textOf(m)) }] }));
  return sent[0]?.role === 'assistant' ? [{ id: 'opened', role: 'user', parts: [{ type: 'text', text: NOTES.opened }] }, ...sent] : sent;
}
const WAIT = 45_000; // making a workout takes longer than an answer
const REMEMBERED: Partial<Record<keyof Memory, string>> = { name: 'your name', purpose: 'why you train', goal: 'your goal', experience: 'your experience', sore: 'where to go easy', healed: 'what is fine again', equipment: 'your equipment', days: 'your training days', gymTime: 'your gym time' };

export function useCoach() {
  const { repo, user, reload } = useUser();
  const [thinking, setThinking] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  const [aloud, setAloud] = useState<boolean | null>(null), reading = useRef(false); // null: not chosen yet
  const [noted, setNoted] = useState<string | null>(null); // what the buddy has just remembered
  const alone = useRef(false), opened = useRef(false); // alone: the user does not want the AI for now. opened: the first message was asked for
  const [problem, setProblem] = useState<string | null>(null);
  const [symptom, setSymptom] = useState<SymptomId | null>(null); // asked about, not reported yet
  const busy = useRef(false), gone = useRef(false), result = useRef<{ message: CoachMessage; ok: boolean } | null>(null), failure = useRef<unknown>(null);
  const [transport] = useState(() => new DefaultChatTransport<CoachMessage>({
    api: `${COACH_URL}/chat`, prepareSendMessagesRequest: ({ messages, body }) => { const { workout, ...rest } = body as { workout: string | null }; return { headers: { ...(workout && { 'X-Workout': workout }) }, body: { ...rest, messages: outgoing(messages) } }; },
  }));
  const { messages, sendMessage, setMessages, stop } = useChat<CoachMessage>({
    id: 'coach', transport,
    onError: (e) => { failure.current = e; },
    onFinish: ({ message, isAbort, isError }) => { result.current = { message, ok: !isAbort && !isError }; },
  });

  const load = useCallback(async () => {
    try {
      const [rows, yes, read, voice] = await Promise.all([repo.getChat(), repo.aiAllowed(), repo.chatAloud(), repo.voiceOn()]);
      if (busy.current || gone.current) return;
      reading.current = read === true && voice; setAloud(read === null || read === undefined ? null : reading.current);
      setMessages(rows.map(toUi)); setAllowed(yes); setReady(true);
    } catch (e) { console.error(e); setProblem('Your chat could not be opened.'); }
  }, [repo, setMessages]);
  useFocusEffect(useCallback(() => { void load(); return hush; }, [load]));
  useEffect(() => { gone.current = false; return () => { gone.current = true; void stop(); }; }, [stop]);

  // Saves first, then shows exactly what was saved. Anything unchecked is dropped.
  const show = (rows: ChatMessage[]) => setMessages((all) => [...all.filter((m) => m.metadata?.checked), ...rows.map(toUi)]);
  const tell = async (...list: Told[]) => { const rows: ChatMessage[] = []; for (const m of list) rows.push(await repo.addChat(m)); show(rows); };
  const read = (text: string) => { if (reading.current) say(text, { chat: true }); };
  const readAloud = async (on: boolean) => {
    reading.current = on; setAloud(on);
    if (on) { const newest = messages.filter((m) => m.metadata?.checked).at(-1); if (newest?.role === 'assistant') read(textOf(newest)); } else hush();
    try { await repo.setChatAloud(on); } catch (e) { console.error(e); setProblem('That choice was not saved.'); }
  };
  // Someone who talks or picks a voice wants to hear the answers, unless they turned that off.
  const hear = async () => { if (aloud === null && await repo.voiceOn()) { reading.current = true; setAloud(true); await repo.setChatAloud(true); } };
  const run = async (work: () => Promise<Told | null | void>) => {
    if (busy.current) return;
    busy.current = true; setProblem(null); setSymptom(null); setNoted(null);
    try {
      const told = await work();
      if (told && !gone.current) { await tell(told); read(told.text); }
    } catch (e) { console.error(e); setProblem(e instanceof Error ? e.message : 'That did not work. Try again.'); } finally { busy.current = false; setThinking(false); }
  };

  const sorry: Sorry = (why) => coach(`${why} ${savedLine(user.coachStyle, messages.length)}`);
  // What the agent did with its tools is carried out here, after the same checks as everything else on this phone.
  const carryOut = async ({ memory, sessions, persona }: Done): Promise<{ workouts?: string[]; minor?: boolean }> => {
    const m = memory ? readMemory({ ...memory, condition: memory.health, under18: memory.minor }) : null;
    if (m?.minor) return { minor: true };
    if (m) {
      await repo.learn(m, today()); if (m.purpose) await repo.correct({ purpose: m.purpose }, today());
      const what = (Object.keys(m) as (keyof Memory)[]).filter((k) => !((k === 'name' || k === 'goal' || k === 'experience' || k === 'purpose' || k === 'gymTime') && user[k] === m[k])).flatMap((k) => REMEMBERED[k] ?? []);
      if (what.length) setNoted(`Remembered ${what.join(', ')}`);
    }
    if (persona) { await repo.setPersona(persona); setVoicePersona(persona); await hear(); }
    if (m || persona) await reload();
    return sessions?.length ? { workouts: await repo.addCustom(sessions, today()) } : {};
  };
  // Without the AI, only plain sentences about the user are understood.
  const byRules = async (text: string): Promise<Told | null> => {
    const learned = learnFrom(text);
    if (!learned) {
      // A workout can also be made without the AI.
      const draft = planAsked(text) ? await repo.draftFor(text, messages.length) : null, workouts = draft ? await repo.addCustom([draft], today()) : [];
      return workouts.length ? { ...coach('Your workout is ready. Tap Start, and I lead you through it by voice.'), workouts } : null;
    }
    await repo.learn(learned, today()); await reload();
    const r = learnedReply(learned, !user.screened);
    return coach(r.text, r.action === 'none' ? null : r.action);
  };
  // hidden: a note from the app to the agent. It is never shown or saved, and without an answer nothing is said.
  const askAi = async (text: string, hidden = false): Promise<Told | null> => {
    if (!hidden) await repo.addChat(mine(text));
    const { facts, options } = await repo.getMaking(today());
    result.current = null; failure.current = null; setThinking(true);
    let late = false;
    const timer = setTimeout(() => { late = true; void stop(); }, WAIT);
    try { await sendMessage({ text, metadata: { source: 'user', action: null, checked: !hidden } }, { body: { persona: user.persona, style: user.coachStyle, facts, options, workout: await repo.activeSession() } }); } finally { clearTimeout(timer); }
    if (gone.current) return null;
    const instead = async (told: () => Told) => { if (!hidden) return await byRules(text) ?? told(); setMessages((all) => all.filter((m) => m.metadata?.checked)); return null; };
    const got = result.current as { message: CoachMessage; ok: boolean } | null;
    if (!got?.ok) return instead(() => (late ? sorry(WHY.late) : whyNot(failure.current, sorry)));
    const { metadata: meta } = got.message, reply = textOf(got.message).trim();
    if (meta?.source === 'safety_rule') {
      const found = SYMPTOMS.find((s) => s.id === meta.symptom)?.id ?? null;
      setSymptom(found);
      return coach(found ? urgentReply(found) : URGENT_UNSURE, null, 'safety_rule');
    }
    // Checked here as well: whatever the server says, a made-up weight is never shown.
    if (meta?.source !== 'ai' || replyProblem(reply, facts)) return instead(() => sorry(WHY.bad));
    const { workouts, minor } = await carryOut(meta);
    if (minor) return coach(ADULTS_ONLY);
    if (workouts && !workouts.length) return coach('Nothing in my list fits that and is safe for you. Try other muscles, or another place.');
    return { ...coach(reply, isAiAction(meta.action) && meta.action !== 'none' ? meta.action : null, 'ai'), ...(workouts && { workouts }) };
  };

  // The new voice says hello at once, so the user hears who they picked.
  const become = async (who: Persona, asked?: string) => {
    await repo.setPersona(who); setVoicePersona(who); await hear(); await reload();
    if (asked) await tell(mine(asked));
    if (messages.length || asked) await tell(coach(PICKED[who]));
    if (await repo.voiceOn()) say(PICKED[who], { chat: true });
  };

  // 'consent' means nothing was sent: the user has to be asked first. without: they said no, so only the app's own rules answer.
  const send = (raw: string, { spoken = false, agreed = allowed, without = false } = {}): 'sent' | 'consent' => {
    const text = raw.trim().replace(/^\[App note\]\s*/i, '').slice(0, LIMITS.chat.messageMaxChars), urgent = urgentInText(text), learned = learnFrom(text);
    if (!text) return 'sent';
    if (without) alone.current = true;
    opened.current = true; note.current = null; // the user spoke first, so the buddy only answers
    const ai = agreed && COACH_URL !== null, fixed = learned?.minor || learned?.health;
    // Fixed safety rules come first: before permission, before the internet and before any AI.
    if (!urgent && !fixed && !ai && COACH_URL && !alone.current) return 'consent';
    hush();
    void run(async () => {
      if (spoken) await hear();
      if (urgent) { await tell(mine(text)); setSymptom(urgent); return coach(urgentReply(urgent), null, 'safety_rule'); }
      if (fixed) { await tell(mine(text)); return byRules(text); }
      if (ai) {
        // A sore spot counts at once, whatever the AI makes of it.
        if (learned?.sore) { await repo.learn({ sore: learned.sore }, today()); await reload(); }
        return askAi(text);
      }
      const mood = moodInText(text), who = personaInText(text);
      if (mood) { const rows = await repo.giveMood(mood, text); show(rows); read(rows[1].text); return; }
      if (who) return become(who, text);
      await tell(mine(text));
      return await byRules(text) ?? sorry(WHY.alone);
    });
    return 'sent';
  };

  // The agent gets a note when a new chat is opened, or once the health question is answered, and goes on from there.
  const note = useRef<string | null>(null), nudge = useRef(askAi), { screened } = user; useEffect(() => { nudge.current = askAi; });
  const hello = ready && allowed && COACH_URL !== null && !messages.length && user.urgent === null;
  useEffect(() => {
    if (hello && !opened.current) { opened.current = true; note.current = NOTES.opened; }
    const go = () => { const text = note.current; if (!text) return; if (busy.current) { timer = setTimeout(go, 150); return; } note.current = null; void run(() => nudge.current(text, true)); };
    let timer = setTimeout(go, 150);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when one of these changes
  }, [hello, screened]);

  const visible = messages.filter((m) => m.metadata?.checked), last = visible.at(-1);
  return {
    noted, pick: (who: Persona) => run(() => become(who)), aloud: aloud === true, readAloud, allowed, messages: visible, thinking, ready, problem, symptom, setSymptom, setProblem, send, run, load,
    answer: (question: string, reply: () => Promise<{ reply: string; action: ActionId }>) => run(async () => { const r = await reply(); await tell(mine(question)); return coach(r.reply, r.action === 'none' ? null : r.action); }),
    steps: last?.role === 'assistant' && last.metadata?.action ? ACTIONS[last.metadata.action] ?? [] : [],
    say: (text: string, action: ActionId | null = null) => coach(text, action),
    // A new, empty chat. What the buddy knows about the user is kept elsewhere, so it stays.
    startNew: () => run(async () => { await repo.clearChat(); hush(); opened.current = false; setMessages([]); }),
    allow: () => setAllowed(true),
    // The one health question. none: nothing on the list is true.
    health: (none: boolean) => run(async () => {
      await repo.answerHealth(none, today());
      if (none && allowed && COACH_URL) note.current = NOTES.healthy;
      await reload();
      return none ? (note.current ? null : coach('Thank you. Now I can build you proper workouts. What do you want to train?')) : coach(HEALTH_NOTE);
    }),
  };
}
