import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SetRecord } from './coach.ts';
import { DemoStage } from './DemoStage.tsx';
import type { Landmark, Profile } from './engine.ts';
import { PoseStage } from './PoseStage';
import { ReportSheet } from './ReportSheet.tsx';
import { SETUP_REPS } from './setup.ts';
import type { Settings } from './storage.ts';
import { Button, C } from './ui.tsx';
import { hush, speak } from './voice.ts';
import { Workout } from './workout.ts';

type Props = { settings: Settings; demo: boolean; profile?: Profile; setup: boolean; onProfile: (profile: Profile) => void; onCorrect: (set: SetRecord) => void; onSet: (set: SetRecord) => void; onEnd: (problem?: string) => void };

const seconds = () => Date.now() / 1000;

export function WorkoutScreen({ settings, demo, profile, setup, onProfile, onCorrect, onSet, onEnd }: Props) {
  const inset = useSafeAreaInsets();
  const { width, height: tall } = useWindowDimensions();
  const wide = width > tall; // sideways, keep the bar slim so it does not cover someone on the floor
  const [workout] = useState(() => new Workout({
    exercise: settings.exercise, goal: settings.goal, rest: settings.rest,
    say: (text, important) => { if (settings.voice) speak(text, important); },
    // The first workout for an exercise includes personal setup. The demo person has nothing to learn.
    setup: !demo && (setup || !profile), profile: demo || setup ? undefined : profile, onProfile, onCorrect,
    onSet: (set) => { if (!demo) onSet(set); }, // demo reps are not yours, so they are not saved
  }, seconds()));
  const [view, setView] = useState(workout.view);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [foreground, setForeground] = useState(true);
  const [reporting, setReporting] = useState(false);
  const [started, setStarted] = useState(demo);
  const startedRef = useRef(demo);
  const [height] = useState(() => new Animated.Value(0));

  const refresh = () => {
    setView(workout.view); // the same object until something changes, so most frames do not re-render
    height.setValue(workout.progress);
  };
  const onReady = () => { startedRef.current = true; setStarted(true); };
  const onFrame = (landmarks: Landmark[], aspect: number) => { if (!startedRef.current) onReady(); workout.frame(landmarks, aspect, seconds()); refresh(); };

  const ended = useRef(false);
  const end = (problem?: string) => {
    if (ended.current) return;
    ended.current = true;
    workout.finishSet(seconds());
    hush();
    onEnd(problem);
  };
  const endRef = useRef(end);
  useLayoutEffect(() => { endRef.current = end; });

  useEffect(() => {
    // Some browsers refuse to keep the screen on; the workout goes on regardless.
    activateKeepAwakeAsync('workout').catch(() => {});
    const timer = setInterval(() => { if (startedRef.current && !ended.current) { workout.tick(seconds()); refresh(); } }, 200);
    const app = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    const back = BackHandler.addEventListener('hardwareBackPress', () => { endRef.current(); return true; });
    return () => { clearInterval(timer); app.remove(); back.remove(); hush(); deactivateKeepAwake('workout').catch(() => {}); };
    // One timer for the whole workout: `workout` never changes and `refresh` only uses stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goal = view.phase === 'setup' ? SETUP_REPS : settings.goal;
  const color = view.tone === 'bad' ? C.bad : view.ready ? C.good : C.dim;
  const cueColor = view.tone === 'plain' ? C.text : view.tone === 'good' ? C.good : C.bad;
  return (
    <View style={{ flex: 1, backgroundColor: '#0c0f11' }}>
      {demo
        ? <DemoStage exercise={settings.exercise} color={color} onFrame={onFrame} />
        : <PoseStage active={foreground} facing={facing} color={color} onReady={onReady} onFrame={onFrame} onProblem={(m) => endRef.current(m)} />}

      {!started && <View pointerEvents="none" style={w.starting}><Text style={w.goal}>Starting the camera…</Text></View>}

      {view.phase !== 'check' && <View pointerEvents="none" style={[w.count, { top: inset.top + 8, left: inset.left + 20 }]}>
        <Text style={w.reps} accessibilityLabel={`${view.reps} of ${goal} reps`}>{view.reps}</Text>
        <Text style={w.goal}>of {goal}</Text>
      </View>}

      <View pointerEvents="none" style={[w.depth, { right: inset.right + 16 }]}>
        <Animated.View style={[w.depthFill, { height: height.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), backgroundColor: color === C.bad ? C.bad : C.go }]} />
      </View>

      <View style={[w.bottom, wide && w.bottomWide, { paddingBottom: inset.bottom + (wide ? 6 : 12), paddingLeft: inset.left + 20, paddingRight: inset.right + 20 }]}>
        <Text accessibilityLiveRegion="polite" style={[w.cue, wide && w.cueWide, { color: cueColor }]}>{view.cue}</Text>
        <View style={w.buttons}>
          {view.phase === 'train'
            ? <Button title="Finish set" onPress={() => { workout.finishSet(seconds()); refresh(); }} />
            : <Button title={view.phase === 'check' ? 'Skip check' : 'Skip setup'} onPress={() => { workout.skip(seconds()); refresh(); }} />}
          {!demo && view.phase === 'train' && view.lastSet && view.reps === 0 && <Button title="That was wrong" onPress={() => setReporting(true)} />}
          {!demo && <Button title="Switch camera" onPress={() => { setFacing(facing === 'front' ? 'back' : 'front'); workout.recheck(seconds()); refresh(); }} />}
          <Button title="End" onPress={() => end()} />
        </View>
      </View>
      {reporting && view.lastSet && <ReportSheet set={view.lastSet} onClose={() => setReporting(false)} onReport={(what) => { workout.report(what, seconds()); setReporting(false); refresh(); }} />}
    </View>
  );
}

const shadow = { textShadowColor: '#000c', textShadowRadius: 12, textShadowOffset: { width: 0, height: 2 } };
const w = StyleSheet.create({
  count: { position: 'absolute', flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  reps: { color: C.text, fontSize: 128, lineHeight: 136, fontWeight: '800', fontVariant: ['tabular-nums'], ...shadow },
  goal: { color: C.text, fontSize: 24, fontWeight: '600', ...shadow },
  starting: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  depth: { position: 'absolute', top: '22%', bottom: '34%', width: 14, borderRadius: 7, backgroundColor: '#0009', overflow: 'hidden' },
  depthFill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 14, gap: 12, backgroundColor: '#0c0f11e6' },
  cue: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  bottomWide: { flexDirection: 'row', alignItems: 'center', paddingTop: 6, backgroundColor: '#0c0f1199' },
  cueWide: { flex: 1, fontSize: 22, lineHeight: 26 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
