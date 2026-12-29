import type { LiveSet } from '@coachmate/pose';
import { KIND_NAMES } from '@coachmate/pose';
import { ACTIONS, type DayMode, type SymptomId } from '@coachmate/rules';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { HeartPulse, Mic, MicOff, Minus, Music, Plus, SwitchCamera, Volume2, VolumeX, X, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Film } from '../platform/clips';
import { PoseView, type Facing, type PoseViewProps } from '../platform/PoseView';
import { findSoftVoice, mayTalk } from '../platform/voice';
import { WeightCamera } from '../platform/WeightCamera';
import { Frost, Pill, Press, Words } from '../ui/chat';
import { Sheet } from '../ui/components';
import { HowTo } from '../ui/HowTo';
import { Orb } from '../ui/Orb';
import { GLASS, STAGE, useColors } from '../ui/theme';
import { TalkConsent } from './TalkConsent';
import type { useBuddy } from './useBuddy';
import type { KeepClip } from './useFilm';

// Everything that is shown on top of the live camera picture. What a tap does is decided by its owner.
export type Count = { big: string; unit: string; small: string };
export type First = { blind?: boolean; onLeave: () => void; onSet: (set: LiveSet, keep?: KeepClip) => void; onFinish: () => void; unsaved: boolean; mayPush: boolean; mayAdvise: boolean; onHurt: () => void; onAgreed: () => void; onQuick: (mode: DayMode) => void; onPlan?: (text: string) => Promise<{ say: string } | { symptom: SymptomId | null } | null>; planSheet?: ReactNode; planAsks?: boolean; made?: { title: string; onPress: () => void } | null; start?: { title: string; onPress: () => void } | null; onSummary?: (() => void) | null };
export type HomeControls = { exerciseId: string; held: boolean; steps: readonly string[]; getReady: boolean; tip: string | null; note: string | null; mayHear: boolean; onHold: () => void; onSkip: () => void; onEnd: () => void; onHear: (yes: boolean) => void; onHow: () => void; gym: GymControls | null };
type GymControls = { resting: boolean; reps: number; timed: boolean; onDone: (() => void) | null; onRest: () => void; onFix: () => void; weight: { text: string; less: () => void; more: () => void; read: (() => void) | null } | null; film: Film | null; filming: boolean; askFilm: (() => void) | null; scan: { onRead: Parameters<typeof WeightCamera>[0]['onRead']; onStop: () => void } | null };
type StageProps = Pick<PoseViewProps, 'onFrame' | 'onEngine' | 'onProblem'> & Count & { onDone: () => void; onCancel?: () => void; onFinish?: () => void; sets?: LiveSet[]; onFacing?: (f: Facing) => void; buddy?: ReturnType<typeof useBuddy>; first?: First; home?: HomeControls; sheet?: ReactNode; rest?: ReactNode; cover?: ReactNode; player?: ReactNode; onMusic?: () => void; film?: Film | null; askFilm?: (() => void) | null };

