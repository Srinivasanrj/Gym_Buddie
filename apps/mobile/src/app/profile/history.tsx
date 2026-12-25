import { FOCUS_NAMES, SYMPTOMS } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { useUser } from '../../state';
import { Button, Card, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';

export default function History() {
  const { repo } = useUser(), router = useRouter();
  const { data, error } = useLoad(useCallback(() => repo.getHistory(), [repo]));
  return (
    <Screen footer={<Back />}>
      <T size="title">Workout history</T>
      {error && <T bold>{error}</T>}
      {data?.length === 0 && <T dim>Your finished workouts will be listed here.</T>}
      {data?.map((w) => (
        <Card key={w.id}>
          <T size="heading">{w.kind === 'plan' ? FOCUS_NAMES[w.focus] : { lazy: 'Short home workout', busy: 'Desk workout', tired: 'Light stretch' }[w.kind]}</T>
          <T dim>{showDay(w.day)}, {new Date(w.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. {w.minutes} min, {w.sets} {w.sets === 1 ? 'set' : 'sets'}.</T>
          {SYMPTOMS.some((s) => s.id === w.endReason) && <T bold>Stopped for your safety</T>}
          <Button title="See sets" label={`See sets from ${showDay(w.day)}`} onPress={() => router.push(`/summary/${w.id}`)} />
        </Card>
      ))}
    </Screen>
  );
}
