import { LIMITS } from '@coachmate/config';
import { MOODS, QUESTIONS, quickAnswer, SYMPTOMS, trainingAllowed, weekStart, type Step } from '@coachmate/rules';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AiConsent } from '../../features/AiConsent';
import { refreshReminders } from '../../features/Reminders';
import { Symptoms } from '../../features/Symptoms';
import { COACH_URL } from '../../ai';
import { textOf, useCoach } from '../../features/useCoach';
import { useCoachVoice } from '../../features/useCoachVoice';
import { useMic } from '../../features/useMic';
import { canRemind } from '../../platform/notify';
import { today, useUser } from '../../state';
import { Button, Card, FONT, Sheet, T } from '../../ui/components';
import { clockTime, showDay } from '../../ui/format';
import { GREY, INK, LILAC, LIME, PINK, useColors } from '../../ui/theme';

const MOOD_COLORS = { lazy: PINK, busy: LILAC, tired: GREY };
type Asking = { kind: 'ai'; text: string; aloud: boolean } | { kind: 'mic' } | { kind: 'unwell' } | null;

export default function Coach() {
  const { repo, user, reload } = useUser(), router = useRouter(), c = useColors(), inset = useSafeAreaInsets();
  const { opened } = useLocalSearchParams<{ opened?: string }>(); // changes each time a reminder is tapped
  const chat = useCoach(), { load } = chat;
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState<Asking>(null);
  const list = useRef<ScrollViewInstance>(null);
  const locked = trainingAllowed(user.screening, user.urgent !== null) === 'locked';
  useEffect(() => { if (opened) void load(); }, [opened, load]);

  const send = (text: string, aloud = false) => { if (chat.send(text, { aloud }) === 'consent') setAsking({ kind: 'ai', text, aloud }); else setDraft(''); };
  const mic = useMic((text) => send(text, true), chat.setProblem, chat.allowed);
  useCoachVoice(chat.allowed, null);
  const listen = async () => { if (mic.listening) return mic.stop(); if (await repo.micExplained()) await mic.start(); else setAsking({ kind: 'mic' }); };

  const begin = (mode: 'lazy' | 'busy' | 'tired') => chat.run(async () => { await repo.startQuick(mode, today()); router.push('/camera?go=1'); });
  const STEPS: Record<Step, () => void> = {
    home: () => router.navigate('/'), plan: () => router.push('/profile/routine'), progress: () => router.push('/profile/progress'),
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

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <View aria-hidden={asking !== null} importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
        style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: inset.top + 28, paddingLeft: inset.left + 16, paddingRight: inset.right + 16, paddingBottom: inset.bottom + 100, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T size="title">Coach</T>
          {!locked && <Button kind="danger" title="I feel unwell" onPress={() => setAsking({ kind: 'unwell' })} />}
        </View>
        {locked ? <Card tone="pink"><T size="heading">Your training is paused</T><T>Please get medical help first. You can undo this on Home once you have been checked.</T></Card> : (
          <>
            <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingVertical: 4 }} onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
              {chat.ready && !chat.messages.length && <T dim>How is today going? Tap a button, type or speak. I am a computer, not a person, and I do not replace a doctor or trainer.</T>}
              {chat.messages.map((m) => (
                <View key={m.id} style={{ maxWidth: '86%', alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12, gap: 4, backgroundColor: m.role === 'user' ? LIME : c.card }}>
                  <T color={m.role === 'user' ? INK : undefined} bold={m.metadata?.source === 'safety_rule'} live={m.role !== 'user' && m === chat.messages.at(-1)}>{textOf(m)}</T>
                  {m.metadata?.source === 'ai' && <T size="small" dim>AI reply</T>}
                </View>
              ))}
              {chat.thinking && <T dim live>Thinking…</T>}
              {chat.symptom && !chat.thinking && (
                <View style={{ gap: 8 }}>
                  <Button kind="danger" title={`I have this now: ${SYMPTOMS.find((s) => s.id === chat.symptom)!.label.toLowerCase()}`} onPress={() => { const id = chat.symptom!; void chat.run(async () => { await repo.reportSafety(id, await repo.activeSession()); await reload(); }); }} />
                  <Button title="No, this is not happening now" onPress={() => chat.setSymptom(null)} />
                </View>
              )}
              {!chat.thinking && steps.length > 0 && <View style={{ alignItems: 'flex-start', gap: 8 }}>{steps.map((s, i) => <Button key={s.step} kind={i ? 'plain' : 'primary'} title={s.label} onPress={STEPS[s.step]} />)}</View>}
            </ScrollView>
            {chat.problem && <T live bold>{chat.problem}</T>}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {MOODS.map((m) => <View key={m.mode} style={{ flex: 1 }}><Button title={m.text} color={MOOD_COLORS[m.mode]} disabled={!chat.ready || chat.thinking} onPress={() => send(m.text)} /></View>)}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
              {QUESTIONS.map((q) => <Button key={q.id} title={q.text} disabled={!chat.ready || chat.thinking} onPress={() => chat.answer(q.text, async () => quickAnswer(q.id, (await repo.getFacts(today())).input, user.coachStyle))} />)}
            </ScrollView>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              <TextInput accessibilityLabel="Message to your coach" value={mic.listening ? mic.heard : draft} editable={!mic.listening} onChangeText={setDraft} maxLength={LIMITS.chat.messageMaxChars} multiline
                placeholder={mic.listening ? 'Listening…' : COACH_URL ? 'Write to your coach' : 'How do you feel?'} placeholderTextColor={c.dim}
                style={{ flex: 1, minHeight: 50, maxHeight: 120, borderRadius: 25, paddingHorizontal: 18, paddingVertical: 14, fontSize: 16, fontFamily: FONT.regular, color: c.text, backgroundColor: c.card }} />
              {draft.trim() && !mic.listening ? <Button kind="primary" title="Send" disabled={!chat.ready || chat.thinking} onPress={() => send(draft)} />
                : mic.canListen ? <Button kind={mic.listening ? 'danger' : 'primary'} title={mic.listening ? 'Stop' : 'Speak'} disabled={!chat.ready || chat.thinking} onPress={listen} />
                  : <Button kind="primary" title="Send" disabled onPress={() => {}} />}
            </View>
          </>
        )}
      </View>
      {asking && (
        <Sheet inTabs>
          {asking.kind === 'unwell' && <Symptoms onClose={() => setAsking(null)} />}
          {asking.kind === 'ai' && <AiConsent onDone={(yes) => { setAsking(null); if (yes) { chat.allow(); chat.send(asking.text, { aloud: asking.aloud, agreed: true }); setDraft(''); } }} />}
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
