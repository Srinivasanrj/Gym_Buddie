import { CameraSet, checked, COUNTED, FrameClock, KIND_NAMES, LAST_DONE, proven, Recogniser, setDone, tipFor, type Kind } from '@coachmate/pose';
import { exercise } from '@coachmate/exercises';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item } from '../db/types';
import { batteryLeft } from '../platform/battery';
import { makeFilm, type ClipOf } from '../platform/clips';
import { hush, say } from '../platform/voice';
import { PoseView, prepareCamera, type Facing } from '../platform/PoseView';
import { useUser } from '../state';
import { HowTo } from '../ui/HowTo';
import { Button, Sheet, T } from '../ui/components';
import { PlayerBar, type BarProps } from './PlayerBar';

type Props = { exerciseId: string; title: string; aim: string; bar: BarProps; sheet: ReactNode; problem: string | null; onSave: (reps: number, sure: boolean, repSeconds: number[]) => void; onManual: (reps: number | null, why?: string) => void; onWeight?: () => void; others: Item[]; onSwitch: (itemId: string) => void; goal: number; rest: boolean; clip: ClipOf | null }; // goal: the set stops at this many reps. rest: another set follows. clip: where the clip of this set belongs, or null when clips are off

let voice = true; // the user's own setting, read again for every set

// A set that is already being counted is not interrupted to ask about the exercise.
const ASK_UNTIL = 4;
const LOW = 0.15;
let agreedAt = 1; // the battery level at which the user last chose the camera anyway. Asks again 5% lower.

// The camera counts one set. The set is saved by itself when it is over.
export function CameraSetView({ exerciseId, title, aim, bar, sheet, problem, onSave, onManual, onWeight, others, onSwitch, goal, rest, clip }: Props) {
  const { repo } = useUser(), inset = useSafeAreaInsets();
  const counted = COUNTED[exerciseId]!, look: Kind = counted === 'chairSquat' ? 'squat' : counted; // a chair squat looks like a squat
  const [set] = useState(() => new CameraSet(counted, (text) => { if (voice) say(text); }, goal));
  const [eyes] = useState(() => new Recogniser(undefined, !proven(look))), [kind, setKind] = useState<Kind | null>(null), [guess, setGuess] = useState<Kind | null>(null); // which exercise it looks like, and an early guess
  const [other, setOther] = useState<Item | null>(null), kept = useRef(false); // asked once for each set
  const [film] = useState(() => (clip ? makeFilm() : null));
  const [clock] = useState(() => new FrameClock());
  const [view, setView] = useState(set.view), [end, setEnd] = useState(set.end);
  const [open, setOpen] = useState(false); // the camera and the engine have started
  const [facing, setFacing] = useState<Facing>('front');
  const [front, setFront] = useState(AppState.currentState !== 'background'); // never runs behind another app
  const [battery, setBattery] = useState<number | null | undefined>(undefined); // undefined while reading, null: fine
  const active = front && !sheet && !end && !other && battery === null, saved = useRef(false);
  const [agreed, setAgreed] = useState(false), saving = !!end && end.reps > 0 && (end.sure || agreed);

  useEffect(() => { batteryLeft().then((left) => setBattery(left !== null && left <= LOW && left <= agreedAt - 0.05 ? left : null), () => setBattery(null)); }, []);
  useEffect(() => { repo.voiceOn().then((on) => { voice = on; }, () => {}); return hush; }, [repo]);
  useEffect(() => { const sub = AppState.addEventListener('change', (s) => setFront(s === 'active')); return () => sub.remove(); }, []);
  useEffect(() => { if (!active) { set.pause(); if (open) hush(); } }, [active, open, set]); // before it opens, the weight may still be being said
  useEffect(() => {
    if (!active || !open) return;
    const started = Date.now() / 1000;
    const timer = setInterval(() => { set.tick(clock.now() ?? Date.now() / 1000 - started); setView(set.view); setEnd(set.end);
      setKind(eyes.kind); setGuess(eyes.maybe);
      if (kept.current || set.end || !eyes.kind || eyes.kind === look || !proven(eyes.kind) || set.view.reps > ASK_UNTIL) return;
      const match = others.find((i) => COUNTED[i.exerciseId] === eyes.kind);
      if (match) { kept.current = true; eyes.reset(); setOther(match); }
    }, 100);
    return () => clearInterval(timer);
  }, [active, open, set, clock, eyes, counted, look, others]);
  useEffect(() => () => film?.drop(), [film]); // a clip that was not kept is gone when the set closes
  const save = (reps: number, sure: boolean) => { if (film && clip) film.keep(clip, set.marks).catch((e) => console.warn('No clip for this set', e)); onSave(reps, sure, set.repSeconds); };
  useEffect(() => { if (end?.reps && !saved.current) { saved.current = true; if (voice) say(rest ? setDone(end.reps) : LAST_DONE); if (end.sure) save(end.reps, true); } });

  const done = () => { if (!set.view.reps) { onManual(null); return; } set.finish(); setEnd(set.end); };
  const ask = end && !end.sure && !agreed && (
    <>
      <T size="title" live>{rest ? 'Take rest. ' : ''}I counted {end.reps}. Is that right?</T>
      <T>{checked(counted) ? 'I may have missed part of the set.' : 'Counting this exercise is new, so please check the number.'}</T>
      <Button big kind="primary" title="Yes" onPress={() => { setAgreed(true); save(end.reps, false); }} />
      <Button big title="Change" onPress={() => onManual(end.reps)} />
    </>
  );
  const low = typeof battery === 'number' && (
    <>
      <T size="title" live>Battery at {Math.round(battery * 100)}%. Use the camera?</T>
      <T>The camera uses a lot of power.</T>
      <Button big kind="primary" title="Use the camera" onPress={() => { agreedAt = battery; setBattery(null); }} />
      <Button small title="I’ll count myself" onPress={() => onManual(null)} />
    </>
  );
  const change = other && !end && (
    <>
      <T size="title" live>This looks like: {exercise(other.exerciseId).name}. Do that now?</T>
      <T>It is also in today’s workout. The count starts again from 1.</T>
      <Button big kind="primary" title="Yes, switch" onPress={() => onSwitch(other.id)} />
      <Button big title={`No, ${exercise(exerciseId).name}`} onPress={() => setOther(null)} />
    </>
  );
  const over = sheet || low || ask || change;
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <View style={{ flex: 1 }} aria-hidden={!!over} importantForAccessibility={over ? 'no-hide-descendants' : 'auto'}>
        <View style={{ flex: 1, overflow: 'hidden' }}>
        <PoseView film={film} active={active} facing={facing} onEngine={() => setOpen(true)} onProblem={(why) => { if (set.view.reps) set.pause(); onManual(set.view.reps || null, why); }}
          onFrame={(landmarks, aspect, t, ms, people) => { clock.seen(t); film?.saw(landmarks, t, people ?? 1, set.view.reps > 0); const { reps, message } = set.view; set.frame(landmarks, aspect, t, people, ms); if (set.view.reps !== reps || set.view.message !== message) setView(set.view); if (eyes.frame(landmarks, aspect, t) && eyes.kind === look) set.recognised(); }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: inset.top + 84, left: 16, right: 116, alignItems: 'center', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: active ? '#FF453A' : '#8E8E93' }} />
            <T size="small" color="#FFFFFF">{!active ? 'Camera off' : film ? 'Recording. Stays on this device' : 'Camera on. Not recording'}</T>
          </View>
          <View style={{ backgroundColor: '#000B', paddingHorizontal: 28, paddingVertical: 10, borderRadius: 28, alignItems: 'center' }}>
            <T size="huge" color="#DDF35B" style={{ fontSize: 96, lineHeight: 106 }}>{String(view.reps)}</T>
            <T size="heading" color="#DDF35B">{view.reps === 1 ? 'rep' : 'reps'}</T>
            <T bold color="#FFFFFF" live style={{ textAlign: 'center' }}>{open ? view.message : 'Getting the camera ready…'}</T>
            {kind && kind !== 'none' ? <T size="small" color="#FFFFFF" live>{kind === look ? 'I see' : 'This looks like'}: {KIND_NAMES[kind]}</T>
              : guess && guess !== 'none' && <T size="small" color="#FFFFFF">Maybe: {KIND_NAMES[guess]}</T>}
          </View>
        </View>
        <View style={{ position: 'absolute', top: inset.top + 84, right: inset.right + 16 }}><HowTo exerciseId={exerciseId} size={88} /></View>
        </View>
        <PlayerBar {...bar} onDark />
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 640, padding: 16, paddingBottom: inset.bottom + 14, gap: 8 }}>
            <T bold color="#FFFFFF">{title}</T>
            <T color="#FFFFFF">{aim}</T>
            {view.phase === 'place' && <T color="#FFFFFF">{tipFor(counted)}</T>}
            {problem && <T live bold color="#FFFFFF">{problem}</T>}
            {saving ? <Button big kind="primary" title="Save set" onPress={() => save(end.reps, end.sure)} /> : view.reps > 0 && <Button big kind="primary" title="Set done" onPress={done} />}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {!view.reps && <Button small title="Count myself" onPress={done} />}
              <Button small title="Turn camera" onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} />
              {onWeight && !view.reps && <Button small title="Change weight" onPress={onWeight} />}
            </View>
          </View>
        </View>
      </View>
      {over && <Sheet>{over}</Sheet>}
    </View>
  );
}

