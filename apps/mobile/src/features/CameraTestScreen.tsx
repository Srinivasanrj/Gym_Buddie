import { AnyCounter, CameraTest, EXERCISES, FrameClock, judge, KIND_NAMES, KINDS, measureVideo, proven, report, setDone, spot, type ExerciseId, type Measured, type Run } from '@coachmate/pose';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LIMITS } from '@coachmate/config';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askCamera, cameraAllowed, PoseView, prepareCamera, type Facing, type PoseViewProps } from '../platform/PoseView';
import { hush, say } from '../platform/voice';
import { readVideo, VIDEO_FPS } from '../platform/video';
import { Button, Card, Chips, Row, Screen, Stepper, T } from '../ui/components';
import { Back } from './Back';
import { WeightTest } from './WeightTest';

export const CAN_TEST = __DEV__ || process.env.EXPO_PUBLIC_CAMERA_TEST === '1';
type What = ExerciseId | 'weight' | 'find';
const TESTS: { value: What; label: string }[] = [{ value: 'find', label: 'Which exercise' }, { value: 'squat', label: 'Squats' }, { value: 'pushup', label: 'Push-ups' }, { value: 'curl', label: 'Curls' }, { value: 'press', label: 'Shoulder presses' }, { value: 'lunge', label: 'Lunges' }, { value: 'row', label: 'Rows' }, { value: 'weight', label: 'Reading weights' }];
const NAMES = (sure: boolean) => KINDS.flatMap((k) => (k === 'none' || proven(k) !== sure ? [] : [KIND_NAMES[k]])).join(', ').toLowerCase();
const named = (k: keyof typeof KIND_NAMES) => (proven(k) ? KIND_NAMES[k] : `${KIND_NAMES[k]} (new)`);
type Result = { kind: Run['kind']; measured: Measured; engine: string };
const phoneName = () => { if (Platform.OS === 'web') return 'web browser'; const p = Platform.constants as { Manufacturer?: string; Model?: string; Release?: string; osVersion?: string; systemName?: string }; return Platform.OS === 'android' ? `${p.Manufacturer} ${p.Model}, Android ${p.Release}` : `${p.systemName} ${p.osVersion}`; };

