import { LIMITS } from '@coachmate/config';
import app from '@coachmate/config/src/app.json';
import { MOODS, PERSONAS, QUESTIONS, quickAnswer, SCREENING, SYMPTOMS, trainingAllowed, weekStart, type Step } from '@coachmate/rules';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AiConsent } from '../../features/AiConsent';
import { MadeWorkouts } from '../../features/MadeWorkouts';
import { refreshReminders } from '../../features/Reminders';
import { Symptoms } from '../../features/Symptoms';
import { textOf, useCoach } from '../../features/useCoach';
import { useCoachVoice } from '../../features/useCoachVoice';
import { useMic } from '../../features/useMic';
import { canRemind } from '../../platform/notify';
import { today, useUser } from '../../state';
import { Composer, Edge, Message, MOOD_LOOKS, NewChat, Pill, Press, ReadAloud, Round, Thinking, Unwell, Words } from '../../ui/chat';
import { Button, Sheet, T } from '../../ui/components';
import { clockTime, showDay } from '../../ui/format';
import { Glow, Orb } from '../../ui/Orb';
import { GLASS, useColors } from '../../ui/theme';

const WISH = 'Make me a workout';
type Asking = { kind: 'ai'; text: string; spoken: boolean } | { kind: 'mic' } | { kind: 'unwell' } | { kind: 'health' } | { kind: 'new' } | { kind: 'buddy' } | { kind: 'checked' } | null;

