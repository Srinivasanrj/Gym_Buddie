import { useChat } from '@ai-sdk/react';
import { LIMITS } from '@coachmate/config';
import { ACTIONS, freshAction, isAiAction, moodInText, replyProblem, savedLine, withoutContacts, SYMPTOMS, urgentInText, urgentReply, URGENT_UNSURE, type ActionId, type SymptomId } from '@coachmate/rules';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { COACH_URL } from '../ai';
import type { ChatMessage } from '../db/types';
import { say } from '../platform/voice';
import { today, useUser } from '../state';

// checked: it passed the rules on this phone. Replies are never shown before that.
type Meta = { source: ChatMessage['source']; action: ActionId | null; symptom?: SymptomId | null; checked?: boolean };
export type CoachMessage = UIMessage<Meta>;
type Told = Omit<ChatMessage, 'id'>;

export const textOf = (m: CoachMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');
const toUi = (m: ChatMessage): CoachMessage => ({ id: m.id, role: m.role === 'user' ? 'user' : 'assistant', metadata: { source: m.source, action: m.action, checked: true }, parts: [{ type: 'text', text: m.text }] });
const coach = (text: string, action: ActionId | null = null, source: Told['source'] = 'template'): Told => ({ role: 'coach', text, source, action });
const mine = (text: string): Told => ({ role: 'user', text, source: 'user', action: null });
// A saved line, written by hand, so the user still gets something useful. It says that it is not an answer.
type Sorry = (why: string) => Told;

function whyNot(error: unknown, sorry: Sorry): Told {
  const text = error instanceof Error ? error.message : '';
  if (text.includes('"busy"')) return sorry('That is a lot of questions. Give me a few minutes.');
  if (text.includes('"no_key"')) return sorry('The coach server has no AI key yet, so I cannot chat freely.');
  if (text.includes('"unusable"')) return sorry('I could not give a good answer to that. Try asking another way.');
  return sorry('My AI is slow or offline right now, so this is a saved tip, not an answer.');
}
// Only plain words go out. Emergencies are left out, and the conversation must start with the user.
// The user's name and contact details are taken out.
function outgoing(messages: CoachMessage[], name: string) {
  const list = messages.filter((m, i) => i === messages.length - 1 || (m.metadata?.checked && m.metadata.source !== 'safety_rule' && messages[i + 1]?.metadata?.source !== 'safety_rule' && !(m.role === 'user' && urgentInText(textOf(m))))).slice(-LIMITS.chat.history - 1);
  while (list.length > 1 && list[0].role !== 'user') list.shift();
  return list.map((m) => ({ id: m.id, role: m.role, parts: [{ type: 'text', text: withoutContacts(textOf(m), name) }] }));
}

export function useCoach() {
  const { repo, user } = useUser();
  const [thinking, setThinking] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [symptom, setSymptom] = useState<SymptomId | null>(null); // asked about, not reported yet
  const busy = useRef(false), gone = useRef(false), result = useRef<{ message: CoachMessage; ok: boolean } | null>(null), failure = useRef<unknown>(null);
  const [transport] = useState(() => new DefaultChatTransport<CoachMessage>({
    api: `${COACH_URL}/chat`, prepareSendMessagesRequest: ({ messages, body }) => { const { name, workout, ...rest } = body as { name: string; workout: string | null }; return { headers: { ...(workout && { 'X-Workout': workout }) }, body: { ...rest, messages: outgoing(messages, name) } }; },
  }));
  const { messages, sendMessage, setMessages, stop } = useChat<CoachMessage>({
    id: 'coach', transport,
    onError: (e) => { failure.current = e; },
    onFinish: ({ message, isAbort, isError }) => { result.current = { message, ok: !isAbort && !isError }; },
  });

  const load = useCallback(async () => {
    try {
      const [rows, yes] = await Promise.all([repo.getChat(), repo.aiAllowed()]);
      if (busy.current || gone.current) return;
      setMessages(rows.map(toUi)); setAllowed(yes); setReady(true);
    } catch (e) { console.error(e); setProblem('Your chat could not be opened.'); }
  }, [repo, setMessages]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => { gone.current = false; return () => { gone.current = true; void stop(); }; }, [stop]);

  // Saves first, then shows exactly what was saved. Anything unchecked is dropped.
  const show = (rows: ChatMessage[]) => setMessages((all) => [...all.filter((m) => m.metadata?.checked), ...rows.map(toUi)]);
  const tell = async (...list: Told[]) => { const rows: ChatMessage[] = []; for (const m of list) rows.push(await repo.addChat(m)); show(rows); };
  const run = async (work: () => Promise<Told | null | void>, aloud = false) => {
    if (busy.current) return;
    busy.current = true; setProblem(null); setSymptom(null);
    try {
      const told = await work();
      if (told && !gone.current) { await tell(told); if (aloud && await repo.voiceOn()) say(told.text, { wait: true }); }
    } catch (e) { console.error(e); setProblem(e instanceof Error ? e.message : 'That did not work. Try again.'); } finally { busy.current = false; setThinking(false); }
  };

  const sorry: Sorry = (why) => coach(`${why} ${savedLine(user.coachStyle, messages.length)}`);
  const askAi = async (text: string): Promise<Told | null> => {
    await repo.addChat(mine(text));
    const { facts } = await repo.getFacts(today());
    result.current = null; failure.current = null; setThinking(true);
    let late = false;
    const timer = setTimeout(() => { late = true; void stop(); }, 13_000);
    try { await sendMessage({ text, metadata: { source: 'user', action: null, checked: true } }, { body: { style: user.coachStyle, facts, name: user.name, workout: await repo.activeSession() } }); } finally { clearTimeout(timer); }
    if (gone.current) return null;
    const got = result.current as { message: CoachMessage; ok: boolean } | null;
    if (!got?.ok) return late ? sorry('That took too long.') : whyNot(failure.current, sorry);
    const { metadata: meta } = got.message, reply = textOf(got.message).trim();
    if (meta?.source === 'safety_rule') {
      const found = SYMPTOMS.find((s) => s.id === meta.symptom)?.id ?? null;
      setSymptom(found);
      return coach(found ? urgentReply(found) : URGENT_UNSURE, null, 'safety_rule');
    }
    // Checked here as well: whatever the server says, a made-up weight is never shown.
    if (meta?.source !== 'ai' || replyProblem(reply, facts)) return sorry('I could not give a good answer to that. Try asking another way.');
    const lately = messages.filter((m) => m.metadata?.checked && m.role === 'assistant').slice(-3).map((m) => m.metadata?.action);
    const action = isAiAction(meta.action) ? freshAction(meta.action, text, lately) : 'none';
    return coach(reply, action === 'none' ? null : action, 'ai');
  };

  // 'consent' means nothing was sent: the user has to be asked first.
  const send = (raw: string, { aloud = false, agreed = allowed } = {}): 'sent' | 'consent' => {
    const text = raw.trim().slice(0, LIMITS.chat.messageMaxChars), urgent = urgentInText(text), mood = moodInText(text);
    if (!text) return 'sent';
    // Fixed safety rules come first: before permission, before the internet and before any AI.
    if (!urgent && !mood && !agreed && COACH_URL) return 'consent';
    void run(async () => {
      if (urgent) { await tell(mine(text)); setSymptom(urgent); return coach(urgentReply(urgent), null, 'safety_rule'); }
      if (mood) { const rows = await repo.giveMood(mood, text); show(rows); if (aloud && await repo.voiceOn()) say(rows[1].text, { wait: true }); return; }
      if (!COACH_URL) { await tell(mine(text)); return sorry('I cannot chat freely yet.'); }
      return askAi(text);
    }, aloud);
    return 'sent';
  };

  const visible = messages.filter((m) => m.metadata?.checked), last = visible.at(-1);
  return {
    allowed, messages: visible, thinking, ready, problem, symptom, setSymptom, setProblem, send, run, load,
    answer: (question: string, reply: () => Promise<{ reply: string; action: ActionId }>) => run(async () => { const r = await reply(); await tell(mine(question)); return coach(r.reply, r.action === 'none' ? null : r.action); }),
    steps: last?.role === 'assistant' && last.metadata?.action ? ACTIONS[last.metadata.action] ?? [] : [],
    say: (text: string, action: ActionId | null = null) => coach(text, action),
    allow: () => setAllowed(true),
  };
}
