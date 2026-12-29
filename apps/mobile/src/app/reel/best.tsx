import app from '@coachmate/config/src/app.json';
import { exercise } from '@coachmate/exercises';
import { bestClips, showWeight } from '@coachmate/rules';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { loadBest, type BestProps, type BestType } from '../../platform/bestReel';
import { canShare, getAllClips, saveReel, saveVideo, shareVideo, type Clip } from '../../platform/clips';
import { today, useUser } from '../../state';
import { Button, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';

type Picked = Clip & { exerciseId: string; record: boolean; kg: number | null };
// A reel of the best clips alone. id: only those of one workout. Without it, the best of all clips on this device.
export default function BestReel() {
  const { id } = useLocalSearchParams<{ id?: string }>(), { repo, user } = useUser();
  const { data, error } = useLoad(useCallback(async () => {
    const all = (await getAllClips()).filter((c) => !id || c.sessionId === id), known = new Map((await repo.getClipWorkouts(all.map((c) => c.sessionId))).map((w) => [w.session.id, w]));
    return bestClips(all.flatMap((c) => {
      const w = known.get(c.sessionId), item = w?.session.items.find((i) => i.id === c.itemId), xy = c.poses.flatMap((p) => p.xy);
      if (!w || !item) return [];
      return [{ ...c, exerciseId: item.exerciseId, size: c.size ?? 1, seen: xy.length ? xy.filter((v) => v !== null).length / xy.length : 0, record: w.records.includes(`${c.itemId}-${c.setNo}`), kg: item.logs.find((l) => l.setNo === c.setNo)?.weightKg ?? null }];
    })) as Picked[];
  }, [repo, id]));
  const [studio, setStudio] = useState<BestType | null>(null), [reel, setReel] = useState<BestProps | null>(null), [share, setShare] = useState<number | null>(null), [video, setVideo] = useState<Blob | null>(null), [problem, setProblem] = useState<string | null>(null), work = useRef<AbortController | null>(null);
  useEffect(() => { loadBest().then(setStudio, (e) => { console.error(e); setProblem('The reel maker could not be loaded. Check your connection, then open this page again.'); }); return () => work.current?.abort(); }, []);
  useEffect(() => {
    if (!data?.length) return;
    const scenes = data.map((c) => ({ key: c.id, name: exercise(c.exerciseId).name, line: c.kg ? `${showWeight(c.kg, user.units)} ${user.units}` : null, record: c.record, clip: { src: URL.createObjectURL(c.video), width: c.width, height: c.height, seconds: c.seconds, poses: c.poses } }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the addresses must be given back when the page closes
    setReel({ scenes });
    return () => scenes.forEach((s) => URL.revokeObjectURL(s.clip.src));
  }, [data, user.units]);
  const day = today(), name = useMemo(() => `${app.name} best clips ${day}`.toLowerCase().replaceAll(' ', '-'), [day]), busy = share !== null;
  const make = async () => {
    if (!reel || !studio || busy) return;
    const mine = new AbortController();
    work.current = mine; setShare(0); setProblem(null);
    try {
      const done = await studio.makeBest(reel, (s) => { if (!mine.signal.aborted) setShare(s); }, mine.signal);
      if (mine.signal.aborted) return;
      setVideo(done);
      await saveReel(`best-${reel.scenes.map((s) => s.key).join('-')}`, `Best clips, ${showDay(day)}`, done);
    } catch (e) { if (!mine.signal.aborted) { console.error(e); setProblem('The video could not be made or kept. Try again, or use the newest Chrome.'); } } finally { if (work.current === mine) setShare(null); }
  };
  return (
    <Screen footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        {busy ? <><T live bold>Making your video… {Math.round(share * 100)}%</T><Button title="Stop" onPress={() => { work.current?.abort(); setShare(null); }} /></>
          : video ? (
            <>
              <T live bold>Your reel is ready. It is also in Progress, Reels.</T>
              {canShare(video, name) && <Button big kind="primary" title="Share" onPress={() => { shareVideo(video, name).catch((e) => { console.error(e); setProblem('It could not be shared. Save it instead.'); }); }} />}
              <Button big kind={canShare(video, name) ? 'plain' : 'primary'} title="Save video" onPress={() => saveVideo(video, name)} />
            </>
          ) : reel && studio && <Button big kind="primary" title="Make video" onPress={() => { void make(); }} />}
        {!busy && <Back />}
      </>
    )}>
      <T size="title">Your best clips</T>
      {error && <T bold>{error}</T>}
      {data && !data.length && <T>There are no clips yet. Tap “Film it” on the camera page, or turn on “Clips for reels” in Settings, and train. Clips are kept for one day.</T>}
      {!!data?.length && !(reel && studio) && !problem && <T live>Getting your reel ready…</T>}
      {reel && studio && (
        <>
          <T>{reel.scenes.length === 1 ? 'Your best clip' : `Your ${reel.scenes.length} best clips`}, {studio.bestSeconds(reel)} seconds. The best one comes first, and again in slow motion.</T>
          <View style={{ alignItems: 'center' }}><studio.BestPlayer reel={reel} /></View>
          <T size="small" dim>The video is made on this device and nothing is posted for you. It has no sound, so you can add music where you post it. The video tool, Remotion, is told that a video was made, on which website, and your internet address. It never gets your video.</T>
        </>
      )}
    </Screen>
  );
}