export function CameraTestScreen() {
  const [what, setWhat] = useState<What>('find'), find = what === 'find', id = what === 'weight' || what === 'find' ? 'squat' : what, name = EXERCISES[id].name.toLowerCase();
  const [live, setLive] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [real, setReal] = useState<number | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [found, setFound] = useState<ReturnType<typeof spot> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(prepareCamera, []);

  const start = async () => {
    setProblem(null);
    try {
      const answer = await cameraAllowed() ? 'granted' : await askCamera();
      setBlocked(answer === 'blocked');
      if (answer === 'granted') setLive(true); else setProblem('The camera is not allowed, so there is nothing to test.');
    } catch (e) { console.error(e); setProblem(`The camera could not be opened. ${e instanceof Error ? e.message : ''}`); }
  };
  const video = async () => {
    setProblem(null); setReading(0);
    const began = Date.now();
    try {
      const got = await readVideo(setReading);
      if (got && !got.frames.length) setProblem('No person was found in that video.');
      else if (got && find) setFound(spot(got.frames, got.aspect));
      else if (got) setResult({ kind: 'video', measured: measureVideo(id, got.frames, got.aspect), engine: `read at ${VIDEO_FPS} fps in ${Math.round((Date.now() - began) / 1000)} s` });
    } catch (e) { console.error(e); setProblem(`That video could not be read. ${e instanceof Error ? e.message : ''}`); } finally { setReading(null); }
  };
  const keep = () => { if (!result || real === null) return; setRuns([...runs, { ...result, real, exercise: id }]); setResult(null); setReal(null); };

  if (live && find) return <LiveFind onClose={(why) => { setLive(false); if (why) setProblem(why); }} />;
  if (live) return <Live id={id} onClose={(r, why) => { setLive(false); if (r) setResult(r); if (why) setProblem(why); }} />;
  if (result) {
    const m = result.measured, verdict = real === null ? null : judge(m, real, result.kind === 'live');
    return (
      <Screen footer={<><Button big kind="primary" title="Keep this result" disabled={real === null} onPress={keep} /><Button title="Throw it away" onPress={() => { setResult(null); setReal(null); }} /></>}>
        <T size="title">How many {name}s did you really do?</T>
        <T>Count only full ones. Answer before you look at the number below.</T>
        <Stepper label="Real reps" caption="full reps" value={real} step={1} max={200} whole onChange={setReal} />
        {verdict && (
          <Card>
            <T size="heading" live>{verdict.passed ? 'Passed' : 'Not good enough yet'}</T>
            {verdict.problems.map((p) => <T key={p}>{p}</T>)}
            <Row name="Counted" amount={String(m.reps)} />
            <Row name="Too shallow" amount={String(m.partial)} />
            <Row name="Pictures a second" amount={m.fps.toFixed(1)} />
            <Row name="Fully visible" amount={`${Math.floor(m.seen * 100)}%`} />
            <Row name="Longest gap" amount={`${m.longestGap.toFixed(1)} s`} />
          </Card>
        )}
      </Screen>
    );
  }
  return (
    <Screen footer={<Back />}>
      <T size="title">Camera test</T>
      <T>Checks whether this device can follow your body well enough to count, and whether it can read your weights. Your workouts are not changed.</T>
      <Chips columns={2} label="Test" options={TESTS} selected={[what]} onPress={(w) => { setProblem(null); setFound(null); setWhat(w); }} />
      {what === 'weight' ? <WeightTest device={phoneName()} /> : <>
      <T bold>How to test</T>
      <T>1. Put the {Platform.OS === 'web' ? 'computer' : 'phone'} upright, about knee to hip high, 2 to 3 metres away.</T>
      <T>2. {find ? 'Stand with your whole body in view, facing the camera or side-on.' : EXERCISES[id].tip}</T>
      {find ? <T>3. Do any of these. I name it and count the reps: {NAMES(true)}. New, not yet checked on real people, so the name or the count may be wrong: {NAMES(false)}.</T>
        : <T>3. Do 10 full {name}s, then tap Done.{id === 'pushup' ? '' : ' Use no weight, or a light one.'}</T>}
      <T>The camera is on only during the test. Nothing is recorded and no picture leaves this device. Make sure nobody else is in the picture, and follow your gym’s camera rules.</T>
      {problem && <T live bold>{problem}</T>}
      {blocked && <Button title="Open phone settings" onPress={() => { void Linking.openSettings(); }} />}
      <Button big kind="primary" title="Test with the camera" disabled={reading !== null} onPress={start} />
      <Button big title={reading === null ? 'Test with a gym video' : `Reading the video, ${Math.round(reading * 100)}%`} disabled={reading !== null} onPress={video} />
      {found && (
        <Card>
          <T size="heading" live>{found.length ? 'I saw' : 'No exercise I know in that video'}</T>
          {found.map((s, i) => <Row key={i} name={named(s.kind)} amount={s.reps === null ? `${Math.round(s.to - s.from)} seconds` : `${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}`} />)}
        </Card>
      )}
      {runs.length > 0 && !find && (
        <Card>
          <T size="heading">Results</T>
          {runs.map((r, i) => <Row key={i} name={`${i + 1}. ${EXERCISES[r.exercise].name}, ${r.kind === 'live' ? 'camera' : 'video'}, ${judge(r.measured, r.real, r.kind === 'live').passed ? 'passed' : 'failed'}`} amount={`${r.measured.reps} of ${r.real}`} />)}
          <Button kind="primary" title="Share the results" onPress={() => { Share.share({ message: report(phoneName(), runs) }).catch(console.error); }} />
          <T size="small" dim>Text only: phone model and the numbers above. They are gone when you close this page.</T>
        </Card>
      )}
      </>}
    </Screen>
  );
}

// Names whatever exercise it sees and counts it. The number is always on the screen. At 10 reps it says to rest, and stops counting.
function LiveFind({ onClose }: { onClose: (why?: string) => void }) {
  const [all, setAll] = useState(() => new AnyCounter()), [resting, setResting] = useState(false), [view, setView] = useState<Count>({ big: '0', unit: 'reps', small: 'Step into view of the camera' }), last = useRef(0);
  useEffect(() => {
    const show = (): Count => {
      const { eyes, now } = all, maybe = eyes.maybe && eyes.maybe !== 'none' ? `Maybe: ${named(eyes.maybe)}` : null;
      const away = Date.now() - last.current > 1000 ? 'Step into view of the camera' : null;
      if (now) return { ...(now.reps === null ? { big: String(Math.round(now.to - now.from)), unit: 'seconds' } : reps(now.reps)), small: away ?? named(now.kind) };
      const count = eyes.maybe && eyes.maybe !== 'none' ? all.reps(eyes.maybe) : 0;
      return { ...reps(count), small: away ?? (count ? maybe : null) ?? all.hint ?? maybe ?? (eyes.kind ? 'Start an exercise' : 'Looking for you…') };
    };
    if (resting) return;
    const timer = setInterval(() => {
      const next = show();
      if (next.unit !== 'seconds' && Number(next.big) >= AIM) { setResting(true); setView({ ...reps(AIM), small: 'Take rest' }); say(setDone(AIM)); return; }
      setView((v) => (v.big === next.big && v.unit === next.unit && v.small === next.small ? v : next));
    }, 100);
    return () => clearInterval(timer);
  }, [all, resting]);
  useEffect(() => hush, []);
  const again = () => { hush(); setAll(new AnyCounter()); setView({ ...reps(0), small: 'Start when you are ready' }); setResting(false); };
  return <Stage {...view} onNext={resting ? again : undefined} onProblem={(why) => onClose(`The camera stopped. ${why}`)} onDone={() => onClose()} onFrame={(landmarks, aspect, t) => { last.current = Date.now(); if (!resting) all.frame(landmarks, aspect, t); }} />;
}

