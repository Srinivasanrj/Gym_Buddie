import app from '@coachmate/config/src/app.json';
import { LIMITS } from '@coachmate/config';
import { exercise } from '@coachmate/exercises';
import { FOCUS_NAMES, setOrder, showWeight, type Units } from '@coachmate/rules';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { ReelFacts } from '../../db/types';
import { Back } from '../../features/Back';
import { ReelExtras, type ReelVoice } from '../../features/ReelExtras';
import { useLoad } from '../../features/useLoad';
import { canShare, getClips, saveReel, saveVideo, shareVideo, type Clip } from '../../platform/clips';
import { loadReel, type ReelProps, type ReelType, type Scene } from '../../platform/reel';
import { useUser } from '../../state';
import { Button, Chips, Screen, T } from '../../ui/components';
import { showDay, showSet } from '../../ui/format';

type Kind = 'rep' | 'workout';
type Shown = Clip & { src: string };
const KINDS: { value: Kind; label: string }[] = [{ value: 'rep', label: 'Best rep' }, { value: 'workout', label: 'Whole workout' }];
const many = (n: number, word: string) => `${word}${n === 1 ? '' : 's'}`;

// Everything in the reel comes from the saved workout. pick: which clip the best rep reel shows.
function build(w: ReelFacts, clips: Shown[], kind: Kind, pick: number, units: Units): ReelProps {
  const clipOf = (s: ReelFacts['sets'][number]) => clips.find((c) => c.itemId === s.itemId && c.setNo === s.setNo) ?? null, day = showDay(w.day);
  const scene = (s: ReelFacts['sets'][number], slow: boolean): Scene => { const clip = clipOf(s); return { exerciseId: s.exerciseId, name: exercise(s.exerciseId).name, line: `${showSet({ weightKg: s.kg, reps: s.reps }, s.exerciseId, units)}${exercise(s.exerciseId).perSide ? ' each side' : ''}`, note: s.record ? 'New record' : slow && clip ? `Rep ${clip.rep}` : null, clip, slow }; };
  if (kind === 'rep') {
    const sets = w.sets.filter(clipOf).sort(setOrder), s = sets[pick % sets.length], clip = clipOf(s)!;
    return { app: app.name, title: 'Best rep', day, scenes: [scene(s, true)], stats: [
      { big: `Rep ${clip.rep}`, small: 'My fullest movement of the set' }, ...(s.kg ? [{ big: `${showWeight(s.kg, units)} ${units}`, small: 'On the weights' }] : []),
      { big: String(s.reps), small: `${many(s.reps, 'rep')} in this set` }, { big: `${clip.took} s`, small: 'For this rep' } ] };
  }
  // One scene for each exercise: its best set, and a set with a clip if there is one. In the order they were done.
  const ids = [...new Set(w.sets.map((s) => s.exerciseId))];
  const tops = ids.map((id) => w.sets.filter((s) => s.exerciseId === id).sort((a, b) => Number(b.record) - Number(a.record) || Number(!!clipOf(b)) - Number(!!clipOf(a)) || setOrder(a, b))[0]);
  const kept = [...tops].sort((a, b) => Number(b.record) - Number(a.record) || Number(!!clipOf(b)) - Number(!!clipOf(a))).slice(0, LIMITS.reel.exercises);
  return { app: app.name, title: `${FOCUS_NAMES[w.focus]}`, day, scenes: tops.filter((s) => kept.includes(s)).map((s) => scene(s, false)), stats: [
    { big: `${w.minutes} min`, small: 'Workout time' }, { big: String(w.sets.length), small: many(w.sets.length, 'set') },
    ...(w.kg ? [{ big: `${Math.round(showWeight(w.kg, units)).toLocaleString('en-US')} ${units}`, small: 'Moved in total' }] : w.reps ? [{ big: String(w.reps), small: many(w.reps, 'rep') }] : []),
    ...(w.records ? [{ big: String(w.records), small: `New ${many(w.records, 'record')}` }] : []) ] };
}

