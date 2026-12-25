import { exercise } from '@coachmate/exercises';
import { FOCUS_NAMES, trainingAllowed } from '@coachmate/rules';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Steps } from '../../features/Steps';
import { useLoad } from '../../features/useLoad';
import { today, useUser } from '../../state';
import { Button, Card, Screen, T } from '../../ui/components';
import { PLACES, target } from '../../ui/format';

export default function Preview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, user } = useUser(), router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error } = useLoad(useCallback(async () => ({ workout: await repo.getWorkout(id), active: await repo.activeSession() }), [repo, id]));
  const w = data?.workout, locked = trainingAllowed(user.screening, user.urgent !== null) === 'locked';
  const start = async () => {
    try { router.replace(`/workout/${await repo.startSession(id, today())}`); } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Screen footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        {locked && <T bold>Training is paused until you have been medically checked.</T>}
        {data?.active ? <Button big kind="primary" title="Continue open workout" onPress={() => router.replace(`/workout/${data.active}`)} />
          : w && !locked && <Button big kind="primary" title="Start workout" onPress={start} />}
        <Button title="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </>
    )}>
      {error && <T>{error}</T>}
      {data && !w && <T size="title">This workout is no longer in your plan.</T>}
      {w && (
        <>
          <Card tone="lilac" rings={{ right: 60, top: 70 }}><T size="display">{FOCUS_NAMES[w.focus]}</T><T>{PLACES[w.place]}, about {w.minutes} minutes</T></Card>
          {w.exercises.map((e) => (
            <Card key={e.exerciseId}>
              <T size="heading">{exercise(e.exerciseId).name}</T>
              <T dim>{e.sets} {e.sets === 1 ? 'set' : 'sets'} of {target(e)}</T>
              <Steps exerciseId={e.exerciseId} />
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