export const Stage = (props: StageProps) => <Screen {...props} />;
function Screen({ first, buddy, home, sheet, rest, cover, player, onMusic, film, askFilm, big, unit, small, sets = [], onDone, onCancel, onFinish, onFacing, ...camera }: StageProps) {
  const inset = useSafeAreaInsets(), c = useColors();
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
  const said = buddy?.said, mine = !buddy ? null : buddy.words || buddy.thinking || said?.asked, theirs = buddy?.thinking || buddy?.words ? null : said;
  const turn = () => { const next = facing === 'front' ? 'back' : 'front'; setFacing(next); onFacing?.(next); };
  const hearing = !!buddy && (home ? buddy.hears : buddy.talking), ready = big === '';
  const mic = () => {
    if (!buddy) return;
    if (home) { if (buddy.hears || home.mayHear) home.onHear(!buddy.hears); else setAsking(true); } else if (buddy.talking) buddy.stopTalking(); else setAsking(true);
  };
  const blind = first?.blind ?? false, counts = blind && gym && !gym.timed && !gym.resting; // blind: no camera, so the user counts
  const status = !front || blind ? 'Camera off' : gym?.filming || film ? 'Recording. Stays on this device' : 'Camera on, not recording';
  const weight = gym?.weight && (
    <View style={[s.weight, gym.scan && s.low]}>
      <Frost radius={28} />
      <Icon plain icon={Minus} label="Less weight" onPress={gym.weight.less} />
      <Words kind="strong" style={s.kg}>{gym.weight.text}</Words>
      <Icon plain icon={Plus} label="More weight" onPress={gym.weight.more} />
      {gym.weight.read && <Pill title="Read it" onPress={gym.weight.read} />}
    </View>
  );
  return (
    <View style={s.stage}>
      {gym?.scan ? <WeightCamera active={front && !sheet && !cover} facing={facing} onReady={() => {}} onRead={gym.scan.onRead} onProblem={gym.scan.onStop} /> : !blind && <PoseView active={front && !cover} facing={facing} film={gym?.film ?? film} {...camera} />}
      <View style={[s.shade, { top: 0, height: 380, backgroundImage: STAGE.top }]} />
      <View style={[s.shade, { bottom: 0, height: 340, backgroundImage: STAGE.bottom }]} />

      <View style={[s.top, { paddingTop: inset.top + 12 }]}>
        <View style={s.bar}>
          {first ? <Icon icon={X} label="Close the camera" onPress={home ? home.onEnd : first.onLeave} /> : <View style={s.gap} />}
          <Words kind="note" color={STAGE.soft}>{status}</Words>
          {buddy ? <Icon icon={buddy.on ? Volume2 : VolumeX} label="Voice" on={buddy.on} onPress={() => buddy.turn(!buddy.on)} /> : <View style={s.gap} />}
        </View>
        <View style={[s.count, ready ? s.center : s.left, home && s.room]}>
          <Words kind="title" color={STAGE.ink} live style={ready ? s.ask : s.name}>{small}</Words>
          {!ready && <Number text={big} long={big.length > 3} />}
          {!ready && <Words kind="title" color={STAGE.ink}>{unit}</Words>}
          {counts ? <Words kind="strong" color={STAGE.ink} style={s.mid}>Do your set, then tap Count myself.</Words> : home?.note && !gym?.scan && <Words kind="strong" color={STAGE.ink} live style={s.mid}>{home.note}</Words>}
        </View>
        {!gym?.scan && weight}
      </View>
      {home && <View style={{ position: 'absolute', top: inset.top + 68, right: 12 }}><HowTo key={home.exerciseId} exerciseId={home.exerciseId} size={84} onPress={home.onHow} /></View>}

      {player && <View style={{ position: 'absolute', top: inset.top + (gym?.weight ? 372 : 170), right: 12 }}>{player}</View>}

      <View style={[s.bottom, { paddingBottom: inset.bottom + 16 }]}>
        {first?.unsaved && <Note>The last set could not be saved. I will keep counting.</Note>}
        {!silent && mine && <Animated.View entering={FadeInDown.duration(260)} style={s.mine}><Words color={GLASS.white}>{mine}</Words></Animated.View>}
        {silent && buddy?.on ? <Note orb="silent">Tap anywhere once, so your browser lets me talk.</Note>
          : buddy?.thinking ? <Note orb="think">Thinking…</Note>
            : theirs ? <Note orb={hearing ? 'listen' : 'rest'} key={theirs.text} small={theirs.by === 'ai' ? 'AI reply' : undefined}>{theirs.text}</Note>
              : hearing && buddy?.waiting ? <Note orb="listen">Listening to you…</Note> : null}
        {theirs?.offer && first && <View style={s.row}><Pill kind="main" title={ACTIONS[theirs.offer][0].label} onPress={() => { greets.current = false; first.onQuick(theirs.offer!); }} /></View>}
        {home && home.getReady && !said?.asked && (
          <View style={s.note}>
            <Frost radius={24} />
            <View style={s.steps}>
              {home.steps.map((step, i) => <Words key={step}>{`${i + 1}. ${step}`}</Words>)}
              <Words kind="note" color={c.dim}>{`I set the pace, and wait when you stop. The camera does not check how you do this ${gym ? 'exercise' : 'workout'}. Go slower if you need to.`}</Words>
            </View>
          </View>
        )}
        {home?.tip && !gym?.scan && !blind && !said?.asked && <Words kind="note" color={STAGE.ink} style={s.mid}>{home.tip}</Words>}
        {first && !home && ready && !sets.length && !said?.asked && <Words kind="note" color={STAGE.soft} style={s.mid}>For adults. Stop if you feel pain or unwell. No picture leaves this device. Make sure nobody else is in view.</Words>}

        {rest}
        {gym?.scan && home?.note && <Words kind="strong" color={STAGE.ink} live style={s.mid}>{home.note}</Words>}
        {gym?.scan && weight /* the middle is for the number on the dumbbell */}
        {sets.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={s.sets} accessibilityLabel="Sets so far">
            {sets.map((x, i) => <Animated.View key={i} entering={FadeIn.duration(300)} style={s.set}><Words kind="note" color={c.dim}>{KIND_NAMES[x.kind]}</Words><Words kind="strong">{x.held ? `${x.amount} s` : String(x.amount)}</Words></Animated.View>).reverse()}
          </ScrollView>
        )}
        <View style={s.row}>
          {gym?.scan ? <Pill title="I’ll set it myself" onPress={gym.scan.onStop} /> : gym?.resting ? <><Pill kind="main" title="Next set" onPress={gym.onRest} /><Pill title="Fix last set" onPress={gym.onFix} /></> : gym?.onDone && <Pill kind="main" title={gym.reps || gym.timed ? 'Set done' : 'Count myself'} onPress={gym.onDone} />}
          {home && <>{(!gym || home.held || gym.timed) && <Pill title={home.held ? 'Carry on' : 'Pause'} onPress={home.onHold} />}<Pill title="Skip" onPress={home.onSkip} /></>}
          {(gym?.askFilm ?? askFilm) && !blind && <Pill title="Film it" onPress={(gym?.askFilm ?? askFilm)!} />}
          {!home && first?.made && <Pill kind="main" title={`Start ${first.made.title}`} onPress={() => { greets.current = false; first.made!.onPress(); }} />}
          {!home && !sets.length && !first?.made && first?.start && <Pill title={first.start.title} onPress={first.start.onPress} />}
          {!home && !sets.length && first?.onSummary && <Pill title="Workout summary" onPress={first.onSummary} />}
        </View>
        <View style={s.dock}>
          <Frost radius={34} />
          {buddy?.canTalk && <Icon plain icon={hearing ? Mic : MicOff} label={hearing ? 'Microphone off' : 'Talk to me'} on={hearing} onPress={mic} />}
          {!blind && (!home || (gym && !gym.reps && !gym.resting)) && <Icon plain icon={SwitchCamera} label="Turn camera" onPress={turn} />}
          {first && <Icon plain icon={HeartPulse} label="Something hurts" tint={STAGE.hurt} onPress={first.onHurt} />}
          {onMusic && <Icon plain icon={Music} label="Music" onPress={onMusic} />}
          <View style={s.push} />
          {onCancel && <Pill title="Cancel" onPress={onCancel} />}
          {home ? <Pill title="End workout" onPress={home.onEnd} /> : onFinish ? <Pill kind={sets.length || !ready ? 'main' : 'plain'} title={sets.length || !ready ? 'Finish' : 'Close'} onPress={onFinish} /> : <Pill kind="main" title="Done" onPress={onDone} />}
        </View>
      </View>
      {sheet && <Sheet>{sheet}</Sheet>}
      {asking && <TalkConsent onDone={agreed} />}
      {cover}
    </View>
  );
}

