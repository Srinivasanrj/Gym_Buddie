import { WEEKDAYS, type FreeDay } from '@coachmate/rules';
import { useCallback, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Back } from '../../features/Back';
import { GymTime } from '../../features/GymTime';
import { ImportPlan } from '../../features/ImportPlan';
import { useLoad } from '../../features/useLoad';
import { today, useUser } from '../../state';
import { Button, Card, Chips, Screen, T } from '../../ui/components';

const WHERE = [{ value: 'gym', label: 'Gym' }, { value: 'home', label: 'Home' }] as const;

// When the user trains, and a trainer's plan if they have one. What is planned is in the calendar.
export default function Days() {
  const { repo, user, reload } = useUser();
  const [problem, setProblem] = useState(false), [sheet, setSheet] = useState<ReactNode>(null);
  const save = async (freeDays: FreeDay[]) => { try { await repo.correct({ freeDays }, today()); await reload(); setProblem(false); } catch (e) { console.error(e); setProblem(true); } };
  const setTime = async (time: string) => { try { await repo.setPreference('gym_time', time); await reload(); setProblem(false); } catch (e) { console.error(e); setProblem(true); } };
  const { data: times } = useLoad(useCallback(() => repo.getUsualTimes(), [repo]));
  return (
    <Screen footer={<Back />} sheet={sheet}>
      <T size="title">Training days and time</T>
      <Card>
        <T size="heading">Your days</T>
        <T dim>Pick them here, or tell me in the chat, such as “I can train on Monday and Friday”. No fixed days is fine too.</T>
        <Chips label="Training days" options={WEEKDAYS.map((d, value) => ({ value, label: d.slice(0, 3) }))} selected={user.freeDays.map((d) => d.weekday)}
          onPress={(day) => save(user.freeDays.some((d) => d.weekday === day) ? user.freeDays.filter((d) => d.weekday !== day) : [...user.freeDays, { weekday: day, place: 'gym', minutes: 45 }])} />
        {[...user.freeDays].sort((a, b) => a.weekday - b.weekday).map((d) => (
          <View key={d.weekday} style={{ gap: 8 }}>
            <T bold>{WEEKDAYS[d.weekday]}, {d.minutes} min</T>
            <Chips columns={2} label={WEEKDAYS[d.weekday]} options={WHERE} selected={[d.place]} onPress={(place) => save(user.freeDays.map((x) => (x.weekday === d.weekday ? { ...x, place, minutes: place === 'home' ? 30 : 45 } : x)))} />
          </View>
        ))}
      </Card>
      <Card>
        <T size="heading">Usual gym time</T>
        {user.gymTime ? <GymTime time={user.gymTime} onChange={setTime} /> : <Button title="Set my usual gym time" onPress={() => setTime('18:30')} />}
        {problem && <T live bold>That was not saved. Try again.</T>}
        {times?.filter((t) => t.learnedFrom > 0).map((t) => <T key={t.weekday}>{WEEKDAYS[t.weekday]}: {t.time}, learned from your last {t.learnedFrom} workouts.</T>)}
        <T dim>After 3 workouts on the same weekday, I use the time you really start.</T>
      </Card>
      {user.urgent === null && <ImportPlan onSheet={setSheet} onChanged={() => {}} />}
    </Screen>
  );
}
