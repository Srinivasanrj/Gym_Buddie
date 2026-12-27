import { LIMITS } from '@coachmate/config';
import { exercise } from '@coachmate/exercises';
import { addDays, FOCUS_NAMES, onStop, SYMPTOMS, WEEKDAYS, weekday, weekStart } from '@coachmate/rules';
import { Redirect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { opening } from '../../features/CameraFirst';
import { useLoad } from '../../features/useLoad';
import { today, useUser } from '../../state';
import { Squatter } from '../../ui/art';
import { Button, Card, Screen, T, type Tone } from '../../ui/components';

// Today's workout and one Start button. Everything else lives in Coach and Profile.
export default function Home() {
  const { repo, user, reload } = useUser(), router = useRouter();
  const [checking, setChecking] = useState(false), [away, setAway] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error } = useLoad(useCallback(async () => {
    const day = today();
    await repo.ensurePlans(day);
    const weeks = [...await repo.getWeek(weekStart(day)), ...await repo.getWeek(addDays(weekStart(day), 7))];
    const todays = weeks.filter((w) => w.date === day);
    return {
      user, day, active: await repo.activeSession(),
      // A short workout does not replace the planned one, which can still be started.
      done: todays.some((w) => w.status !== 'planned') && !todays.some((w) => w.status === 'planned'),
      workout: todays.find((w) => w.status === 'planned') ?? null, next: weeks.find((w) => w.date > day && w.status === 'planned') ?? null,
    };
  }, [repo, user]));
  const act = async (work: () => Promise<unknown>) => { try { await work(); setProblem(null); } catch (e) { console.error(e); setProblem(e instanceof Error ? e.message : String(e)); } };
  if (!opening.done && !user.urgent) return <Redirect href="/camera" />;
  if (!data) return <Screen inTabs>{error && <T bold>{error}</T>}</Screen>;

  const { day, active, done, next } = data, workout = data.workout ?? (done ? null : next), early = workout !== null && workout.date !== day;
  const minutes = workout && `${workout.minutes} min, ${workout.exercises.length} ${workout.exercises.length === 1 ? 'exercise' : 'exercises'}`;
  type Shown = { tone: Tone; title: string; line: string; button?: string; onPress?: () => void };
  const view: Shown = user.urgent ? {
    tone: 'pink', title: 'Training is paused', line: `You reported: ${SYMPTOMS.find((x) => x.id === user.urgent!.symptom)!.label.toLowerCase()}. ${onStop(user.urgent.symptom).message}`,
    button: 'I have been checked', onPress: () => setChecking(true),
  } : active ? { tone: 'lime', title: 'Carry on', line: 'Your workout is still open.', button: 'Continue', onPress: () => router.push('/camera?go=1') }
    : done ? { tone: 'lilac', title: 'Done today', line: `Nice work, ${user.name}. Rest, eat well and sleep.` }
      : workout ? {
        tone: 'lime', title: FOCUS_NAMES[workout.focus], line: early ? `Planned for ${WEEKDAYS[weekday(workout.date)]}. Today is free, or start it now.` : minutes!,
        button: 'Start', onPress: () => act(async () => { await repo.startSession(workout.id, day); router.push('/camera?go=1'); }),
      } : { tone: 'grey', title: 'No workout planned', line: 'Add free days in Profile, under Weekly routine.' };

  const quick = (mode: 'lazy' | 'busy') => act(async () => { await repo.startQuick(mode, day); setAway(false); router.push('/camera?go=1'); });
  // Home and office workouts only show up once the user says they are not going to the gym.
  const gym = !user.urgent && !active && !done && workout?.place === 'gym';
  const notGoing = away && gym && (
    <>
      <T size="title">Not going to the gym?</T>
      <T>Do a short one instead. No equipment needed, and your gym workout stays in the plan.</T>
      {problem && <T live bold>{problem}</T>}
      <Button big kind="primary" title={`At home, ${LIMITS.lazyMinutes} minutes`} onPress={() => quick('lazy')} />
      <Button big title="At the office, 3 minutes" onPress={() => quick('busy')} />
      <Button kind="text" title="I’m going to the gym" onPress={() => setAway(false)} />
    </>
  );

  return (
    <Screen inTabs fill sheet={notGoing || (checking && (
      <>
        <T size="title">Have you been medically checked?</T>
        <T>Only continue if a medical professional has checked your symptom and said you can exercise.</T>
        {problem && <T live bold>{problem}</T>}
        <Button big kind="primary" title="Yes, continue" onPress={() => act(async () => { await repo.resolveUrgent(); await reload(); setChecking(false); })} />
        <Button kind="text" title="Not yet" onPress={() => setChecking(false)} />
      </>
    ))}>
      <T size="title">{WEEKDAYS[weekday(day)]}</T>
      {(error || (problem && !checking && !notGoing)) && <T live bold>{problem ?? error}</T>}
      <Card tone={view.tone} rings={{ right: 110, top: 250 }} style={{ flexGrow: 1, minHeight: 420, padding: 24 }}>
        <T size="display" style={{ fontSize: 34, lineHeight: 40 }}>{view.title}</T>
        <T style={{ fontSize: 18, lineHeight: 26 }}>{view.line}</T>
        <View style={{ flexGrow: 1, minHeight: user.urgent ? 20 : 230, alignItems: 'center', justifyContent: 'flex-end' }}>
          {!user.urgent && <Squatter height={230} shirt="#8C74F5" dumbbell={!!workout?.exercises.some((e) => exercise(e.exerciseId).usesWeight)} />}
        </View>
        {view.button && <Button big kind="dark" title={view.button} onPress={view.onPress!} />}
        <Button title="Open the camera" onPress={() => router.push('/camera')} />
        {gym && <View style={{ alignItems: 'center' }}><Button small title="Not going to the gym" onPress={() => { setProblem(null); setAway(true); }} /></View>}
      </Card>
    </Screen>
  );
}
