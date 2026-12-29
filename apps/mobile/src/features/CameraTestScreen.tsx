import { CAMERA_PHRASES, CameraTest, EXERCISES, FORM_PHRASES, FrameClock, LIVE, LiveSession, type LiveEvent, type LiveSet, judge, KIND_NAMES, KINDS, measureVideo, proven, report, spot, type ExerciseId, type Measured, type Run } from '@coachmate/pose';
import { LIMITS } from '@coachmate/config';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Share } from 'react-native';
import { askCamera, cameraAllowed, prepareCamera, type Facing } from '../platform/PoseView';
import { readVideo, VIDEO_FPS } from '../platform/video';
import { exercise, fromCamera, type Pattern } from '@coachmate/exercises';
import { answerToOffer, buddyOf, planAsked, GUIDE_PHRASES, REST_LINES, type Persona, type BuddyLine, type HomeCommand, type SymptomId } from '@coachmate/rules';
import { Button, Card, Chips, Row, Screen, Stepper, T } from '../ui/components';
import { Back } from './Back';
import { useBuddy } from './useBuddy';
import { CUE_AFTER, useGym } from './useGym';
import { homeStep, useGuide, type Home } from './useHome';
import { useFollow } from './useFollow';
import { useFilm } from './useFilm';
import { useRest } from './useRest';
import { useMusic } from './useMusic';
import { useApp } from '../state';
import { clock as clockTime } from '../ui/format';
import { Stage, type Count, type First, type HomeControls } from './Stage';
import { WeightTest } from './WeightTest';

export const CAN_TEST = __DEV__ || process.env.EXPO_PUBLIC_CAMERA_TEST === '1';
type What = ExerciseId | 'weight' | 'find';
const TESTS: { value: What; label: string }[] = [{ value: 'find', label: 'Which exercise' }, { value: 'squat', label: 'Squats' }, { value: 'pushup', label: 'Push-ups' }, { value: 'curl', label: 'Curls' }, { value: 'press', label: 'Shoulder presses' }, { value: 'lunge', label: 'Lunges' }, { value: 'row', label: 'Rows' }, { value: 'weight', label: 'Reading weights' }];
const NAMES = (sure: boolean) => KINDS.flatMap((k) => (k === 'none' || proven(k) !== sure ? [] : [KIND_NAMES[k]])).join(', ').toLowerCase();
const named = (k: keyof typeof KIND_NAMES) => (proven(k) ? KIND_NAMES[k] : `${KIND_NAMES[k]} (new)`);
// The lines that must come at once, so Sarvam's voice can get them ready. Jokes may take a moment.
export const HOME_PHRASES: string[] = [...GUIDE_PHRASES, ...Array.from({ length: 15 }, (_, i) => String(i + 1))];
export const GYM_PHRASES: string[] = [...new Set([...CAMERA_PHRASES, ...FORM_PHRASES, ...GUIDE_PHRASES])];
const findPhrases = (persona: Persona | null): string[] => [...Array.from({ length: 20 }, (_, i) => String(i + 1)), ...(['hello', 'push', 'last', 'won', 'next'] as const).flatMap((kind) => buddyOf(kind, persona)), ...FORM_PHRASES];
export const FIND_PHRASES = { none: findPhrases(null), bestie: findPhrases('bestie'), bro: findPhrases('bro') };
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

