import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import type { Photo, Pose } from '../../db/types';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { getPhoto } from '../../platform/photo';
import { today, useUser } from '../../state';
import { PoseGuide } from '../../ui/art';
import { Button, Card, Chips, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';
import { LILAC, LIME } from '../../ui/theme';

const POSES: { value: Pose; label: string; how: string }[] = [
  { value: 'front', label: 'Front', how: 'Face the camera. Feet under your hips, arms a little away from your sides.' },
  { value: 'side', label: 'Side', how: 'Turn to your left. Look straight ahead and let your arms hang.' },
  { value: 'back', label: 'From behind', how: 'Face away from the camera. Same feet and arms as the front photo.' },
];

export default function Photos() {
  const { repo } = useUser();
  const [pose, setPose] = useState<Pose>('front');
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState<{ left: string | null; right: string | null }>({ left: null, right: null });
  const [removing, setRemoving] = useState<Photo | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data } = useLoad(useCallback(async () => ({ version, pose, list: await repo.getPhotos(pose) }), [repo, pose, version]));
  const list = data?.pose === pose ? data.list : [], guide = POSES.find((p) => p.value === pose)!;
  const left = list.find((p) => p.id === chosen.left) ?? list[0], right = list.find((p) => p.id === chosen.right) ?? list.at(-1);

  const act = async (work: () => Promise<unknown>) => { setWorking(true); try { await work(); setProblem(null); setVersion((v) => v + 1); } catch (e) { console.error(e); setProblem(e instanceof Error ? e.message : String(e)); } finally { setWorking(false); } };
  const add = (from: 'camera' | 'library') => act(async () => {
    const image = await getPhoto(from);
    if (!image) return;
    await repo.addPhoto(pose, image, today());
    setChosen({ left: null, right: null });
  });
  const big = (p: Photo, side: string) => (
    <View style={{ flex: 1, gap: 6 }}>
      <Image source={{ uri: p.image }} accessibilityLabel={`${side}: ${guide.label} photo from ${showDay(p.date)}`} resizeMode="cover" style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 20 }} />
      <T size="small">{showDay(p.date)}</T>
    </View>
  );
  return (
    <Screen sheet={removing && (
      <>
        <T size="title">Delete this photo?</T>
        <T>The photo from {showDay(removing.date)} cannot be brought back.</T>
        <Button big kind="danger" title="Delete photo" onPress={() => act(async () => { await repo.deletePhoto(removing.id); setRemoving(null); })} />
        <Button title="Keep it" onPress={() => setRemoving(null)} />
      </>
    )} footer={<Back />}>
      <T size="title">Progress photos</T>
      <T dim>Every 2 to 4 weeks is enough. Photos are kept inside this app on this device. They are never uploaded or scored.</T>
      <Chips label="Pose" options={POSES} selected={[pose]} onPress={(p) => { setPose(p); setChosen({ left: null, right: null }); }} />
      {left && right && left.id !== right.id && (
        <Card>
          <T size="heading">Side by side</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>{big(left, 'Left')}{big(right, 'Right')}</View>
        </Card>
      )}
      <Card tone="pink">
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <PoseGuide pose={pose} />
          <View style={{ flex: 1, gap: 8 }}><T size="heading">{guide.label}</T><T>{guide.how}</T><T size="small">Same place, same light, phone at hip height, whole body in the picture.</T></View>
        </View>
        {problem && <T live bold>{problem}</T>}
        <Button big kind="dark" title="Take photo" disabled={working} onPress={() => add('camera')} />
        <Button title="Choose a photo" disabled={working} onPress={() => add('library')} />
      </Card>
      {list.length > 0 && (
        <Card>
          <T size="heading">{list.length > 2 ? 'Choose two to compare' : 'Your photos'}</T>
          {[...list].reverse().map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Image source={{ uri: p.image }} accessibilityLabel={`${guide.label} photo from ${showDay(p.date)}`} style={{ width: 54, height: 72, borderRadius: 12 }} />
              <T size="small" style={{ flex: 1 }}>{showDay(p.date)}</T>
              {list.length > 2 && (['left', 'right'] as const).map((side) => {
                const on = (side === 'left' ? left : right)?.id === p.id;
                return (
                  <Pressable key={side} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Show ${showDay(p.date)} on the ${side}`} onPress={() => setChosen({ left: left!.id, right: right!.id, [side]: p.id })}
                    style={{ minWidth: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? LIME : LILAC }}><T size="small" color="#161618">{side === 'left' ? 'Left' : 'Right'}</T></Pressable>
                );
              })}
              <Button kind="text" title="Delete" label={`Delete photo from ${showDay(p.date)}`} onPress={() => setRemoving(p)} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