// Shown once, before the browser or phone asks its own question.
export function CameraIntro({ exerciseId, problem, onUse, onManual }: { exerciseId: string; problem: string | null; onUse: () => void; onManual: () => void }) {
  useEffect(prepareCamera, []);
  return (
    <>
      <T size="title">Shall the camera count your reps?</T>
      <T>Put it 2 to 3 metres away. {tipFor(COUNTED[exerciseId]!)} I count and save each set for you{exercise(exerciseId).needs.includes('dumbbells') ? ', and read the number on your dumbbell' : ''}.</T>
      <T>The camera is on only during a set. No picture leaves this device, and nothing is recorded unless you ask for clips. Make sure nobody else is in the picture, and follow your gym’s camera rules.</T>
      <T>It can miscount, and it does not prevent injuries.</T>
      {problem && <T live bold>{problem}</T>}
      <Button big kind="primary" title="Use the camera" onPress={onUse} />
      <Button small title="I’ll count myself" onPress={onManual} />
    </>
  );
}

// Shown once, before anything is ever recorded.
export function ClipIntro({ problem, onAnswer }: { problem: string | null; onAnswer: (yes: boolean) => void }) {
  return (
    <>
      <T size="title">Record short clips for a reel?</T>
      <T>I record each set, keep only the few seconds of your best rep, and delete the rest. After the workout you can make a video from them.</T>
      <T>Clips stay on this device and are deleted after a day. If I see someone else in the picture, I keep nothing. You can change this in Settings.</T>
      {problem && <T live bold>{problem}</T>}
      <Button big kind="primary" title="Yes, record clips" onPress={() => onAnswer(true)} />
      <Button big title="No, only count" onPress={() => onAnswer(false)} />
    </>
  );
}
