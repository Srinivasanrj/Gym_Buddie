import { exercise } from '@coachmate/exercises';
import { WEEKDAYS, weekday } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Workout } from '../db/types';
import { today, useUser } from '../state';
import { Pill, Words } from '../ui/chat';
import { PLACES, target, workoutName } from '../ui/format';
import { GLASS, useColors } from '../ui/theme';
import { useLoad } from './useLoad';

// The workouts the buddy made in one message. One that was replaced later is no longer shown.
export function MadeWorkouts({ ids }: { ids: string[] }) {
  const { repo } = useUser(), key = ids.join();
  const { data } = useLoad(useCallback(() => repo.getMade(key.split(',')), [repo, key]));
  return <>{data?.map((w) => <WorkoutCard key={w.id} workout={w} />)}</>;
}

export function WorkoutCard({ workout: w, onRemoved }: { workout: Workout; onRemoved?: () => void }) {
  const { repo } = useUser(), router = useRouter(), c = useColors(), day = today(), [problem, setProblem] = useState<string | null>(null);
  const act = async (work: () => Promise<unknown>) => { try { await work(); } catch (e) { console.error(e); setProblem(e instanceof Error ? e.message : 'That did not work. Try again.'); } };
  const when = w.date === day ? 'Today' : WEEKDAYS[weekday(w.date)];
  return (
    <View style={s.card}>
      <View>
        <Words kind="title">{workoutName(w)}</Words>
        <Words kind="note" color={c.dim}>{`${when}, ${PLACES[w.place].toLowerCase()}, about ${w.minutes} min`}</Words>
      </View>
      <View>
        {w.exercises.map((e, i) => (
          <View key={e.exerciseId} style={[s.row, i > 0 && { borderTopWidth: 1, borderColor: GLASS.line }]}>
            <Words style={{ flex: 1 }}>{exercise(e.exerciseId).name}</Words>
            <Words kind="note" color={c.dim}>{e.sets > 1 ? `${e.sets} × ${target(e)}` : target(e)}</Words>
          </View>
        ))}
      </View>
      {problem && <Words live color={c.bad}>{problem}</Words>}
      {w.status === 'planned' ? (
        <View style={s.buttons}>
          <Pill kind="main" title={w.date > day ? 'Start it today' : 'Start'} onPress={() => act(async () => { await repo.startSession(w.id, day); router.push('/camera?go=1'); })} />
          <Pill title="Show me how" onPress={() => router.push(`/preview/${w.id}`)} />
          {onRemoved && w.title && <Pill title="Remove" onPress={() => act(async () => { await repo.removeCustom(w.id); onRemoved(); })} />}
        </View>
      ) : <Words kind="strong" color={GLASS.accent}>Done</Words>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { alignSelf: 'stretch', gap: 12, borderRadius: 24, padding: 18, borderWidth: 1, borderColor: GLASS.edge, backgroundColor: GLASS.fill, boxShadow: GLASS.shadow },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
