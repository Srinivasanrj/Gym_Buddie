import { exercise } from '@coachmate/exercises';
import { nextPhoto, progressLine, showWeight } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { today, useUser } from '../../state';
import { Button, Card, Row, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';
import { INK } from '../../ui/theme';

export default function Progress() {
  const { repo, user } = useUser(), router = useRouter();
  const { data, error } = useLoad(useCallback(async () => ({ ...await repo.getProgress(today()), lastPhoto: await repo.lastPhotoDay() }), [repo]));
  if (!data) return <Screen footer={<Back />}>{error && <T bold>{error}</T>}</Screen>;
  const { bests } = data, size = (b: { kg: number | null; reps: number }) => (b.kg ?? 1) * b.reps, top = Math.max(...bests.map(size));
  const first = bests[0]?.kg ?? 0, due = nextPhoto(data.lastPhoto), weighted = bests.some((b) => b.kg);
  return (
    <Screen footer={<Back />}>
      <T size="title">{progressLine(bests, data.done)}</T>
      {error && <T bold>{error}</T>}
      {data.main && (
        <Card tone="lime">
          <T size="heading">{exercise(data.main).name}, best set each week</T>
          <View style={{ height: 220, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            {bests.map((b) => (
              <View key={b.week} accessible accessibilityLabel={`Week of ${showDay(b.week)}: ${b.reps} reps${b.kg ? ` at ${showWeight(b.kg, user.units)} ${user.units}` : ''}`} style={{ flex: 1, maxWidth: 72, alignItems: 'center', gap: 6 }}>
                <T bold>{b.reps}</T>
                <View style={{ width: '100%', height: Math.max(20, (size(b) / top) * 160), borderRadius: 14, backgroundColor: (b.kg ?? 0) > first ? '#7A5FF0' : INK }} />
                <T size="small">{b.kg ? `${showWeight(b.kg, user.units)} ${user.units}` : showDay(b.week).split(' ').slice(1).map((x) => x.slice(0, 3)).join(' ')}</T>
              </View>
            ))}
          </View>
          <T>The number on top is reps.{weighted && bests.at(-1)!.kg! > first ? ' Purple bars are heavier than your first week here.' : ''}</T>
        </Card>
      )}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card tone="lilac" style={{ flex: 1, minHeight: 156, padding: 18, justifyContent: 'space-between' }}>
          <T>{data.weeks === 1 ? 'Workouts this week' : `Workouts in ${data.weeks} weeks`}</T>
          <T><T size="number">{data.done}</T>{data.planned ? ` of ${data.planned}` : ''}</T>
        </Card>
        <Card tone="pink" style={{ flex: 1, minHeight: 156, padding: 16, justifyContent: 'space-between' }}>
          <T>{!due ? 'Progress photos. Only you see them.' : due <= today() ? 'Time for a new photo. Only you see it.' : `Next photo from ${showDay(due)}`}</T>
          <Button kind="dark" title="Photos" onPress={() => router.push('/profile/photos')} />
        </Card>
      </View>
      {data.records.length > 0 && (
        <Card>
          <T size="heading">Your best sets</T>
          {data.records.slice(0, 8).map((r) => <Row key={r.exerciseId} name={exercise(r.exerciseId).name} amount={r.kg ? `${showWeight(r.kg, user.units)} ${user.units} × ${r.reps}` : `${r.reps} reps`} />)}
        </Card>
      )}
    </Screen>
  );
}