function Live({ id, onClose }: { id: ExerciseId; onClose: (result: Result | null, why?: string) => void }) {
  const [test] = useState(() => new CameraTest(id));
  const facing = useRef<Facing>('front');
  const [view, setView] = useState({ reps: 0, message: test.message });
  const engine = useRef<string[]>([]);
  const [clock] = useState(() => new FrameClock());

  useEffect(() => {
    const timer = setInterval(() => {
      const t = clock.now();
      if (t !== null) test.tick(t);
      setView((v) => (v.reps === test.reps && v.message === test.message ? v : { reps: test.reps, message: test.message }));
    }, 150);
    return () => clearInterval(timer);
  }, [test, clock]);

  const done = () => onClose({ kind: 'live', measured: test.result(), engine: `${facing.current} camera. ${engine.current.join('; ')}` });
  return <Stage {...reps(view.reps)} small={view.message ?? 'I can see you'} onDone={done} onCancel={() => onClose(null)} onProblem={(why) => onClose(null, `The camera stopped. ${why}`)}
    onFacing={(f) => { facing.current = f; }} onEngine={(e) => { engine.current.push(e); }} onFrame={(landmarks, aspect, t, ms) => { clock.seen(t); test.frame(landmarks, aspect, t, ms); setView((v) => (v.reps === test.reps ? v : { reps: test.reps, message: test.message })); }} />;
}

type Count = { big: string; unit: string; small: string };
const AIM = LIMITS.reps.aim;
const reps = (n: number) => ({ big: String(n), unit: n === 1 ? 'rep' : 'reps' });
type StageProps = Pick<PoseViewProps, 'onFrame' | 'onEngine' | 'onProblem'> & Count & { onDone: () => void; onCancel?: () => void; onNext?: () => void; onFacing?: (f: Facing) => void };
function Stage({ big, unit, small, onDone, onCancel, onNext, onFacing, ...camera }: StageProps) {
  const inset = useSafeAreaInsets();
  const [facing, setFacing] = useState<Facing>('front');
  const [front, setFront] = useState(AppState.currentState === 'active'); // the camera never runs behind another app
  useEffect(() => {
    activateKeepAwakeAsync('camera-test').catch(() => {});
    const sub = AppState.addEventListener('change', (s) => setFront(s === 'active'));
    return () => { sub.remove(); deactivateKeepAwake('camera-test').catch(() => {}); };
  }, []);
  const turn = () => { const next = facing === 'front' ? 'back' : 'front'; setFacing(next); onFacing?.(next); };
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <PoseView active={front} facing={facing} {...camera} />
      <View style={{ position: 'absolute', top: inset.top + 16, left: 16, right: 16, alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: front ? '#FF453A' : '#8E8E93' }} />
          <T color="#FFFFFF">{front ? 'Camera on. Not recording' : 'Camera off'}</T>
        </View>
        <View style={{ backgroundColor: '#000B', paddingHorizontal: 28, paddingVertical: 8, borderRadius: 28, alignItems: 'center' }}>
          <T size="huge" color="#DDF35B" style={{ fontSize: 112, lineHeight: 124 }}>{big}</T>
          <T size="heading" color="#DDF35B">{unit}</T>
          <T color="#FFFFFF" live style={{ textAlign: 'center' }}>{small}</T>
        </View>
      </View>
      <View style={{ position: 'absolute', bottom: inset.bottom + 20, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Pill title="Done" onPress={onDone} />
        <Pill title="Turn camera" onPress={turn} />
        {onNext && <Pill title="Next set" onPress={onNext} />}
        {onCancel && <Pill title="Cancel" onPress={onCancel} />}
      </View>
    </View>
  );
}

function Pill({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: 24, borderRadius: 28, justifyContent: 'center', backgroundColor: '#FFFFFF', opacity: pressed ? 0.7 : 1 })}>
      <T bold color="#1C1C1E">{title}</T>
    </Pressable>
  );
}
