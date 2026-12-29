import { exercise } from '@coachmate/exercises';
import { formLine } from '@coachmate/pose';
import { onStop, outcome, replyProblem, summaryLine, SYMPTOMS, type SymptomId } from '@coachmate/rules';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { askServer, COACH_URL } from '../../ai';
import { useLoad } from '../../features/useLoad';
import { getClips, hasClips } from '../../platform/clips';
import { LiveReport } from '../../features/LiveReport';
import { WorkoutNote } from '../../features/WorkoutNote';
import { useUser } from '../../state';
import { Button, Card, Screen, T } from '../../ui/components';
import { showSet } from '../../ui/format';

const NOTES = { pending: 'Not started', skipped: 'Skipped', pain: 'Stopped because of pain', unsafe: 'Stopped to stay safe' };

export default function Summary() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, user } = useUser(), router = useRouter();
  const { data, error } = useLoad(useCallback(async () => ({ session: await repo.getSession(id), reel: hasClips && await repo.getReel(id) !== null, live: await repo.getLiveReport(id), clips: (await repo.getClipWorkouts([id])).length ? (await getClips(id)).length : 0 }), [repo, id]));
  const s = data?.session;
  const symptom = SYMPTOMS.find((x) => x.id === s?.endReason)?.id as SymptomId | undefined;
  const pain = s?.items.some((i) => i.status === 'pain') ?? false;
  const minutes = s?.endedAt ? Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000)) : 0;
  const line = s && summaryLine({
    sets: s.items.reduce((n, i) => n + i.logs.length, 0), exercises: s.items.filter((i) => i.logs.length).length,
    outcome: outcome(s.items.map((i) => ({ ...i, logged: i.logs.length }))), stoppedForSafety: symptom !== undefined || pain,
  }, user.coachStyle);

  // A few words from the AI, only if the user agreed, and never after pain or a symptom. The fixed line above is always there.
  const [sheet, setSheet] = useState<ReactNode>(null), [words, setWords] = useState<string | null>(null);
  const ask = !!s && s.endedAt !== null && s.coachNote === null && !symptom && !pain && s.items.some((i) => i.logs.length) && COACH_URL !== null;
  useEffect(() => {
    if (!ask) return;
    let gone = false;
    (async () => {
      if (!await repo.aiAllowed()) return;
      const facts = await repo.getSummaryFacts(id), { summary } = await askServer<{ summary: string }>('/summary', { style: user.coachStyle, facts, language: await repo.coachLanguage() }, { workout: id, seconds: 50 });
      if (replyProblem(summary, facts)) return;
      await repo.saveCoachNote(id, summary);
      if (!gone) setWords(summary);
    })().catch((e) => console.warn('No summary from the coach', e));
    return () => { gone = true; };
  }, [ask, id, repo, user.coachStyle]);
  const note = words ?? s?.coachNote;

  return (
    <Screen sheet={sheet} footer={<Button big kind="primary" title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}>
      {error && <T>{error}</T>}
      {data && !s && <T size="title">This workout was not found.</T>}
      {symptom && <Card tone="pink"><T size="heading">{onStop(symptom).title}</T><T>{onStop(symptom).message}</T></Card>}
      {s && (
        <Card tone="lime" rings={{ right: 60, top: 80 }}>
          <T size="title">{s.kind === 'free' ? 'Good session. Here is everything I saw.' : line}</T>
          <T bold>{minutes} {minutes === 1 ? 'minute' : 'minutes'}</T>
          {s.kind !== 'plan' && s.kind !== 'free' && <T>Guided by voice. These are the numbers I led, not measured, so they do not change your records or weights.</T>}
          {s.lightened && <T>Today was a hard day, so it will not count against your next weights.</T>}
        </Card>
      )}
      {note && !symptom && !pain && <Card><T live>{note}</T><T size="small" dim>AI reply</T></Card>}
      {s && s.endedAt !== null && !symptom && <WorkoutNote sessionId={id} onSheet={setSheet} />}
      {!!data?.clips && (
        <Card tone="lilac">
          <T size="heading">Your best clips</T>
          <T>A reel with only the best moments of this workout. Nothing else is in it.</T>
          <Button kind="dark" title="See my best clips" onPress={() => router.push({ pathname: '/reel/best', params: { id } })} />
        </Card>
      )}
      {data?.reel && (
        <Card tone="lilac">
          <T size="heading">Make a reel</T>
          <T>A short video of this workout, made on this device.</T>
          <Button kind="dark" title="See my reel" onPress={() => router.push(`/reel/${id}`)} />
        </Card>
      )}
      {s?.kind === 'free' && <LiveReport rows={data!.live} />}
      {s?.kind !== 'free' && s?.items.map((i) => (
        <Card key={i.id}>
          <T bold>{exercise(i.exerciseId).name}</T>
          {i.logs.length > 0 && <T>{i.logs.map((l) => showSet(l, i.exerciseId, user.units)).join(', ')}</T>}
          {formLine(i.logs.flatMap((l) => l.form ?? [])) && <T>{formLine(i.logs.flatMap((l) => l.form ?? []))}</T>}
          {(i.status !== 'pending' || i.logs.length === 0) && <T dim>{NOTES[i.status]}</T>}
        </Card>
      ))}
    </Screen>
  );
}
