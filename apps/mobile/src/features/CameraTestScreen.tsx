import { CameraTest, EXERCISES, FrameClock, judge, measureVideo, report, type ExerciseId, type Measured, type Run } from '@coachmate/pose';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askCamera, cameraAllowed, PoseView, type Facing } from '../platform/PoseView';
import { readVideo, VIDEO_FPS } from '../platform/video';
import { Button, Card, Chips, Row, Screen, Stepper, T } from '../ui/components';
import { Back } from './Back';
import { WeightTest } from './WeightTest';

export const CAN_TEST = __DEV__ || process.env.EXPO_PUBLIC_CAMERA_TEST === '1';
const TESTS: { value: ExerciseId | 'weight'; label: string }[] = [{ value: 'squat', label: 'Squats' }, { value: 'pushup', label: 'Push-ups' }, { value: 'curl', label: 'Curls' }, { value: 'weight', label: 'Reading weights' }];
type Result = { kind: Run['kind']; measured: Measured; engine: string };
const phoneName = () => { if (Platform.OS === 'web') return 'web browser'; const p = Platform.constants as { Manufacturer?: string; Model?: string; Release?: string; osVersion?: string; systemName?: string }; return Platform.OS === 'android' ? `${p.Manufacturer} ${p.Model}, Android ${p.Release}` : `${p.systemName} ${p.osVersion}`; };

export function CameraTestScreen() {
  const [what, setWhat] = useState<ExerciseId | 'weight'>('squat'), id = what === 'weight' ? 'squat' : what, name = EXERCISES[id].name.toLowerCase();
  const [live, setLive] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [real, setReal] = useState<number | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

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
      else if (got) setResult({ kind: 'video', measured: measureVideo(id, got.frames, got.aspect), engine: `read at ${VIDEO_FPS} fps in ${Math.round((Date.now() - began) / 1000)} s` });
    } catch (e) { console.error(e); setProblem(`That video could not be read. ${e instanceof Error ? e.message : ''}`); } finally { setReading(null); }
  };
  const keep = () => { if (!result || real === null) return; setRuns([...runs, { ...result, real, exercise: id }]); setResult(null); setReal(null); };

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
      <Chips columns={2} label="Test" options={TESTS} selected={[what]} onPress={(w) => { setProblem(null); setWhat(w); }} />
      {what === 'weight' ? <WeightTest device={phoneName()} /> : <>
      <T bold>How to test</T>
      <T>1. Put the {Platform.OS === 'web' ? 'computer' : 'phone'} upright, about knee to hip high, 2 to 3 metres away.</T>
      <T>2. {EXERCISES[id].tip}</T>
      <T>3. Do 10 full {name}s, then tap Done.{id === 'pushup' ? '' : ' Use no weight, or a light one.'}</T>
      <T>The camera is on only during the test. Nothing is recorded and no picture leaves this device. Make sure nobody else is in the picture, and follow your gym’s camera rules.</T>
      {problem && <T live bold>{problem}</T>}
      {blocked && <Button title="Open phone settings" onPress={() => { void Linking.openSettings(); }} />}
      <Button big kind="primary" title="Test with the camera" disabled={reading !== null} onPress={start} />
      <Button big title={reading === null ? 'Test with a gym video' : `Reading the video, ${Math.round(reading * 100)}%`} disabled={reading !== null} onPress={video} />
      {runs.length > 0 && (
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

function Live({ id, onClose }: { id: ExerciseId; onClose: (result: Result | null, why?: string) => void }) {
  const inset = useSafeAreaInsets();
  const [test] = useState(() => new CameraTest(id));
  const [facing, setFacing] = useState<Facing>('front');
  const [front, setFront] = useState(AppState.currentState === 'active'); // the camera never runs behind another app
  const [view, setView] = useState({ reps: 0, message: test.message });
  const engine = useRef<string[]>([]);
  const [clock] = useState(() => new FrameClock());

  useEffect(() => {
    activateKeepAwakeAsync('camera-test').catch(() => {});
    const sub = AppState.addEventListener('change', (s) => setFront(s === 'active'));
    const timer = setInterval(() => {
      const t = clock.now();
      if (t !== null) test.tick(t);
      setView((v) => (v.reps === test.reps && v.message === test.message ? v : { reps: test.reps, message: test.message }));
    }, 150);
    return () => { sub.remove(); clearInterval(timer); deactivateKeepAwake('camera-test').catch(() => {}); };
  }, [test, clock]);

  const done = () => onClose({ kind: 'live', measured: test.result(), engine: `${facing} camera. ${engine.current.join('; ')}` });
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <PoseView active={front} facing={facing} onProblem={(why) => onClose(null, `The camera stopped. ${why}`)}
        onEngine={(e) => { engine.current.push(e); }}
        onFrame={(landmarks, aspect, t, ms) => { clock.seen(t); test.frame(landmarks, aspect, t, ms); }} />
      <View style={{ position: 'absolute', top: inset.top + 16, left: 16, right: 16, alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: front ? '#FF453A' : '#8E8E93' }} />
          <T color="#FFFFFF">{front ? 'Camera on. Not recording' : 'Camera off'}</T>
        </View>
        <View style={{ backgroundColor: '#000B', paddingHorizontal: 28, paddingVertical: 8, borderRadius: 28, alignItems: 'center' }}>
          <T size="huge" color="#DDF35B">{String(view.reps)}</T>
          <T color="#FFFFFF" live>{view.message ?? 'I can see you'}</T>
        </View>
      </View>
      <View style={{ position: 'absolute', bottom: inset.bottom + 20, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Pill title="Done" onPress={done} />
        <Pill title="Turn camera" onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} />
        <Pill title="Cancel" onPress={() => onClose(null)} />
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
