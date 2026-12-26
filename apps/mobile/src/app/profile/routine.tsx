import { addDays, FOCUS_NAMES, WEEKDAYS, weekStart } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Back } from '../../features/Back';
import { CoachChoices } from '../../features/CoachChoices';
import { GymTime } from '../../features/GymTime';
import { ImportPlan } from '../../features/ImportPlan';
import { useLoad } from '../../features/useLoad';
import type { Workout } from '../../db/types';
import { today, useUser } from '../../state';
import { Button, Card, Screen, T } from '../../ui/components';
import { PLACES, showDay } from '../../ui/format';

export default function Routine() {
  const { repo, user, reload } = useUser(), router = useRouter();
  const [problem, setProblem] = useState(false), [sheet, setSheet] = useState<ReactNode>(null), [version, setVersion] = useState(0);
  const setTime = async (time: string) => { try { await repo.setPreference('gym_time', time); await reload(); setProblem(false); } catch (e) { console.error(e); setProblem(true); } };
  const { data, error } = useLoad(useCallback(async () => {
    const day = today(), start = weekStart(day);
    await repo.ensurePlans(day);
    return { version, day, user, times: await repo.getUsualTimes(), weeks: [{ title: 'This week', list: await repo.getWeek(start) }, { title: 'Next week', list: await repo.getWeek(addDays(start, 7)) }] };
  }, [repo, user, version]));
  const status = (w: Workout) => (w.status === 'done' ? 'Done' : w.status === 'partial' ? 'Partly done' : w.date < data!.day ? (data!.weeks.some((k) => k.list.some((x) => x.date === w.date && x.kind !== 'plan')) ? 'Swapped for a short workout' : 'Not done') : null);

  return (
    <Screen footer={<Back />} sheet={sheet}>
      <T size="title">Weekly routine</T>
      <Button title="Change my free days and answers" onPress={() => router.push('/edit')} />
      {error && <T>{error}</T>}
      <Card>
        <T size="heading">Usual gym time</T>
        {user.gymTime ? <GymTime time={user.gymTime} onChange={setTime} /> : <Button title="Set my usual gym time" onPress={() => setTime('18:30')} />}
        {problem && <T live bold>That was not saved. Try again.</T>}
        {data?.times.filter((t) => t.learnedFrom > 0).map((t) => <T key={t.weekday}>{WEEKDAYS[t.weekday]}: {t.time}, learned from your last {t.learnedFrom} workouts.</T>)}
        <T dim>After 3 workouts on the same weekday, I use the time you really start.</T>
      </Card>
      {user.urgent === null && <CoachChoices onSheet={setSheet} onChanged={() => setVersion((n) => n + 1)} />}
      {user.urgent === null && <ImportPlan onSheet={setSheet} onChanged={() => setVersion((n) => n + 1)} />}
      {data?.weeks.map((week) => (
        <View key={week.title} style={{ gap: 12 }}>
          <T size="heading">{week.title}</T>
          {week.list.length === 0 && <T dim>Nothing left to do this week.</T>}
          {week.list.map((w) => (
            <Card key={w.id} tone={w.date === data.day && w.kind === 'plan' ? 'lime' : w.status === 'done' ? 'lilac' : undefined}>
              <T size="heading">{w.date === data.day ? 'Today' : showDay(w.date)}</T>
              <T>{w.kind === 'lazy' ? 'Short home workout' : w.kind === 'busy' ? 'Desk break' : w.kind === 'tired' ? 'Light stretch' : FOCUS_NAMES[w.focus]}. {PLACES[w.place]}, about {w.minutes} minutes.</T>
              {status(w) && <T bold>{status(w)}</T>}
              {w.status === 'planned' && <Button kind={w.date === data.day ? 'dark' : 'plain'} title="See workout" onPress={() => router.push(`/preview/${w.id}`)} />}
            </Card>
          ))}
        </View>
      ))}
    </Screen>
  );
}
