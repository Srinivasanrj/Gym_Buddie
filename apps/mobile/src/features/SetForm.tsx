import { COUNTED } from '@coachmate/pose';
import { exercise } from '@coachmate/exercises';
import { showWeight, toKg } from '@coachmate/rules';
import { useEffect, useState, type ReactNode } from 'react';
import { Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item, Session, SetLog } from '../db/types';
import { askCamera, hasPoseCamera } from '../platform/PoseView';
import { useUser } from '../state';
import { Rings } from '../ui/art';
import { HowTo } from '../ui/HowTo';
import { Button, Screen, Stepper, T } from '../ui/components';
import { clock, showSet, target } from '../ui/format';
import { LILAC, OnBright } from '../ui/theme';
import { hasClips } from '../platform/clips';
import { CameraIntro, CameraSetView, ClipIntro } from './CameraSetView';
import { PlayerBar, type BarProps } from './PlayerBar';
import { Steps } from './Steps';
import { useNow } from './useNow';
import { WeightScan, type ReadWeight } from './WeightScan';

type Props = { fix: SetLog | null; session: Session; item: Item; setNumber: number; position: string; bar: BarProps; onSkip: () => void; sheet: ReactNode; problem: string | null; onLog: (log: SetLog) => void; others: Item[]; onSwitch: (itemId: string) => void };

