import { coordinate, type Message } from '@coachmate/agents';
import { exercise } from '@coachmate/exercises';
import { CAMERA_PHRASES } from '@coachmate/pose';
import { GUIDE_PHRASES, itemDone, nextStep, SYMPTOMS, type StopReason } from '@coachmate/rules';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Vibration, View } from 'react-native';
import type { Session, SetLog } from '../db/types';
import { useUser } from '../state';
import { Rings } from '../ui/art';
import { Button, Screen, T } from '../ui/components';
import { clock, target } from '../ui/format';
import { useColors } from '../ui/theme';
import { CheckIn } from './CheckIn';
import { Guided } from './Guided';
import { PlayerBar, type BarProps } from './PlayerBar';
import { SetForm } from './SetForm';
import { useCoachVoice } from './useCoachVoice';
import { useNow } from './useNow';

const COUNTS = Array.from({ length: 20 }, (_, i) => String(i + 1)), GUIDED = [...GUIDE_PHRASES, ...COUNTS];

type Sheet = { kind: 'stop' } | { kind: 'symptoms' } | { kind: 'end' } | { kind: 'advice'; reason: StopReason; message: Message } | null;

export function Player({ session, refresh }: { session: Session; refresh: () => Promise<Session | null> }) {
  const { repo, reload } = useUser(), router = useRouter();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [restTaken, setRestTaken] = useState<number | null>(null); // seconds, saved with the next set
  const [fix, setFix] = useState<{ key: string; log: SetLog } | null>(null); // the set being corrected by hand
  const busy = useRef(false);
  useCoachVoice(null, session.id, session.kind === 'plan' ? CAMERA_PHRASES : GUIDED);
  const symptomSaved = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    activateKeepAwakeAsync('workout').catch(() => {}); // some browsers refuse; the workout still works
    // Android's Back button asks before leaving, but never replaces safety advice.
    const back = Platform.OS === 'web' ? null : BackHandler.addEventListener('hardwareBackPress', () => { setSheet((s) => (s?.kind === 'advice' ? s : { kind: 'end' })); return true; });
    return () => { back?.remove(); deactivateKeepAwake('workout').catch(() => {}); };
  }, []);

  // Runs one change at a time, then shows what was really saved.
  const act = async (work: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
      const s = await refresh();
      if (s && s.endedAt === null && !nextStep(s.items.map((i) => ({ ...i, logged: i.logs.length })))) {
        await repo.endSession(s.id, 'finished');
        await refresh();
      }
      setProblem(null);
    } catch (e) {
      console.error(e);
      setProblem(`That was not saved. ${e instanceof Error ? e.message : ''}`);
    } finally { busy.current = false; }
  };

  const step = nextStep(session.items.map((i) => ({ ...i, logged: i.logs.length })));
  if (!step) return <Screen footer={<Button big kind="primary" title="Finish workout" onPress={() => act(async () => {})} />}><T size="title">All sets done</T></Screen>;
  const item = session.items[step.index], e = exercise(item.exerciseId);
  const resting = session.restUntil !== null && session.restStarted !== null && session.restUntil > session.restStarted;

  const stopFor = (reason: StopReason) => {
    const { message } = coordinate({ type: 'safety.reported', sessionId: session.id, itemId: item.id, reason });
    // The advice shows straight away; saving must never delay it.
    setSheet({ kind: 'advice', reason, message: message! });
    if (reason === 'pain' || reason === 'unsafe') void act(() => repo.reportSafety(reason, session.id, item.id));
    // Saved at once, so training stays paused even if the app is closed on this message.
    else symptomSaved.current = repo.reportSafety(reason, session.id).then(() => true, (e) => { console.error(e); return false; });
  };
  const closeAdvice = async (reason: StopReason) => {
    if (reason !== 'pain' && reason !== 'unsafe') {
      const saved = await symptomSaved.current;
      await reload();
      await act(async () => { if (!saved) await repo.reportSafety(reason, session.id); });
    }
    setSheet(null);
  };

  const sheetView = sheet && (
    <>
      {sheet.kind === 'stop' && (
        <>
          <T size="title">What is wrong?</T>
          <Button big kind="danger" title="I feel unwell" onPress={() => setSheet({ kind: 'symptoms' })} />
          <Button big title="I have pain" onPress={() => stopFor('pain')} />
          <Button big title="I can’t finish safely" onPress={() => stopFor('unsafe')} />
          <Button title="I’m fine, go back" onPress={() => setSheet(null)} />
        </>
      )}
      {sheet.kind === 'symptoms' && (
        <>
          <T size="title">Do you have any of these?</T>
          {SYMPTOMS.map((x) => <Button key={x.id} big kind="danger" title={x.label} onPress={() => stopFor(x.id)} />)}
          <T>None of these, but not feeling well? End the workout and rest.</T>
          <Button title="End workout" onPress={() => { setSheet(null); void act(() => repo.endSession(session.id, 'ended_early')); }} />
          <Button title="Back" onPress={() => setSheet({ kind: 'stop' })} />
        </>
      )}
      {sheet.kind === 'advice' && (
        <>
          <T size="title" live>{sheet.message.title}</T>
          <T size="heading">{sheet.message.text}</T>
          <Button big kind="primary" title={sheet.message.urgent ? 'I understand. End the workout' : 'Continue workout'} onPress={() => closeAdvice(sheet.reason)} />
          {!sheet.message.urgent && <Button title="End workout" onPress={() => { setSheet(null); void act(() => repo.endSession(session.id, 'ended_early')); }} />}
        </>
      )}
      {sheet.kind === 'end' && (
        <>
          <T size="title">End this workout?</T>
          <T>The sets you logged are saved.</T>
          <Button big kind="primary" title="Keep going" onPress={() => setSheet(null)} />
          <Button title="End workout" onPress={() => { setSheet(null); void act(() => repo.endSession(session.id, 'ended_early')); }} />
          <Button title="Pause and leave" onPress={() => router.dismissTo('/')} />
        </>
      )}
    </>
  );
  const bar = { onEnd: () => setSheet({ kind: 'end' }), onStop: () => setSheet({ kind: 'stop' }) };
  const skip = () => act(() => repo.skipExercise(session.id, item.id));
  const ask = session.checkIn;

  if (session.kind !== 'plan') {
    return <Guided key={`${item.id}-${step.setNumber}`} item={item} setNumber={step.setNumber} first={session.items.every((i) => !i.logs.length && i.status === 'pending')} position={`Exercise ${step.index + 1} of ${session.items.length}`}
      bar={bar} sheet={sheetView} problem={problem} onSkip={skip} onLog={(log) => act(() => repo.logSet(session.id, item, log, null))} />;
  }
  // Any safety message is drawn over the question, so it always comes first.
  if (ask?.answer === null) {
    return <CheckIn ask={ask} item={session.items.find((i) => i.id === ask.itemId) ?? item} sheet={sheetView} problem={problem} onAnswer={(a) => act(() => repo.answerCheckIn(session.id, a))} onUnwell={() => setSheet({ kind: 'symptoms' })} onEnd={bar.onEnd} />;
  }
  if (resting) {
    return (
      <Rest key={session.restUntil} until={session.restUntil!} bar={bar} sheet={sheetView} problem={problem} onSkip={skip} onFix={() => { const from = session.items.findLast((i) => i.logs.length > 0), log = from?.logs.at(-1); void act(async () => { await repo.removeLastSet(session.id); if (from && log) setFix({ key: `${from.id}-${log.setNo}`, log }); }); }}
        next={`${e.name}, set ${step.setNumber} of ${item.sets}, ${target(item)}`}
        onGo={() => { setRestTaken(Math.round((Date.now() - session.restStarted!) / 1000)); void act(() => repo.endRest(session.id)); }} />
    );
  }
  return (
    <SetForm key={`${item.id}-${step.setNumber}`} session={session} item={item} setNumber={step.setNumber} position={`Exercise ${step.index + 1} of ${session.items.length}`}
      fix={fix?.key === `${item.id}-${step.setNumber}` ? fix.log : null} bar={bar} onSkip={skip} sheet={sheetView} problem={problem}
      others={session.items.filter((i) => i.id !== item.id && !itemDone({ ...i, logged: i.logs.length }))} onSwitch={(id) => act(() => repo.doNow(session.id, id))}
      onLog={(log) => act(async () => { await repo.logSet(session.id, item, log, restTaken); setRestTaken(null); })} />
  );
}

