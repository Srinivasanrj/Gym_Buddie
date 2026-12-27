import { AnyCounter, CAMERA_PHRASES, CameraTest, EXERCISES, FrameClock, judge, KIND_NAMES, KINDS, measureVideo, proven, report, spot, type ExerciseId, type Measured, type Run } from '@coachmate/pose';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LIMITS } from '@coachmate/config';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askCamera, cameraAllowed, PoseView, prepareCamera, type Facing, type PoseViewProps } from '../platform/PoseView';
import { findSoftVoice, mayTalk } from '../platform/voice';
import { WeightCamera } from '../platform/WeightCamera';
import type { Film } from '../platform/clips';
import { readVideo, VIDEO_FPS } from '../platform/video';
import { exercise } from '@coachmate/exercises';
import { ACTIONS, BUDDY, GUIDE_PHRASES, type DayMode, type HomeCommand, type SymptomId } from '@coachmate/rules';
import { Icon } from '../ui/art';
import { Button, Card, Chips, Row, Screen, Sheet, Stepper, T } from '../ui/components';
import { Back } from './Back';
import { TalkConsent } from './TalkConsent';
import { useBuddy } from './useBuddy';
import { useGym } from './useGym';
import { useGuide, type Home } from './useHome';
import { HowTo } from '../ui/HowTo';
import { WeightTest } from './WeightTest';

export const CAN_TEST = __DEV__ || process.env.EXPO_PUBLIC_CAMERA_TEST === '1';
type What = ExerciseId | 'weight' | 'find';
const TESTS: { value: What; label: string }[] = [{ value: 'find', label: 'Which exercise' }, { value: 'squat', label: 'Squats' }, { value: 'pushup', label: 'Push-ups' }, { value: 'curl', label: 'Curls' }, { value: 'press', label: 'Shoulder presses' }, { value: 'lunge', label: 'Lunges' }, { value: 'row', label: 'Rows' }, { value: 'weight', label: 'Reading weights' }];
const NAMES = (sure: boolean) => KINDS.flatMap((k) => (k === 'none' || proven(k) !== sure ? [] : [KIND_NAMES[k]])).join(', ').toLowerCase();
const named = (k: keyof typeof KIND_NAMES) => (proven(k) ? KIND_NAMES[k] : `${KIND_NAMES[k]} (new)`);
// The lines that must come at once, so Sarvam's voice can get them ready. Jokes may take a moment.
export const HOME_PHRASES: string[] = [...GUIDE_PHRASES, ...Array.from({ length: 15 }, (_, i) => String(i + 1))];
export const GYM_PHRASES: string[] = [...new Set([...CAMERA_PHRASES, ...GUIDE_PHRASES])];
export const FIND_PHRASES: string[] = [...Array.from({ length: LIMITS.reps.aim - 1 }, (_, i) => String(i + 1)), ...BUDDY.hello, ...BUDDY.done, ...BUDDY.next];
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