// The first page of the app. The buddy says who it is, and learns about the user from what they say.
export default function Chat() {
  const { repo, user, reload } = useUser(), router = useRouter(), c = useColors(), inset = useSafeAreaInsets();
  const { opened, health } = useLocalSearchParams<{ opened?: string; health?: string }>(); // opened changes each time a reminder is tapped, health when Profile asks for the answer
  const chat = useCoach(), { load } = chat;
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState<Asking>(null);
  const list = useRef<ScrollViewInstance>(null), shown = useRef(false), focused = useIsFocused(), { height, width } = useWindowDimensions();
  const [dock, setDock] = useState(270); // how high the part at the bottom is
  const locked = trainingAllowed(user.screening, user.urgent !== null) === 'locked';
  useEffect(() => { if (opened) void load(); }, [opened, load]);
  // A note above the message box must not cover the newest message.
  useEffect(() => { if (shown.current) list.current?.scrollToEnd({ animated: true }); }, [dock]);
  const [sent, setSent] = useState<string>();
  if (health && health !== sent) { setSent(health); setAsking({ kind: 'health' }); }

  const send = (text: string, spoken = false) => { if (chat.send(text, { spoken }) === 'consent') setAsking({ kind: 'ai', text, spoken }); else setDraft(''); };
  const mic = useMic((text) => send(text, true), chat.setProblem, chat.allowed);
  useCoachVoice(chat.allowed, null);
  const listen = async () => { if (mic.listening) return mic.stop(); if (await repo.micExplained()) await mic.start(); else setAsking({ kind: 'mic' }); };

  const begin = (mode: 'lazy' | 'busy' | 'tired') => chat.run(async () => { await repo.startQuick(mode, today()); router.push('/camera?go=1'); });
  const STEPS: Record<Step, () => void> = {
    home: () => router.navigate('/progress'), camera: () => router.push('/camera'), health: () => setAsking({ kind: 'health' }), plan: () => router.navigate('/progress'), progress: () => router.navigate('/progress'),
    start_lazy: () => begin('lazy'), start_busy: () => begin('busy'), start_tired: () => begin('tired'),
    start_today: () => chat.run(async () => {
      const day = today(), w = (await repo.getWeek(weekStart(day))).find((x) => x.date === day && x.kind === 'plan' && x.status === 'planned');
      if (!w) return chat.say('There is nothing left to do today. Enjoy the rest.');
      await repo.startSession(w.id); router.push('/camera?go=1');
    }),
    snooze: () => chat.run(async () => {
      const until = Date.now() + LIMITS.reminders.snoozeMinutes * 60_000;
      if (!await repo.snooze(until)) return chat.say('I will leave it there for today. Start whenever you like.', 'today');
      refreshReminders();
      return chat.say(`OK. I will ask again at ${clockTime(until)}.`);
    }),
    rest: () => chat.run(async () => {
      await repo.restToday(today()); refreshReminders();
      const { movedTo } = await repo.getDay(today());
      return chat.say(movedTo ? `Rest well. I moved today’s workout to ${showDay(movedTo)}.` : 'Rest well. There is nothing to catch up on.', 'rested');
    }),
    undo_rest: () => chat.run(async () => { await repo.undoRest(today()); refreshReminders(); return chat.say('Done. Today’s plan is back.', 'today'); }),
  };
  const steps = chat.steps.filter((s) => s.step !== 'snooze' || canRemind);

  const waiting = !chat.ready || chat.thinking, empty = chat.ready && !chat.messages.length && !chat.thinking;
  const ask = (q: (typeof QUESTIONS)[number]) => (chat.allowed ? send(q.text) : chat.answer(q.text, async () => quickAnswer(q.id, (await repo.getFacts(today())).input, user.coachStyle)));

  const head = inset.top + 72, short = height < 700; // a small phone
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      {focused && <StatusBar style="dark" />}
      <View aria-hidden={asking !== null} importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'} style={{ flex: 1 }}>
        <Glow calm={!empty} />
        {!locked && (
          <ScrollView ref={list} style={StyleSheet.absoluteFill} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[s.list, { paddingTop: head + 16, paddingBottom: dock + 16 }]}
            onContentSizeChange={() => { if (chat.messages.length) list.current?.scrollToEnd({ animated: shown.current }); shown.current = chat.ready; }}>
            {empty && (
              <View style={s.hello}>
                <Press label="Choose your buddy" onPress={() => setAsking({ kind: 'buddy' })}><Orb id="hello" size={short ? 56 : 140} does={mic.listening ? 'listen' : 'rest'} /></Press>
                <Words kind="hero" style={{ textAlign: 'center', marginTop: short ? 4 : 18, ...(short && { fontSize: 26, lineHeight: 32 }) }}>{user.name ? `Hey ${user.name}.` : 'Hey, I’m your gym buddy.'}</Words>
                <Words color={c.dim} style={{ textAlign: 'center', maxWidth: 330 }}>I count your reps, fix your form and push you through the last ones.</Words>
                {!chat.allowed && <Pill kind="main" title="Say hi" onPress={() => send('Hi!')} />}
                <Words kind="note" color={c.dim} style={{ textAlign: 'center', maxWidth: 300 }}>I am a computer, not a person, and I do not replace a doctor or trainer. For adults, 18 and over.</Words>
              </View>
            )}
            {chat.ready && (
              <LayoutAnimationConfig skipEntering>
                {chat.messages.map((m, i) => (
                  <Fragment key={i}><Message from={m.role === 'user' ? 'user' : 'coach'} urgent={m.metadata?.source === 'safety_rule'} note={m.metadata?.source === 'ai' ? 'AI reply' : undefined} live={m === chat.messages.at(-1)}>{textOf(m)}</Message>
                    {m.metadata?.workouts && <MadeWorkouts ids={m.metadata.workouts} />}</Fragment>
                ))}
              </LayoutAnimationConfig>
            )}
            {chat.thinking && <Thinking />}
            {chat.symptom && !chat.thinking && (
              <View style={s.choices}>
                <Pill kind="danger" title={`I have this now: ${SYMPTOMS.find((x) => x.id === chat.symptom)!.label.toLowerCase()}`} onPress={() => { const id = chat.symptom!; void chat.run(async () => { await repo.reportSafety(id, await repo.activeSession()); await reload(); }); }} />
                <Pill title="No, this is not happening now" onPress={() => chat.setSymptom(null)} />
              </View>
            )}
            {chat.noted && !chat.thinking && <Words live kind="note" color={c.dim}>{chat.noted}</Words>}
            {!chat.thinking && steps.length > 0 && <View style={s.choices}>{steps.map((x, i) => <Pill key={x.step} kind={i ? 'plain' : 'main'} title={x.label} onPress={STEPS[x.step]} />)}</View>}
          </ScrollView>
        )}
        <View style={[s.head, { height: head, paddingTop: inset.top }]}>
          {(!empty || short) && !locked && <Edge at="top" />}
          <View style={[s.column, s.bar]}>
            {!empty && <Press label="Choose your buddy" onPress={() => setAsking({ kind: 'buddy' })} style={s.who}><Orb id="head" size={34} does={mic.listening ? 'listen' : 'rest'} /><Words kind="strong">{PERSONAS.find((x) => x.id === user.persona)?.name ?? 'Buddy'}</Words></Press>}
            <View style={{ flexGrow: 1 }}>{empty && <Words kind="title">{app.name}</Words>}</View>
            {!empty && !locked && <ReadAloud on={chat.aloud} onPress={() => { void chat.readAloud(!chat.aloud); }} />}
            {!empty && !locked && <NewChat disabled={waiting || mic.listening} onPress={() => setAsking({ kind: 'new' })} />}
            {!locked && <Unwell small={width < 360} onPress={() => setAsking({ kind: 'unwell' })} />}
          </View>
        </View>
        {locked ? <View style={[s.column, { paddingTop: head + 16, paddingHorizontal: 16 }]}><View style={s.paused}><Words kind="title">Your training is paused</Words><Words>Please get medical help first.</Words><View style={s.choices}><Pill title="I have been checked" onPress={() => setAsking({ kind: 'checked' })} /></View></View></View> : (
          <View onLayout={(e) => setDock(e.nativeEvent.layout.height)} style={[s.dock, { paddingBottom: inset.bottom + 102 }]}>
            {(!empty || short) && <Edge at="bottom" />}
            <View style={[s.column, { gap: 12 }]}>
              {chat.problem && <View style={s.problem}><Words live kind="strong" color={c.bad}>{chat.problem}</Words></View>}
              {!empty && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={s.chips}>
                <Pill title={WISH} disabled={waiting} onPress={() => send(WISH)} />
                {MOODS.map((m) => <Pill key={m.mode} title={m.text} {...MOOD_LOOKS[m.mode]} disabled={waiting} onPress={() => send(m.text)} />)}
                {QUESTIONS.map((q) => <Pill key={q.id} title={q.text} disabled={waiting} onPress={() => ask(q)} />)}
              </ScrollView>}
              <View style={{ paddingHorizontal: 16 }}>
                <Composer onSend={() => { if (!waiting && draft.trim()) send(draft); }} value={mic.listening ? mic.heard : draft} onChange={setDraft} maxLength={LIMITS.chat.messageMaxChars} listening={mic.listening} placeholder={mic.listening ? 'Listening…' : 'Talk to your buddy'}>
                  {(draft.trim() && !mic.listening) || !mic.canListen ? <Round does="Send" disabled={waiting || !draft.trim()} onPress={() => send(draft)} />
                    : <Round does={mic.listening ? 'Stop' : 'Speak'} disabled={waiting} onPress={() => { void listen(); }} />}
                </Composer>
              </View>
            </View>
          </View>
        )}
      </View>
      {asking && (
        <Sheet inTabs>
          {asking.kind === 'checked' && (
            <>
              <T size="title">Have you been medically checked?</T>
              <T>Only continue if a medical professional has checked your symptom and said you can exercise.</T>
              <Button big kind="primary" title="Yes, continue" onPress={() => { setAsking(null); void chat.run(async () => { await repo.resolveUrgent(); await reload(); }); }} />
              <Button kind="text" title="Not yet" onPress={() => setAsking(null)} />
            </>
          )}
          {asking.kind === 'unwell' && <Symptoms onClose={() => setAsking(null)} />}
          {asking.kind === 'buddy' && (
            <>
              <T size="title">Who’s your gym buddy?</T>
              {PERSONAS.map((x) => <View key={x.id} style={{ gap: 4 }}><Button big kind={user.persona === x.id ? 'primary' : undefined} title={user.persona === x.id ? `${x.name} (now)` : x.name} onPress={() => { setAsking(null); void chat.pick(x.id); }} /><T>{x.about}</T></View>)}
              <Button kind="text" title="Close" onPress={() => setAsking(null)} />
            </>
          )}
          {asking.kind === 'new' && (
            <>
              <T size="title">Start a new chat?</T>
              <T>This deletes the messages here. I still remember your name, goal, plan and workouts.</T>
              <Button big kind="primary" title="Start new chat" onPress={() => { setAsking(null); setDraft(''); void chat.startNew(); }} />
              <Button kind="text" title="Keep this chat" onPress={() => setAsking(null)} />
            </>
          )}
          {asking.kind === 'health' && (
            <>
              <T size="title">Is any of this true for you?</T>
              {SCREENING.map((q) => <T key={q.id}>{q.text}</T>)}
              <Button big kind="primary" title="No, none of these" onPress={() => { setAsking(null); void chat.health(true); }} />
              <Button big title="Yes, at least one" onPress={() => { setAsking(null); void chat.health(false); }} />
              <Button kind="text" title="Not now" onPress={() => setAsking(null)} />
            </>
          )}
          {asking.kind === 'ai' && <AiConsent onDone={(yes) => { setAsking(null); if (yes) chat.allow(); chat.send(asking.text, { spoken: asking.spoken, agreed: yes, without: !yes }); setDraft(''); }} />}
          {asking.kind === 'mic' && (
            <>
              <T size="title">Speak to your coach?</T>
              <T>I listen only after you tap Speak, and stop when you stop talking. Gym Buddie never saves the sound.</T>
              <T>{chat.allowed ? 'Your voice goes through our server to Sarvam AI, which turns it into text. You can speak English, Hindi, Tamil or a mix. Please do not say names or phone numbers.' : 'Your device turns your voice into text, and its maker (such as Google or Apple) may process the sound to do that.'}</T>
              <Button big kind="primary" title="Continue" onPress={() => { setAsking(null); void repo.setMicExplained().catch(console.error); void mic.start(); }} />
              <Button kind="text" title="Not now" onPress={() => setAsking(null)} />
            </>
          )}
        </Sheet>
      )}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  column: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { position: 'absolute', top: 0, left: 0, right: 0, justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  list: { flexGrow: 1, width: '100%', maxWidth: 640, alignSelf: 'center', gap: 8, paddingHorizontal: 16 },
  hello: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 8 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  who: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  problem: { marginHorizontal: 16, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: GLASS.red },
  paused: { borderRadius: 26, padding: 20, gap: 8, backgroundColor: GLASS.red, boxShadow: GLASS.shadow },
});