type RestProps = { until: number; next: string; bar: BarProps; sheet: React.ReactNode; problem: string | null; onGo: () => void; onSkip: () => void; onFix: () => void };
function Rest({ until, next, bar, sheet, problem, onGo, onSkip, onFix }: RestProps) {
  const c = useColors(), now = useNow(true), left = Math.max(0, Math.ceil((until - now) / 1000)), over = left === 0;
  const [startedOver] = useState(over);
  useEffect(() => { if (over && !startedOver) Vibration.vibrate(400); }, [over, startedOver]);
  return (
    <Screen sheet={sheet} hero={(
      <View style={{ minHeight: 460, flexGrow: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <View style={{ position: 'absolute', left: '50%', top: 0, width: 400, height: 460, marginLeft: -200 }}><Rings color={c.rings} right={200} top={240} /></View>
        <PlayerBar {...bar} onDark={c.dark} />
        <T dim style={{ fontSize: 18 }}>{over ? 'Ready when you are' : 'Take rest'}</T>
        <T size="huge">{clock(left)}</T>
      </View>
    )} footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        <Button big kind="primary" title={over ? 'Start next set' : 'Skip rest'} onPress={onGo} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="Fix last set" onPress={onFix} /></View>
          <View style={{ flex: 1 }}><Button title="Skip exercise" onPress={onSkip} /></View>
        </View>
      </>
    )}>
      <T size="title">Next up</T>
      <T dim style={{ fontSize: 17, lineHeight: 24 }}>{next}</T>
    </Screen>
  );
}