// Names whatever exercise it sees and counts it. The number is always on the screen. At 10 reps it says to rest, and the next set starts by itself.
// first: used as the page the app opens with, where it leads on to the plan.
// guided: a workout that runs on this same page. In a gym workout the camera counts each set. In a short one the voice sets the pace, and the camera does not count.
type Guided = { home: Home | null; mic: boolean; change: (what: 'log' | 'skipped' | 'end') => Promise<string | null>; act: (work: () => Promise<unknown>) => Promise<string | null> };
export function LiveFind({ onClose, first, guided }: { onClose: (why?: string) => void; first?: First & { onUrgent: (symptom: SymptomId | null) => void }; guided?: Guided }) {
  const [all, setAll] = useState(() => new AnyCounter()), [resting, setResting] = useState<number | null>(null), [view, setView] = useState<Count>({ big: '0', unit: 'reps', small: 'Step into view of the camera' }), last = useRef(0), told = useRef(0), moved = useRef(0);
  const buddy = useBuddy(first?.onUrgent ?? (() => {}), (mode) => first?.onQuick(mode)), { tell, tellOne, see, guideOn, guideOff } = buddy;
  const home = guided?.home ?? null, homeId = home?.id ?? null, homeOn = home !== null, [held, setHeld] = useState(false), [failed, setFailed] = useState<string | null>(null);
  const closing = (line: string | null) => { if (!line) return; setHeld(false); tell(homeId ? `${line} It is saved in your history.` : line); };
  const plan = home?.plan != null, [leaving, setLeaving] = useState(false);
  const gym = useGym({ home: plan ? home : null, act: async (work) => closing(await guided!.act(work)), held: held || leaving, tell, onUnwell: () => first?.onHurt(), onJoke: () => tellOne('rest') });
  const change = async (what: 'log' | 'skipped' | 'end') => {
    try {
      const line = await guided!.change(what);
      setFailed(null); closing(line);
    } catch (e) { console.error(e); setHeld(true); setFailed(`That was not saved. ${e instanceof Error ? e.message : ''}`); }
  };
  const command = (c: HomeCommand) => {
    if (c === 'hurt') { first?.onHurt(); return null; }
    if (c === 'pause') { setHeld(true); return 'Okay, we pause. Say continue when you are ready.'; }
    if (c === 'resume') { setHeld(false); return 'Good. Here we go.'; }
    setHeld(false); void change(c === 'skip' ? 'skipped' : 'end');
    return c === 'skip' ? 'No problem. On to the next one.' : null;
  };
  const latest = useRef({ command, own: gym.own, mic: guided?.mic ?? false });
  useEffect(() => { latest.current = { command, own: gym.own, mic: guided?.mic ?? false }; });
  useEffect(() => { if (!homeOn) return; void guideOn(homeId, (c) => latest.current.command(c), (text) => latest.current.own(text), latest.current.mic); return guideOff; }, [homeOn, homeId, guideOn, guideOff]);
  const guide = useGuide(plan ? gym.timed : home, held || leaving || buddy.waiting, (text) => tell(text, { show: false }), () => { if (plan) gym.saveTimed(gym.timed!.items.find((i) => i.exerciseId === gym.exerciseId)?.repMin ?? 0); else void change('log'); });
  const set = guide ?? (gym.active ? { ...gym.view, exerciseId: gym.exerciseId, steps: exercise(gym.exerciseId).steps, getReady: false } : null);
  const doing = set ? `${plan ? 'a gym workout' : 'a guided home workout'}. ${set.small}. ${held ? 'Paused' : `${set.unit}: ${set.big}`}` : null;
  useEffect(() => { if (doing) see('busy', doing); }, [doing, see]);
  useEffect(() => {
    if (homeOn) return;
    const show = (): Count => {
      const { eyes, now } = all, maybe = eyes.maybe && eyes.maybe !== 'none' ? `Maybe: ${named(eyes.maybe)}` : null;
      const away = Date.now() - last.current > 1000 ? 'Step into view of the camera' : null;
      if (now) return { ...(now.reps === null ? { big: String(Math.round(now.to - now.from)), unit: 'seconds' } : reps(now.reps)), small: away ?? named(now.kind) };
      const count = eyes.maybe && eyes.maybe !== 'none' ? all.reps(eyes.maybe) : 0;
      return { ...reps(count), small: away ?? (count ? maybe : null) ?? all.hint ?? maybe ?? (eyes.kind ? 'Start an exercise' : 'Looking for you…') };
    };
    if (resting !== null) {
      see('rest', `resting after a set of ${AIM} reps`);
      const wait = setInterval(() => {
        const left = Math.ceil((resting - Date.now()) / 1000);
        if (left > 0) return setView((v) => { const small = `Take rest ${clockTime(left)}`; return v.small === small ? v : { ...v, small }; });
        setAll(new AnyCounter()); setView({ ...reps(0), small: 'Next set. Start when you are ready' }); setResting(null); told.current = 0; tellOne('next');
      }, 200);
      return () => clearInterval(wait);
    }
    const timer = setInterval(() => {
      const next = show(), n = Number(next.big), counts = next.unit !== 'seconds';
      if (counts && n >= AIM) { setResting(Date.now() + LIMITS.cameraRest * 1000); setView({ ...reps(AIM), small: `Take rest ${clockTime(LIMITS.cameraRest)}` }); tellOne('done'); return; }
      if (counts && n > told.current) { told.current = n; moved.current = Date.now(); tell(next.big, { show: false }); }
      const gone = Date.now() - last.current > 1000, busy = !gone && (Date.now() - moved.current < MOVING || (!counts && n > 0));
      see(busy ? 'busy' : gone ? 'away' : told.current ? 'paused' : 'idle', gone ? 'nobody is in view' : told.current || n ? `${next.small}, ${next.big} ${next.unit} so far` : 'no exercise started yet');
      setView((v) => (v.big === next.big && v.unit === next.unit && v.small === next.small ? v : next));
    }, 100);
    return () => clearInterval(timer);
  }, [all, resting, homeOn, tell, tellOne, see]);
  const again = () => { told.current = 0; setAll(new AnyCounter()); setView({ ...reps(0), small: 'Start when you are ready' }); setResting(null); tellOne('next'); };
  const shown = set ? { big: set.big, unit: held ? 'Paused' : set.unit, small: failed ?? set.small } : view;
  // A timed exercise that is ended early counts for the seconds that were done.
  const finish = () => { if (!guide) return gym.done(); const all = gym.timed!.items.find((i) => i.exerciseId === guide.exerciseId)!.repMin; gym.saveTimed(guide.unit === 'seconds left' ? all - Number(guide.big) : guide.big === 'Done' ? all : 0); };
  const controls: HomeControls | undefined = set ? {
    exerciseId: set.exerciseId, held, steps: set.steps, getReady: set.getReady, tip: plan ? gym.tip : null, note: failed || held ? null : plan ? gym.note ?? gym.problem : null,
    onHold: () => { setFailed(null); setHeld(!held); }, onSkip: () => { setHeld(false); void change('skipped'); }, onHear: (yes) => buddy.hear(yes, homeId), onHow: () => tell(set.steps.join(' ')),
    onEnd: () => { if (plan) setLeaving(true); else void change('end'); }, mayHear: guided?.mic ?? false,
    gym: plan ? { resting: gym.resting, reps: gym.reps, timed: !!guide, onDone: guide?.getReady ? null : finish, onRest: () => { void gym.goOn(); }, onFix: () => { void gym.fix(); }, weight: gym.weight, film: gym.film, filming: gym.filming, askFilm: gym.askFilm, scan: gym.scanning ? { onRead: gym.onRead, onStop: gym.stopScan } : null } : null,
  } : undefined;
  const sheet = leaving && plan ? (
    <>
      <T size="title">End this workout?</T>
      <T>The sets you did are saved.</T>
      <Button big kind="primary" title="Keep going" onPress={() => setLeaving(false)} />
      <Button title="End workout" onPress={() => { setLeaving(false); void change('end'); }} />
      <Button title="Leave, and carry on later" onPress={() => first?.onPlan()} />
    </>
  ) : gym.sheet;
  return <Stage {...shown} first={first} buddy={buddy} home={controls} sheet={sheet} onNext={resting !== null ? again : undefined} onProblem={(why) => onClose(`The camera stopped. ${why}`)} onDone={() => onClose()}
    onFrame={(landmarks, aspect, t, ms, people) => { last.current = Date.now(); if (plan) gym.frame(landmarks, aspect, t, ms, people); else if (resting === null && !homeOn) all.frame(landmarks, aspect, t); }} />;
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
const AIM = LIMITS.reps.aim, MOVING = 7000; // milliseconds after a rep in which the set is still going
type Buddy = ReturnType<typeof useBuddy>;
type First = { blind?: boolean; plan: string; onPlan: () => void; onHurt: () => void; onAgreed: () => void; onQuick: (mode: DayMode) => void; start?: { title: string; onPress: () => void } | null; onSummary?: (() => void) | null };
const reps = (n: number) => ({ big: String(n), unit: n === 1 ? 'rep' : 'reps' });
const clockTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
type StageProps = Pick<PoseViewProps, 'onFrame' | 'onEngine' | 'onProblem'> & Count & { onDone: () => void; onCancel?: () => void; onNext?: () => void; onFacing?: (f: Facing) => void; buddy?: Buddy; first?: First; home?: HomeControls; sheet?: ReactNode };
type HomeControls = { exerciseId: string; held: boolean; steps: readonly string[]; getReady: boolean; tip: string | null; note: string | null; mayHear: boolean; onHold: () => void; onSkip: () => void; onEnd: () => void; onHear: (yes: boolean) => void; onHow: () => void; gym: GymControls | null };
type GymControls = { resting: boolean; reps: number; timed: boolean; onDone: (() => void) | null; onRest: () => void; onFix: () => void; weight: { text: string; less: () => void; more: () => void; read: (() => void) | null } | null; film: Film | null; filming: boolean; askFilm: (() => void) | null; scan: { onRead: Parameters<typeof WeightCamera>[0]['onRead']; onStop: () => void } | null };
function Stage({ first, buddy, home, sheet, big, unit, small, onDone, onCancel, onNext, onFacing, ...camera }: StageProps) {
  const inset = useSafeAreaInsets();
  const [facing, setFacing] = useState<Facing>('front');
  const [front, setFront] = useState(AppState.currentState === 'active'); // the camera never runs behind another app
  useEffect(() => {
    activateKeepAwakeAsync('camera-test').catch(() => {});
    const sub = AppState.addEventListener('change', (s) => setFront(s === 'active'));
    return () => { sub.remove(); deactivateKeepAwake('camera-test').catch(() => {}); };
  }, []);
  // The voice is on from the start. Only a browser keeps it waiting, until the page has been touched once.
  const [silent, setSilent] = useState(() => !mayTalk()), hello = buddy?.hello, greets = useRef(!home); // no greeting in the middle of a workout
  useEffect(findSoftVoice, []);
  useEffect(() => {
    if (!hello) return;
    if (!silent) { if (!greets.current) return; const soon = setTimeout(hello, 400); return () => clearTimeout(soon); } // by then it is known whose voice it is
    const heard = () => setSilent(false);
    window.addEventListener('pointerup', heard); window.addEventListener('keyup', heard);
    return () => { window.removeEventListener('pointerup', heard); window.removeEventListener('keyup', heard); };
  }, [silent, hello]);
  const [asking, setAsking] = useState(false), working = !!home, gym = home?.gym ?? null;
  const agreed = useCallback((yes: boolean) => { setAsking(false); if (!yes) return; first?.onAgreed(); if (working) buddy?.hear(true, null); else void buddy?.talk(); }, [buddy?.talk, buddy?.hear, working]); // eslint-disable-line react-hooks/exhaustive-deps -- the functions in buddy never change
  const blind = first?.blind ?? false, counts = blind && gym && !gym.timed && !gym.resting; // blind: no camera, so the user counts
  const said = buddy?.said, mine = !buddy ? null : buddy.words || buddy.thinking || said?.asked, theirs = buddy?.thinking || buddy?.words ? null : said;
  const turn = () => { const next = facing === 'front' ? 'back' : 'front'; setFacing(next); onFacing?.(next); };
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {gym?.scan ? <WeightCamera active={front && !sheet} facing={facing} onReady={() => {}} onRead={gym.scan.onRead} onProblem={gym.scan.onStop} /> : !blind && <PoseView active={front} facing={facing} film={gym?.film} {...camera} />}
      <View style={{ position: 'absolute', top: inset.top + 16, left: 16, right: 16, alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: front && !blind ? '#FF453A' : '#8E8E93' }} />
          <T color="#FFFFFF">{!front || blind ? 'Camera off' : gym?.filming ? 'Recording. Stays on this device' : 'Camera on. Not recording'}</T>
        </View>
        <View style={{ backgroundColor: '#000B', paddingHorizontal: 28, paddingVertical: 8, borderRadius: 28, alignItems: 'center' }}>
          <T size="huge" color="#DDF35B" style={{ fontSize: !home || big.length < 2 ? 112 : big.length < 3 ? 92 : 68, lineHeight: 124 }}>{big}</T>
          <T size="heading" color="#DDF35B">{unit}</T>
          <T color="#FFFFFF" live style={{ textAlign: 'center' }}>{small}</T>
          {counts ? <T bold color="#FFFFFF" style={{ textAlign: 'center' }}>Do your set, then tap Count myself.</T> : home?.note && <T bold color="#FFFFFF" live style={{ textAlign: 'center' }}>{home.note}</T>}
        </View>
        {gym?.weight && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#000B', padding: 4, borderRadius: 26 }}>
            <Round sign="−" label="Less weight" onPress={gym.weight.less} />
            <T bold color="#FFFFFF" style={{ minWidth: 72, textAlign: 'center' }}>{gym.weight.text}</T>
            <Round sign="+" label="More weight" onPress={gym.weight.more} />
            {gym.weight.read && <Pressable accessibilityRole="button" onPress={gym.weight.read} style={{ height: 44, justifyContent: 'center', paddingHorizontal: 12 }}><T size="small" color="#DDF35B">Read it</T></Pressable>}
          </View>
        )}
      </View>
      <View style={{ position: 'absolute', bottom: inset.bottom + 20, left: 16, right: 16, gap: 12 }}>
      {silent && buddy?.on && <View style={{ backgroundColor: '#DDF35B', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 24, alignSelf: 'center' }}><T bold color="#1C1C1E" style={{ textAlign: 'center' }}>Tap anywhere once, so your browser lets me talk</T></View>}
      {buddy?.hears && <View style={{ alignSelf: 'center', backgroundColor: '#B3A1FF', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16 }}><T size="small" color="#1C1C1E">{buddy.waiting ? 'Listening to you…' : 'Mic on. Talk to me any time'}</T></View>}
      {!silent && (mine || theirs) && (
        <View style={{ gap: 8, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
          {mine && <View style={{ alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: '#DDF35B', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 22 }}><T color="#1C1C1E">{mine}</T></View>}
          {theirs && (
            <View style={{ alignSelf: 'flex-start', maxWidth: '86%', backgroundColor: '#2A2A2E', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 22, gap: 4 }}>
              <T color="#FFFFFF" live>{theirs.text}</T>
              {theirs.by === 'ai' && <T size="small" color="#C9C9CF">AI reply</T>}
            </View>
          )}
          {theirs?.offer && first && <View style={{ alignSelf: 'flex-start' }}><Button kind="primary" title={ACTIONS[theirs.offer][0].label} onPress={() => { greets.current = false; first.onQuick(theirs.offer!); }} /></View>}
          {buddy?.thinking && <View style={{ alignSelf: 'flex-start', backgroundColor: '#000B', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 }}><T size="small" color="#FFFFFF" live>Thinking…</T></View>}
        </View>
      )}
      {home && home.getReady && !said?.asked && (
        <View style={{ backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, gap: 4 }}>
          {home.steps.map((step, i) => <T key={step} color="#FFFFFF">{i + 1}. {step}</T>)}
          <T size="small" color="#C9C9CF">I set the pace. The camera does not check this {gym ? 'exercise' : 'workout'}. Go slower if you need to.</T>
        </View>
      )}
      {home?.tip && !blind && !said?.asked && <View style={{ backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 }}><T size="small" color="#FFFFFF" style={{ textAlign: 'center' }}>{home.tip}</T></View>}
      {first && !home && big === '0' && !said?.asked && (
        <View style={{ backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, gap: 4 }}>
          <T size="small" color="#FFFFFF" style={{ textAlign: 'center' }}>For adults. Stop if you feel pain or unwell. No picture leaves this device. Make sure nobody else is in view.</T>
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: first ? 'center' : 'space-between' }}>
        {gym?.scan ? <Pill title="I’ll set it myself" onPress={gym.scan.onStop} /> : gym?.resting ? <><Pill title="Next set" onPress={gym.onRest} /><Pill title="Fix last set" onPress={gym.onFix} /></> : gym?.onDone && <Pill title={gym.reps || gym.timed ? 'Set done' : 'Count myself'} onPress={gym.onDone} />}
        {home && <>{(!gym || home.held || gym.timed) && <Pill title={home.held ? 'Carry on' : 'Pause'} onPress={home.onHold} />}<Pill title="Skip" onPress={home.onSkip} /><Pill title="End workout" onPress={home.onEnd} /></>}
        {gym?.askFilm && !blind && <Pill title="Film it" onPress={gym.askFilm} />}
        {home && buddy?.canTalk && <Pill title={buddy.hears ? 'Mic off' : 'Mic on'} onPress={() => { if (buddy.hears || home.mayHear) home.onHear(!buddy.hears); else setAsking(true); }} />}
        {!home && first?.start && <Pill title={first.start.title} onPress={first.start.onPress} />}
        {!home && first?.onSummary && <Pill title="Workout summary" onPress={first.onSummary} />}
        {home ? null : first ? <Pill title={first.plan} onPress={first.onPlan} /> : <Pill title="Done" onPress={onDone} />}
        {!blind && (!home || (gym && !gym.reps && !gym.resting)) && <Pill title="Turn camera" onPress={turn} />}
        {onNext && <Pill title="Next set" onPress={onNext} />}
        {onCancel && <Pill title="Cancel" onPress={onCancel} />}
        {first && !home && buddy?.canTalk && <Pill title={buddy.talking ? 'Mic off' : 'Talk'} onPress={() => { if (buddy.talking) buddy.stopTalking(); else setAsking(true); }} />}
        {first && <Pill title="Something hurts" onPress={first.onHurt} />}
      </View>
      </View>
      {buddy && (
        <Pressable accessibilityRole="switch" accessibilityLabel="Voice" accessibilityState={{ checked: buddy.on }} onPress={() => buddy.turn(!buddy.on)}
          style={({ pressed }) => ({ position: 'absolute', top: inset.top + 12, right: 12, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: buddy.on ? '#FFFFFF' : '#000B', opacity: pressed ? 0.7 : 1 })}>
          <Icon name={buddy.on ? 'soundOn' : 'soundOff'} color={buddy.on ? '#1C1C1E' : '#FFFFFF'} />
        </Pressable>
      )}
      {home && <View style={{ position: 'absolute', top: inset.top + 68, right: 12 }}><Pressable accessibilityRole="button" accessibilityLabel="How to do it" onPress={home.onHow}><HowTo key={home.exerciseId} exerciseId={home.exerciseId} size={84} /></Pressable></View>}
      {sheet && <Sheet>{sheet}</Sheet>}
      {asking && <TalkConsent onDone={agreed} />}
    </View>
  );
}

function Round({ sign, label, onPress }: { sign: string; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', opacity: pressed ? 0.7 : 1 })}><T size="heading" color="#1C1C1E">{sign}</T></Pressable>;
}

function Pill({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: '#FFFFFF', opacity: pressed ? 0.7 : 1 })}>
      <T bold color="#1C1C1E">{title}</T>
    </Pressable>
  );
}