export function SetForm({ fix, session, item, setNumber, position, bar, onSkip, sheet, problem, onLog, others, onSwitch }: Props) {
  const { repo, user } = useUser(), inset = useSafeAreaInsets(), e = exercise(item.exerciseId), timed = e.measure === 'seconds';
  const previous = item.logs.at(-1);
  const [last, setLast] = useState<{ weightKg: number | null; reps: number }[] | null>(null); // null while loading
  // undefined: not touched yet, so the suggested weight is shown.
  const [weight, setTyped] = useState<number | null | undefined>(fix && fix.weightKg !== null ? showWeight(fix.weightKg, user.units) : undefined);
  const [read, setRead] = useState<ReadWeight | null>(null); // from the camera
  const setWeight = (w: number | null) => { setRead(null); setTyped(w); };
  const [reps, setReps] = useState<number | null>(fix ? fix.reps : timed ? null : item.repMax);
  // auto: the camera starts by itself if the weight is known. A set being corrected is typed by hand.
  const [mode, setMode] = useState<'auto' | 'form' | 'scan' | 'camera' | 'manual'>(fix ? 'manual' : 'auto');
  const [camera, setCamera] = useState<boolean | null | undefined>(undefined); // undefined while loading, null: not asked yet
  const [clips, setClips] = useState<boolean | null | undefined>(hasClips ? undefined : false); // the same, for recording clips
  const [intro, setIntro] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const now = useNow(startedAt !== null), elapsed = startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));

  useEffect(() => { repo.lastTime(item.exerciseId, session.id).then(setLast, (error) => { console.error(error); setLast([]); }); repo.cameraOn().then(setCamera, () => setCamera(false)); if (hasClips) repo.clipsOn().then(setClips, () => setClips(false)); }, [repo, item.exerciseId, session.id]);
  const reached = timed && elapsed >= item.repMax;
  useEffect(() => { if (reached) Vibration.vibrate(400); }, [reached]);

  const knownKg = (session.lightened ? item.targetKg : null) ?? previous?.weightKg ?? item.targetKg ?? (last?.[setNumber - 1] ?? last?.at(-1))?.weightKg ?? null;
  const useKg = read?.kg ?? knownKg, shown = weight === undefined ? (useKg === null ? null : showWeight(useKg, user.units)) : weight;
  // An untouched weight is saved exactly as before, with no rounding from pounds.
  const weightKg = !e.usesWeight ? null : weight === undefined ? useKg : weight === null ? null : toKg(weight, user.units);
  const ready = reps !== null && (!e.usesWeight || weightKg !== null) && startedAt === null;

  const counting = startedAt !== null, waiting = timed && reps === null;
  const step = e.needs.includes('machine') ? user.steps.machine : user.steps.dumbbells;

  const canCount = COUNTED[item.exerciseId] !== undefined && hasPoseCamera, byCamera = canCount && camera === true && mode !== 'manual', readable = e.usesWeight && e.needs.includes('dumbbells'); // only the number on a dumbbell can be read
  // The camera counts both sides together, but the plan and the log use reps for each side.
  const sides = e.perSide ? 2 : 1, each = (count: number) => (count ? Math.max(1, Math.floor(count / sides)) : 0);
  const weightOk = !e.usesWeight || weightKg !== null, asking = canCount && !fix && mode !== 'manual' && (intro || camera === null);
  const allow = async () => {
    try {
      if (await askCamera() !== 'granted') { setNote('The camera is not allowed. You can allow it in the settings of this device or browser.'); return; }
      await repo.setCamera(true); setCamera(true); setIntro(false); setNote(null); setMode(readable && setNumber === 1 ? 'scan' : weightOk ? 'camera' : 'form');
    } catch (error) { console.error(error); setNote(error instanceof Error ? error.message : 'The camera could not be opened.'); }
  };
  const answerClips = (yes: boolean) => { repo.setClips(yes).then(() => { setClips(yes); setNote(null); }, (error) => { console.error(error); setNote('That was not saved. Try again.'); }); };
  const byHand = () => { setIntro(false); setNote(null); setMode('manual'); if (camera === null) { setCamera(false); repo.setCamera(false).catch(console.error); } };

  const askClips = byCamera && clips === null && !fix;
  // The number is read before the first set. Later sets use the same weight.
  if (byCamera && last && typeof clips === 'boolean' && readable && (mode === 'scan' || (mode === 'auto' && setNumber === 1 && weight === undefined))) {
    return <WeightScan title={`${e.name}, set ${setNumber} of ${item.sets}`} units={user.units} knownKg={knownKg} bar={bar} sheet={sheet}
      onWeight={(w) => { setTyped(undefined); setRead(w); setNote(null); setMode('camera'); }} onType={(why) => { setNote(why ?? null); setMode('form'); }} />;
  }
  if (byCamera && last && typeof clips === 'boolean' && weightOk && (mode === 'camera' || (mode === 'auto' && weight === undefined))) {
    return <CameraSetView exerciseId={item.exerciseId} title={`${e.name}, set ${setNumber} of ${item.sets}`} aim={`Do ${item.repMax * sides} reps${e.perSide ? ', both sides together' : ''}${e.usesWeight && shown !== null ? ` with ${shown} ${user.units}` : ''}`} bar={bar} sheet={sheet} problem={problem}
      onSave={(count, countSure, repSeconds) => onLog({ setNo: setNumber, weightKg, reps: each(count), repsLeft: null, countedBy: 'camera', seen: { weightBy: read?.by ?? null, confidence: read?.confidence ?? null, countSure, repSeconds } })}
      onManual={(count, why) => { if (count !== null) setReps(each(count)); setNote(why ?? null); setMode('manual'); }}
      goal={item.repMax * sides} rest={others.length > 0 || setNumber < item.sets} others={others} onSwitch={onSwitch} clip={clips ? { sessionId: session.id, itemId: item.id, setNo: setNumber } : null}
      onWeight={e.usesWeight ? () => setMode('form') : undefined} />;
  }
  return (
    <Screen sheet={sheet || (asking && <CameraIntro exerciseId={item.exerciseId} problem={note} onUse={() => { void allow(); }} onManual={byHand} />) || (askClips && <ClipIntro problem={note} onAnswer={answerClips} />)} hero={(
      <OnBright>
        <View style={{ backgroundColor: LILAC, minHeight: 250, overflow: 'hidden' }}>
          <Rings color="#A28EF5" right={62} top={134} />
          <PlayerBar {...bar} />
          <View style={{ width: '100%', maxWidth: 640, minHeight: 250, alignSelf: 'center' }}>
          <View style={{ position: 'absolute', right: inset.right + 16, top: inset.top + 84, zIndex: 1 }}>
            <HowTo exerciseId={item.exerciseId} size={100} />
          </View>
          <View style={{ paddingRight: inset.right + 132, paddingLeft: inset.left + 20, paddingTop: inset.top + 88, paddingBottom: 48, gap: 8 }}>
            <T size="display" style={{ fontSize: e.name.length > 18 ? 21 : 25, lineHeight: e.name.length > 18 ? 25 : 29 }}>{e.name}</T>
            <T bold>Set {setNumber} of {item.sets}, {target(item)}</T>
            {item.reason && (setNumber === 1 || session.lightened) && <T>{item.reason}</T>}
            {!!last?.length && <T size="small">Last time: {last.map((l) => showSet(l, item.exerciseId, user.units)).join(', ')}</T>}
            <T size="small">{position}</T>
          </View>
          </View>
        </View>
      </OnBright>
    )} footer={(
      <>
        {(problem ?? note) && <T live bold>{problem ?? note}</T>}
        {byCamera ? <Button big kind="primary" disabled={!weightOk} title={weightOk ? 'Start' : 'Enter your weight first'} onPress={() => setMode('camera')} />
          : counting ? <Button big kind="primary" title="Stop timer" onPress={() => { setReps(Math.max(0, Math.floor((Date.now() - startedAt) / 1000))); setStartedAt(null); }} />
          : waiting ? <Button big kind="primary" title="Start timer" onPress={() => setStartedAt(Date.now())} />
            : <Button big kind="primary" disabled={!ready} title={e.usesWeight && weightKg === null ? 'Enter your weight first' : 'Save set'} onPress={() => { if (reps !== null) onLog({ setNo: setNumber, weightKg, reps, repsLeft: null }); }} />}
      </>
    )}>
      {(counting || waiting) && <View style={{ alignItems: 'center' }}><T size="huge">{clock(elapsed)}</T><T dim>{reached ? 'Target reached. Stop when you are ready.' : `Aim for ${item.repMin}–${item.repMax} seconds${e.perSide ? ' each side' : ''}`}</T></View>}
      {!counting && !waiting && !byCamera && <Stepper label={timed ? 'Seconds' : 'Reps'} caption={timed ? 'seconds' : e.perSide ? 'reps each side' : 'reps'} value={reps} step={timed ? 5 : 1} max={999} whole onChange={setReps} />}
      {e.usesWeight && <Stepper small label={`Weight (${user.units})`} caption={user.units} value={shown} step={step} max={user.units === 'kg' ? 500 : 1100} onChange={setWeight} />}
      {byCamera && readable && <Button small title="Read it with the camera" onPress={() => { setNote(null); setMode('scan'); }} />}
      <Steps exerciseId={item.exerciseId} />
      {canCount && <Button kind="text" title={byCamera ? 'Count myself' : 'Use the camera'} onPress={() => { if (byCamera) setMode('manual'); else if (camera) { setNote(null); setMode(weightOk ? 'camera' : 'form'); } else { setMode('form'); setIntro(true); } }} />}
      <Button kind="text" title="Skip exercise" onPress={onSkip} />
    </Screen>
  );
}