// The number, big enough to read from across a room. It gives a small jump with every rep.
function Number({ text, long }: { text: string; long: boolean }) {
  const still = useReducedMotion(), size = useSharedValue(1), moving = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }], transformOrigin: 'left center' }));
  useEffect(() => { if (still || text.includes(':')) return; size.set(1.16); size.set(withSpring(1, { damping: 11, stiffness: 240, mass: 0.7 })); }, [text, still, size]);
  return <Animated.View style={moving}><Words color={STAGE.ink} style={{ ...s.number, ...(long && s.long) }}>{text}</Words></Animated.View>;
}

// What the buddy says, next to the buddy.
function Note({ children, orb, small }: { children: string; orb?: 'rest' | 'listen' | 'think' | 'silent'; small?: string }) {
  const c = useColors();
  return (
    <Animated.View entering={FadeInDown.duration(280)} style={s.note}>
      <Frost radius={24} />
      <View style={s.line}>
        {orb && <Orb id="stage" size={34} does={orb === 'silent' ? 'rest' : orb} />}
        <View style={s.words}><Words live>{children}</Words>{small && <Words kind="note" color={c.dim}>{small}</Words>}</View>
      </View>
    </Animated.View>
  );
}

type IconProps = { icon: LucideIcon; label: string; onPress: () => void; on?: boolean; plain?: boolean; tint?: string };
function Icon({ icon: Shape, label, onPress, on, plain, tint }: IconProps) {
  const c = useColors();
  return <Press label={label} onPress={onPress} style={[s.icon, plain ? on && s.on : s.lift]}>{!plain && <Frost radius={24} />}<View><Shape size={22} strokeWidth={2} color={tint ?? (on ? GLASS.accent : c.text)} /></View></Press>;
}

