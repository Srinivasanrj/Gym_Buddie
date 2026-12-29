import app from '@coachmate/config/src/app.json';
import { FOCUS_NAMES } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { canShare, deleteVideo, getAllClips, getReels, saveVideo, shareVideo, type SavedReel } from '../../platform/clips';
import { useUser } from '../../state';
import { Button, Card, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';

const fileName = (r: SavedReel) => `${app.name} ${r.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export default function Reels() {
  const { repo } = useUser(), router = useRouter(), [version, setVersion] = useState(0), [removing, setRemoving] = useState<SavedReel | null>(null), [problem, setProblem] = useState<string | null>(null);
  const { data, error } = useLoad(useCallback(async () => ({ version, best: await repo.getBestWorkout(), list: await getReels(), clips: (await repo.getClipWorkouts((await getAllClips()).map((c) => c.sessionId))).length }), [repo, version]));
  const act = (work: () => Promise<unknown>) => { setProblem(null); work().then(() => setVersion((v) => v + 1), (e) => { console.error(e); setProblem('That did not work. Try again.'); }); };
  return (
    <Screen footer={<Back />} sheet={removing && (
      <>
        <T size="title">Delete this reel?</T>
        <T>{removing.title}. It cannot be brought back.</T>
        <Button big kind="danger" title="Delete reel" onPress={() => act(async () => { await deleteVideo(removing.id); setRemoving(null); })} />
        <Button title="Keep it" onPress={() => setRemoving(null)} />
      </>
    )}>
      <T size="title">Reels</T>
      {(error ?? problem) && <T live bold>{error ?? problem}</T>}
      {data && data.clips > 0 && (
        <Card tone="lilac">
          <T size="heading">Your best clips</T>
          <T>One reel with only the best clip of each exercise, from every workout of the last day.</T>
          <Button kind="dark" title="See my best clips" onPress={() => router.push('/reel/best')} />
        </Card>
      )}
      {data?.best && (
        <Card tone="lime">
          <T size="heading">Your best workout</T>
          <T>{FOCUS_NAMES[data.best.focus]}, {showDay(data.best.day)}. Chosen by new records, then weight moved, then reps.</T>
          <Button kind="dark" title="See the reel" onPress={() => router.push(`/reel/${data.best!.id}`)} />
        </Card>
      )}
      {data && !data.best && <T dim>Finish a workout, and you can make a reel from it here.</T>}
      {data?.list.map((r) => (
        <Card key={r.id}>
          <T size="heading">{r.title}</T>
          {canShare(r.video, fileName(r)) && <Button title="Share" label={`Share ${r.title}`} onPress={() => act(() => shareVideo(r.video, fileName(r)))} />}
          <Button title="Save video" label={`Save ${r.title}`} onPress={() => saveVideo(r.video, fileName(r))} />
          <Button kind="text" title="Delete" label={`Delete ${r.title}`} onPress={() => setRemoving(r)} />
        </Card>
      ))}
    </Screen>
  );
}
