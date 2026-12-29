import app from '@coachmate/config/src/app.json';
import { fromCamera } from '@coachmate/exercises';
import { onStop, SYMPTOMS, trainingAllowed, URGENT_UNSURE, urgentReply, weekStart, type StopReason } from '@coachmate/rules';
import { LIMITS } from '@coachmate/config';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { askCamera, cameraAllowed, prepareCamera } from '../platform/PoseView';
import { hush } from '../platform/voice';
import type { LiveSet } from '@coachmate/pose';
import { today, useApp } from '../state';
import { Button, Card, Screen, T } from '../ui/components';
import { FIND_PHRASES, GYM_PHRASES, HOME_PHRASES, LiveFind } from './CameraTestScreen';
import { useCoachVoice } from './useCoachVoice';
import { useHome } from './useHome';
import { usePlanner } from './usePlanner';
import type { KeepClip } from './useFilm';

const REASONS: { id: StopReason; label: string }[] = [{ id: 'pain', label: 'Pain in a joint or muscle' }, ...SYMPTOMS];
const UNSAFE = { id: 'unsafe' as const, label: 'I can’t finish safely' };

// The camera, which names the exercise and counts it. No questions are needed.
export function CameraFirst() {
  const { repo, user, reload } = useApp(), router = useRouter(), { go } = useLocalSearchParams<{ go?: string }>(); // go: the user just asked for the workout
  const [state, setState] = useState<'opening' | 'live' | 'blind' | 'off' | 'hurt'>('opening'); // blind: a workout without the camera, where the user counts
  const [problem, setProblem] = useState<string | null>(null), [blocked, setBlocked] = useState(false), [told, setTold] = useState<StopReason | null>(null);

  const [agreed, setAgreed] = useState<true | null>(null); // just now, on this page
  const { home, last, open: carry, start, startMade, act, change, drop } = useHome(), { made, make, clear, sheet: planSheet, asks: planAsks } = usePlanner(agreed === true), [planned, setPlanned] = useState<string | null>(null);
  useCoachVoice(agreed, home?.id ?? null, home?.plan ? GYM_PHRASES : home ? HOME_PHRASES : FIND_PHRASES[user?.persona ?? 'none']);
  useEffect(() => { Promise.all([repo.aiAllowed(), repo.micExplained()]).then(([ai, mic]) => { if (ai && mic) setAgreed((v) => v ?? true); }, () => {}); }, [repo]);
  // Today's workout from the plan can be started right here.
  const homeOn = home !== null, hasUser = user !== null;
  useEffect(() => {
    if (!hasUser || homeOn) return;
    let gone = false;
    (async () => { const day = today(); await repo.ensurePlans(day); const w = (await repo.getWeek(weekStart(day))).find((x) => x.date === day && x.kind === 'plan' && x.status === 'planned'); if (!gone) setPlanned(w?.id ?? null); })().catch(console.error);
    return () => { gone = true; };
  }, [repo, hasUser, homeOn]);

  const open = useCallback(async () => {
    try {
      const answer = await cameraAllowed() ? 'granted' : await askCamera();
      setBlocked(answer === 'blocked'); setProblem(answer === 'granted' ? null : 'The camera is not allowed yet. I need it to see and count your exercise.');
      setState(answer === 'granted' ? 'live' : 'off');
    } catch (e) { console.error(e); setProblem(`The camera could not be opened. ${e instanceof Error ? e.message : ''}`); setState('off'); }
  }, []);
  useEffect(() => {
    prepareCamera();
    // An open warning sign keeps the camera closed, also after the app is opened again.
    repo.openUrgent().then(async (u) => {
      if (u) { setTold(u.symptom); setState('hurt'); return; }
      // A workout that is still open goes on. One that was left hours ago only when the user asks for it.
      const id = await repo.activeSession(), s = id ? await repo.getSession(id) : null;
      if (s && (go || Date.now() - s.startedAt < LIMITS.resumeHours * 3_600_000)) await carry(s.id);
      await open();
    }).catch((e) => { console.error(e); setState('off'); });
  }, [repo, open, carry, go]);

  // Every set is saved the moment it ends, one after the other.
  const saved = useRef<{ id: string | null; work: Promise<void> }>({ id: null, work: Promise.resolve() }), [unsaved, setUnsaved] = useState(false);
  const leave = () => { void saved.current.work.then(() => (router.canGoBack() ? router.back() : router.replace('/'))); }; // the next page shows what was saved
  const onSet = (set: LiveSet, keep?: KeepClip) => {
    const exerciseId = fromCamera(set.kind), s = saved.current;
    if (!exerciseId || !user) return;
    s.work = s.work.then(async () => { s.id = await repo.saveLiveSet(s.id, { exerciseId, reps: set.amount, rest: set.rest, gaps: set.gaps.map((g) => Math.round(g * 100) / 100), faults: set.faults }, today());
      const item = keep && s.id ? (await repo.getSession(s.id))?.items.at(-1) : null;
      if (item) keep!({ sessionId: s.id!, itemId: item.id, setNo: item.logs.length, exerciseId }); }).catch((e) => { console.error(e); setUnsaved(true); });
  };
  const onFinish = () => { hush(); void saved.current.work.then(() => { if (saved.current.id) router.replace(`/summary/${saved.current.id}`); else leave(); }); };
  // Every workout runs right here.
  const begin = async (work: () => Promise<void>) => {
    hush();
    try { await work(); } catch (e) { console.error(e); setProblem(e instanceof Error ? e.message : 'That did not work. Try again.'); setState('off'); }
  };
  const report = async (reason: StopReason) => {
    setProblem(null); setTold(reason); // the advice comes first, whatever happens to the saving
    // Pain ends only this exercise. A warning sign ends the workout and closes the camera.
    try { if (home && (reason === 'pain' || reason === 'unsafe')) await change(reason); else { await repo.reportSafety(reason, home?.id ?? null); drop(); } if (user) await reload(); } catch (e) { console.error(e); setProblem('That was not saved. Do not train today.'); }
  };
  const carryOn = async (checked: boolean) => {
    try { if (checked) { await repo.resolveUrgent(); if (user) await reload(); } setTold(null); setState('opening'); await open(); } catch (e) { console.error(e); setProblem('That was not saved. Try again.'); }
  };

  if (state === 'live' || (state === 'blind' && home)) return <LiveFind guided={{ home, change, act, mic: agreed === true }} first={{ blind: state === 'blind', onLeave: leave, onSet, onFinish, unsaved, mayPush: user !== null && trainingAllowed(user.screening, user.urgent !== null) === 'full', mayAdvise: !user?.injuries.length, onAgreed: () => setAgreed(true), onPlan: make, planSheet, planAsks,
    made: made && { title: made.title, onPress: () => { clear(); void begin(async () => { if (made.id) await carry(await repo.startSession(made.id, today())); else startMade(made.exercises); }); } }, onQuick: (mode) => { void begin(() => start(mode)); },
    start: planned ? { title: 'Start my workout', onPress: () => { void begin(async () => carry(await repo.startSession(planned, today()))); } } : null, onSummary: last ? () => router.push(`/summary/${last}`) : null, onHurt: () => { hush(); setProblem(null); setTold(null); setState('hurt'); },
    onUrgent: (symptom) => { hush(); setProblem(symptom ? urgentReply(symptom) : URGENT_UNSURE); setTold(null); setState('hurt'); } }} onClose={(why) => { setProblem(why ?? null); setState('off'); }} />;
  if (state === 'hurt') {
    const advice = told && onStop(told);
    return (
      <Screen footer={!advice ? <Button title="Nothing hurts. Carry on" onPress={() => { void carryOn(false); }} />
        : advice.urgent ? <Button title="A medical professional has checked me" onPress={() => { void carryOn(true); }} />
          : <Button title={home ? 'Carry on with the next exercise' : 'Do a different exercise'} onPress={() => { void carryOn(false); }} />}>
        <T size="title">{advice ? advice.title : 'What do you feel?'}</T>
        {problem && <T live bold>{problem}</T>}
        {advice ? <Card tone="pink"><T bold live>{told === 'pain' ? 'Do not push through pain. Stop this exercise. If the pain is strong or does not ease, stop training and see a doctor or physiotherapist.' : advice.message}</T></Card>
          : [...REASONS, ...(home ? [UNSAFE] : [])].map((r) => <Button key={r.id} big title={r.label} onPress={() => { void report(r.id); }} />)}
      </Screen>
    );
  }
  return (
    <Screen footer={(state === 'off' || state === 'blind') && <>{last && !home && <Button big title="Workout summary" onPress={() => router.push(`/summary/${last}`)} />}<Button big kind="primary" title="Open the camera" onPress={() => { void open(); }} />{home && <Button big title="Carry on without the camera" onPress={() => { setProblem(null); setState('blind'); }} />}<Button title="Back" onPress={leave} /></>}>
      <T size="title">{app.name}</T>
      <T live>{state === 'opening' ? 'Opening the camera. Tap Allow if you are asked.' : problem ?? 'The camera is off.'}</T>
      {blocked && <Button title="Open phone settings" onPress={() => { void Linking.openSettings(); }} />}
      <T dim>No picture leaves this device, and nothing is recorded.</T>
    </Screen>
  );
}