// Names whatever exercise it sees and counts it, set after set, until the user is finished.
// first: used as the page the app opens with, where it leads on to the plan.
// guided: a workout that runs on this same page. In a gym workout the camera counts each set. In a short one the voice sets the pace, and the camera does not count.
type Guided = { home: Home | null; mic: boolean; change: (what: 'log' | 'skipped' | 'end') => Promise<string | null>; act: (work: () => Promise<unknown>) => Promise<string | null> };
export function LiveFind({ onClose, first, guided }: { onClose: (why?: string) => void; first?: First & { onUrgent: (symptom: SymptomId | null) => void }; guided?: Guided }) {
  const [live] = useState(() => new LiveSession()), [sets, setSets] = useState<LiveSet[]>([]), [view, setView] = useState<Count>({ big: '', unit: '', small: 'Opening my eyes…' }), last = useRef(0), at = useRef<number | null>(null), offered = useRef(false), awake = useRef(false);
  const asks = useRef<(text: string) => string | null>(() => null);
  const buddy = useBuddy(first?.onUrgent ?? (() => {}), (mode) => first?.onQuick(mode), (text) => asks.current(text)), { tell, tellOne, see, guideOn, guideOff } = buddy;
  const home = guided?.home ?? null, homeId = home?.id ?? null, homeOn = home !== null, [held, setHeld] = useState(false), [failed, setFailed] = useState<string | null>(null);
  const closing = (line: string | null) => { if (!line) return; setHeld(false); tell(homeId ? `${line} It is saved in your history.` : line); };
  const plan = home?.plan != null, [leaving, setLeaving] = useState(false);
  const [between, setBetween] = useState(false); // a rest sheet or a social app is open, so the rest waits
  const gym = useGym({ home: plan ? home : null, act: async (work) => closing(await guided!.act(work)), held: held || leaving || between, tell, onUnwell: () => first?.onHurt(), onJoke: () => tellOne('rest') });
  const change = async (what: 'log' | 'skipped' | 'end') => {
    try {
      const line = await guided!.change(what);
      setFailed(null); closing(line);
    } catch (e) { console.error(e); setHeld(true); setFailed(`That was not saved. ${e instanceof Error ? e.message : ''}`); }
  };
  const trusting = useRef(() => {}); // the user says to carry on, though no movement was seen
  const command = (c: HomeCommand) => {
    if (c === 'hurt') { first?.onHurt(); return null; }
    if (c === 'pause') { setHeld(true); return 'Okay, we pause. Say continue when you are ready.'; }
    if (c === 'resume') { if (!held) trusting.current(); setHeld(false); return 'Good. Here we go.'; }
    setHeld(false); void change(c === 'skip' ? 'skipped' : 'end');
    return c === 'skip' ? 'No problem. On to the next one.' : null;
  };
  const latest = useRef({ command, own: gym.own, mic: guided?.mic ?? false });
  useEffect(() => { latest.current = { command, own: gym.own, mic: guided?.mic ?? false }; });
  useEffect(() => { if (!homeOn) return; void guideOn(homeId, (c) => latest.current.command(c), (text) => latest.current.own(text), latest.current.mic); return guideOff; }, [homeOn, homeId, guideOn, guideOff]);
  // The best rep of every set, for a reel.
  const clips = useFilm(first !== undefined && !plan), filmed = () => {
    const step = home && homeStep(home), item = step ? home.items[step.index] : null, keep = clips.cutLed();
    if (homeId && item) keep?.({ sessionId: homeId, itemId: item.id, setNo: step!.setNumber, exerciseId: item.exerciseId });
  };
  // It counts with the user, not without them.
  const { waiting: idle, frame: watch, follow, trust } = useFollow(homeOn ? homeId ?? 'free' : null, tell);
  useEffect(() => { trusting.current = trust; });
  const guide = useGuide(plan ? gym.timed : home, held || leaving || buddy.waiting || clips.asking || idle !== null, (text) => tell(text, { show: false }), () => { if (plan) gym.saveTimed(gym.timed!.items.find((i) => i.exerciseId === gym.exerciseId)?.repMin ?? 0); else { filmed(); void change('log'); } });
  useEffect(() => { follow(guide, held || leaving || buddy.waiting || clips.asking); });
  const set = guide ?? (gym.active ? { ...gym.view, exerciseId: gym.exerciseId, steps: exercise(gym.exerciseId).steps, getReady: false } : null);
  const doing = set ? `${plan ? 'a gym workout' : 'a guided home workout'}. ${set.small}. ${held ? 'Paused' : idle ? 'Waiting for them to start moving' : `${set.unit}: ${set.big}`}` : null;
  useEffect(() => { if (doing) see('busy', doing); }, [doing, see]);
  // Without a plan: it follows whatever the user does, for as long as they like.
  const push = first?.mayPush ?? false;
  useEffect(() => { live.allowPush(push); }, [live, push]);
  // Between two sets: water, and a social app when the user asks.
  // One arm lifted to drink is not a new set yet, so the rest stays until a few reps are done.
  const resting = sets.length > 0 && (view.unit === 'Rest' || (/^reps?$/.test(view.unit) && Number(view.big) < LIVE.least));
  const { repo } = useApp(), restOf = !first ? null : plan ? (gym.resting ? `gym-${gym.view.small}` : null) : !homeOn && resting ? `set-${sets.length}` : null, micWas = useRef(false);
  const rest = useRest({
    rest: restOf, quiet: buddy.waiting || buddy.thinking !== null, waterAfter: plan ? 5 : 45, tell,
    onAway: () => { micWas.current = homeOn && buddy.hears; if (homeOn) buddy.hear(false, homeId); else if (buddy.talking) buddy.stopTalking(); },
    onBack: () => { offered.current = true; if (micWas.current) buddy.hear(true, homeId); },
  }), { heard, busy: restBusy, away } = rest;
  // Music is looked for from the start, and all through the workout.
  const begun = set ? !plan || !!guide || gym.reps > 0 : view.big !== '', music = useMusic({ active: first !== undefined && !away, moment: restOf !== null ? 'rest' : begun ? 'set' : 'start', calm: () => !buddy.waiting && buddy.calm(), tell, clip: buddy.clip, playing: buddy.playing, ears: buddy.hears, own: buddy.own, covered: leaving || clips.asking || !!first?.planSheet || gym.sheet !== null || restBusy }), { heard: songHeard, order } = music;
  if (between !== (restBusy || music.busy)) setBetween(restBusy || music.busy);
  // "Plan a workout for me": it is made here, and then starts like the short home workout.
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const plans = (text: string): string | null => {
    const ready = homeOn ? null : first?.made, answer = ready && answerToOffer(text);
    if (answer === 'yes') { ready!.onPress(); return ''; }
    if (!first?.onPlan || !planAsked(text)) return null;
    if (homeOn) return 'We are in the middle of a workout. Finish this one, then I plan the next.';
    const since = Date.now();
    first.onPlan(text).then((got) => { if (got) setTimeout(() => { if (!alive.current) return; if ('symptom' in got) first.onUrgent(got.symptom); else tell(got.say, { asked: text }); }, Math.max(0, 2500 - (Date.now() - since))); }, (e) => { console.error(e); if (alive.current) tell('I could not plan that. Ask me once more.'); });
    return first.planAsks ? 'One short health question first. Then I plan your workout.' : 'On it. I am planning your workout.';
  };
  useEffect(() => { asks.current = first ? (text) => plans(text) ?? order(text) ?? heard(text) ?? songHeard(text) : () => null; });
  const follows = first !== undefined;
  useEffect(() => { if (follows) repo.autoRest().then((yes) => live.restAfter(yes ? LIMITS.reps.aim : null, LIMITS.rest.hold), console.error); }, [repo, live, follows]);
  const strained = useRef(false); // rest was already offered in this set
  const handle = (events: LiveEvent[]) => {
    const cued = events.some((e) => e.type === 'cue');
    for (const e of events) {
      if (e.type === 'count') { strained.current = false; tell(String(e.n), { show: false }); }
      else if (e.type === 'hold') { if (Date.now() - last.current < 1000) { strained.current = true; tell(REST_LINES.hold); } }
      else if (e.type === 'cue') setTimeout(() => { if (live.view.state === 'set') tell(e.text); }, CUE_AFTER);
      else if (e.type === 'push') { if (!cued) setTimeout(() => { if (live.view.state === 'set') tellOne(PUSH[e.step]); }, CUE_AFTER); }
      else {
        const { set } = e, mine = live.sets.length;
        setSets((all) => [...all, set]); offered.current = false;
        first?.onSet(set, clips.cut(set.marks));
        if (strained.current) strained.current = false; // take rest has just been said
        else if (!set.held && set.amount === LIMITS.reps.aim) tell(REST_LINES.ten);
        else tellOne('done', undefined, set.held ? '' : `${set.amount} reps. `);
        // Only an idea, and only to someone who may train normally.
        const kinds = live.sets.slice(-3).map((x) => IDEAS[exercise(fromCamera(x.kind) ?? 'plank').pattern]), idea = kinds[0];
        if (push && first?.mayAdvise && mine % 3 === 0 && idea && kinds.every((k) => k === idea)) setTimeout(() => { if (live.view.state === 'rest' && live.sets.length === mine) tellOne(idea); }, 9000);
      }
    }
  };
  const newest = useRef(handle);
  useEffect(() => { newest.current = handle; });
  useEffect(() => {
    if (homeOn || away) return;
    const timer = setInterval(() => {
      const quiet = Date.now() - last.current, gone = quiet > 1000;
      if (gone && at.current !== null) newest.current(live.tick(at.current + quiet / 1000));
      const v = live.view, name = v.kind && (v.sure ? KIND_NAMES[v.kind] : `Maybe: ${KIND_NAMES[v.kind]}`), before = live.sets.at(-1);
      const next: Count = v.state === 'set' ? { big: String(v.amount), unit: v.held ? 'seconds' : v.amount === 1 ? 'rep' : 'reps', small: gone ? 'Step into view' : name ?? 'Counting' }
        : v.state === 'rest' ? { big: clockTime(Math.ceil(Math.max(0, LIMITS.cameraRest - v.rest))), unit: 'Rest', small: `${KIND_NAMES[before!.kind]}, ${before!.amount} ${before!.held ? 'seconds' : 'reps'}` }
          : { big: '', unit: '', small: !awake.current ? 'Opening my eyes…' : gone ? 'Step into view' : v.hint ?? name ?? 'Start any exercise' };
      if (v.state === 'rest' && v.rest >= LIMITS.cameraRest && !offered.current) { offered.current = true; tellOne('next'); }
      see(v.state === 'set' ? 'busy' : v.state === 'rest' ? 'rest' : gone ? 'away' : 'idle', v.state === 'set' ? `${next.small}, ${next.big} ${next.unit} so far` : v.state === 'rest' ? `resting after ${next.small}` : gone ? 'nobody is in view' : 'no exercise started yet');
      setView((w) => (w.big === next.big && w.unit === next.unit && w.small === next.small ? w : next));
    }, 100);
    return () => clearInterval(timer);
  }, [live, homeOn, away, see, tellOne]);
  useEffect(() => { if (away) see('busy', 'a short social media break'); }, [away, see]);
  // The set that is going on is kept, also when the page is left with the X or the browser's back button.
  const keep = useRef(() => {});
  useEffect(() => { keep.current = () => { if (!homeOn) for (const e of live.finish()) if (e.type === 'set') first?.onSet(e.set, clips.cut(e.set.marks)); }; });
  useEffect(() => () => keep.current(), []);
  const finishAll = () => { handle(live.finish()); if (live.sets.length) first?.onFinish(); else first?.onLeave(); };
  const shown = set ? { big: set.big, unit: held ? 'Paused' : idle === 'gone' ? 'Step into view' : idle ? 'Waiting for you' : set.unit, small: failed ?? set.small } : view;
  // A timed exercise that is ended early counts for the seconds that were done.
  const finish = () => { if (!guide) return gym.done(); const all = gym.timed!.items.find((i) => i.exerciseId === guide.exerciseId)!.repMin; gym.saveTimed(guide.unit === 'seconds left' ? all - Number(guide.big) : guide.big === 'Done' ? all : 0); };
  const controls: HomeControls | undefined = set ? {
    exerciseId: set.exerciseId, held: held || idle !== null, steps: set.steps, getReady: set.getReady, tip: plan ? gym.tip : null, note: failed || held ? null : plan ? gym.note ?? gym.problem : null,
    onHold: () => { setFailed(null); if (idle && !held) trust(); else setHeld(!held); }, onSkip: () => { setHeld(false); void change('skipped'); }, onHear: (yes) => buddy.hear(yes, homeId), onHow: () => tell(set.steps.join(' ')),
    onEnd: () => { if (plan) setLeaving(true); else void change('end'); }, mayHear: guided?.mic ?? false,
    gym: plan ? { resting: gym.resting, reps: gym.reps, timed: !!guide, onDone: guide?.getReady ? null : finish, onRest: () => { void gym.goOn(); }, onFix: () => { void gym.fix(); }, weight: gym.weight, film: gym.film, filming: gym.filming, askFilm: gym.askFilm, scan: gym.scanning ? { onRead: gym.onRead, onStop: gym.stopScan } : null } : null,
  } : undefined;
  const sheet = leaving && plan ? (
    <>
      <T size="title">End this workout?</T>
      <T>The sets you did are saved.</T>
      <Button big kind="primary" title="Keep going" onPress={() => setLeaving(false)} />
      <Button title="End workout" onPress={() => { void gym.keep().then(() => { setLeaving(false); return change('end'); }); }} />
      <Button title="Leave, and carry on later" onPress={() => { void gym.keep().then(() => first?.onLeave()); }} />
    </>
  ) : first?.planSheet ?? clips.sheet ?? gym.sheet ?? rest.sheet ?? music.sheet;
  return <Stage {...shown} first={first && { ...first, onLeave: () => { keep.current(); first.onLeave(); } }} buddy={buddy} home={controls} sheet={sheet} rest={<>{music.card}{rest.card}</>} cover={rest.cover} film={clips.film} askFilm={clips.ask} player={music.player} onMusic={first ? music.open : undefined} sets={home ? [] : sets} onFinish={home ? undefined : finishAll} onProblem={(why) => onClose(`The camera stopped. ${why}`)} onDone={() => onClose()} onEngine={() => { awake.current = true; }}
    onFrame={(landmarks, aspect, t, ms, people) => {
      last.current = Date.now(); at.current = t;
      if (homeOn) watch(landmarks, aspect, t);
      if (!plan) clips.saw(landmarks, aspect, t, people ?? 1, guide ? guide.work !== null : live.view.state === 'set', guide);
      if (plan) gym.frame(landmarks, aspect, t, ms, people); else if (!homeOn) handle(live.frame(landmarks, aspect, t, (people ?? 1) <= 1));
    }} />;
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

const PUSH = ['push', 'last', 'won'] as const;
const IDEAS: Partial<Record<Pattern, BuddyLine>> = { legs: 'afterLegs', hinge: 'afterLegs', push: 'afterPush', pull: 'afterPull' };
const reps = (n: number) => ({ big: String(n), unit: n === 1 ? 'rep' : 'reps' });