const s = StyleSheet.create({
  stage: { flex: 1, backgroundColor: STAGE.back, overflow: 'hidden' },
  shade: { position: 'absolute', left: 0, right: 0, pointerEvents: 'none' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, alignItems: 'center', gap: 10, pointerEvents: 'box-none' },
  bar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gap: { width: 48, height: 48 },
  // The number stands at the side, so it does not cover the user's face.
  count: { maxWidth: 520, pointerEvents: 'none' }, center: { alignItems: 'center' }, left: { alignSelf: 'flex-start', alignItems: 'flex-start', paddingLeft: 6 }, room: { paddingRight: 92 },
  name: { marginTop: 6 }, ask: { fontSize: 32, lineHeight: 38, letterSpacing: -0.8, textAlign: 'center', marginTop: 20 },
  number: { fontSize: 136, lineHeight: 136, letterSpacing: -7, fontWeight: '700', fontVariant: ['tabular-nums'] }, long: { fontSize: 84, lineHeight: 96, letterSpacing: -3 },
  mid: { textAlign: 'center', alignSelf: 'center', maxWidth: 420 },
  weight: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4, borderRadius: 28 }, low: { alignSelf: 'center' }, kg: { minWidth: 72, textAlign: 'center' },
  bottom: { position: 'absolute', bottom: 0, alignSelf: 'center', width: '100%', maxWidth: 552, paddingHorizontal: 16, gap: 12, pointerEvents: 'box-none' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  dock: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 10, borderRadius: 34 }, push: { flex: 1 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }, lift: { boxShadow: GLASS.lift }, on: { backgroundColor: GLASS.accentSoft },
  note: { borderRadius: 24, alignSelf: 'flex-start', maxWidth: '100%' }, line: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingRight: 18 }, words: { flexShrink: 1, gap: 2 }, steps: { padding: 16, gap: 4 },
  mine: { alignSelf: 'flex-end', maxWidth: '82%', borderRadius: 22, borderBottomRightRadius: 7, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: GLASS.accent, backgroundImage: GLASS.mine },
  strip: { flexGrow: 0 }, sets: { gap: 8 },
  set: { backgroundColor: GLASS.fill, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: GLASS.edge },
});