export default function ReelScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { repo, user } = useUser();
  const { data, error } = useLoad(useCallback(async () => ({ workout: await repo.getReel(id), clips: await getClips(id), language: await repo.coachLanguage() }), [repo, id]));
  const [studio, setStudio] = useState<ReelType | null>(null), [clips, setClips] = useState<Shown[] | null>(null);
  const [chosen, setKind] = useState<Kind | null>(null), [pick, setPick] = useState(0), [share, setShare] = useState<number | null>(null);
  const [made, setMade] = useState<{ key: string; video: Blob } | null>(null), [problem, setProblem] = useState<string | null>(null), work = useRef<AbortController | null>(null);
  const [sheet, setSheet] = useState<ReactNode>(null), [spoken, setSpoken] = useState<ReelVoice | null>(null);
  useEffect(() => () => { if (spoken) URL.revokeObjectURL(spoken.src); }, [spoken]);

  useEffect(() => { loadReel().then(setStudio, (e) => { console.error(e); setProblem('The reel maker could not be loaded. Check your connection, then open this page again.'); }); return () => work.current?.abort(); }, []);
  const list = data?.clips;
  useEffect(() => {
    if (!list) return;
    const shown = list.map((c) => ({ ...c, src: URL.createObjectURL(c.video) }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the addresses must be given back when the page closes
    setClips(shown);
    return () => shown.forEach((c) => URL.revokeObjectURL(c.src));
  }, [list]);

  const w = data?.workout, usable = useMemo(() => (w && clips ? clips.filter((c) => w.sets.some((s) => s.itemId === c.itemId && s.setNo === c.setNo)) : []), [w, clips]);
  const kind: Kind = chosen ?? (usable.length ? 'rep' : 'workout'), base = `${id}-${kind}${kind === 'rep' ? `-${pick % Math.max(1, usable.length)}` : ''}`;
  const voice = spoken?.key === base ? spoken : null, key = voice ? `${base}-voice` : base;
  const reel = useMemo(() => (w && clips ? { ...build(w, usable, kind, pick, user.units), ...(voice && { voice: { src: voice.src, seconds: voice.seconds } }) } : null), [w, clips, usable, kind, pick, user.units, voice]);
  const name = reel ? `${app.name} ${reel.title} ${w!.day}`.toLowerCase().replaceAll(' ', '-') : '', busy = share !== null, video = made?.key === key ? made.video : null;

  const make = async () => {
    if (!reel || !studio || busy) return;
    const mine = new AbortController();
    work.current = mine; setShare(0); setProblem(null);
    try {
      const done = await studio.makeReel(reel, (s) => { if (!mine.signal.aborted) setShare(s); }, mine.signal);
      if (mine.signal.aborted) return;
      setMade({ key, video: done });
      await saveReel(`reel-${key}`, `${reel.title}, ${reel.day}`, done);
    } catch (e) { if (!mine.signal.aborted) { console.error(e); setProblem('The video could not be made or kept. Try again, or use the newest Chrome.'); } } finally { if (work.current === mine) setShare(null); }
  };
  return (
    <Screen sheet={sheet} footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        {busy ? <><T live bold>Making your video… {Math.round(share * 100)}%</T><Button title="Stop" onPress={() => { work.current?.abort(); setShare(null); }} /></>
          : video ? (
            <>
              <T live bold>Your video is ready. It is also in Progress, Reels.</T>
              {canShare(video, name) && <Button big kind="primary" title="Share" onPress={() => { shareVideo(video, name).catch((e) => { console.error(e); setProblem('It could not be shared. Save it instead.'); }); }} />}
              <Button big kind={canShare(video, name) ? 'plain' : 'primary'} title="Save video" onPress={() => saveVideo(video, name)} />
            </>
          ) : reel && studio && <Button big kind="primary" title="Make video" onPress={() => { void make(); }} />}
        {!busy && <Back />}
      </>
    )}>
      <T size="title">Your reel</T>
      {error && <T bold>{error}</T>}
      {data && !w && <T>There is no reel for this workout. A reel needs a finished workout with counted sets, and no pain or warning signs.</T>}
      {w && !(reel && studio) && !problem && <T live>Getting your reel ready…</T>}
      {reel && studio && (
        <>
          {!busy && usable.length > 0 && <Chips columns={2} label="Reel" options={KINDS} selected={[kind]} onPress={setKind} />}
          <View style={{ alignItems: 'center' }}><studio.ReelPlayer key={key} reel={reel} /></View>
          {!busy && kind === 'rep' && usable.length > 1 && <Button small title="Show another set" onPress={() => setPick((n) => n + 1)} />}
          {!busy && <ReelExtras id={id} reel={reel} reelKey={base} language={data!.language} voice={voice !== null} onVoice={setSpoken} onSheet={setSheet} />}
          {usable.length === 0 && <T>There are no clips of this workout, so drawings are shown. To see yourself in a reel, turn on “Clips for reels” in Settings before you train.</T>}
          <T size="small" dim>The video is made on this device and nothing is posted for you. {voice ? '' : 'It has no sound, so you can add music where you post it. '}The video tool, Remotion, is told that a video was made, on which website, and your internet address. It never gets your video.</T>
        </>
      )}
    </Screen>
  );
}
