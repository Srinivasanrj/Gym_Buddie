import { exercise } from '@coachmate/exercises';
import { FOCUS_NAMES, goodChoice } from '@coachmate/rules';
import { useState } from 'react';
import { askServer, COACH_URL } from '../ai';
import type { PlanChange } from '../db/types';
import { today, useUser } from '../state';
import { Button, Card, T } from '../ui/components';
import { showDay } from '../ui/format';
import { AiConsent } from './AiConsent';

// The AI may choose between exercises the rules already allow. The user sees every change first, and nothing changes before a tap.
export function CoachChoices({ onSheet, onChanged }: { onSheet: (sheet: React.ReactNode) => void; onChanged: () => void }) {
  const { repo } = useUser(), [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null);
  const [offer, setOffer] = useState<(PlanChange & { why: string; swaps: string[] })[] | null>(null);
  if (!COACH_URL) return null;

  const ask = async () => {
    setBusy(true); setNote(null);
    try {
      const { facts, workouts } = await repo.getChoices(today());
      if (!workouts.length) { setNote('There is nothing left to choose this week or next week.'); return; }
      const sent = workouts.map((w, i) => ({ id: String(i + 1), focus: FOCUS_NAMES[w.focus], slots: w.slots }));
      const got = await askServer<{ workouts: { id: string; exercises: string[]; why: string }[] }>('/plan', { facts, workouts: sent }, { seconds: 50 });
      const changes = got.workouts.flatMap(({ id, exercises, why }) => {
        const w = workouts[Number(id) - 1];
        if (!w || !goodChoice(w.slots, exercises) || !repo.choiceFits(w, exercises)) return [];
        return [{ id: w.id, date: w.date, exercises, why, swaps: exercises.flatMap((x, i) => (x === w.slots[i].now ? [] : [`${exercise(w.slots[i].now).name} becomes ${exercise(x).name}`])) }];
      });
      if (changes.length) setOffer(changes); else setNote('The coach would keep your exercises as they are.');
    } catch (e) { console.error(e); setNote('The coach cannot be reached right now. Your plan stays as it is.'); } finally { setBusy(false); }
  };
  const start = async () => {
    if (await repo.aiAllowed()) return ask();
    onSheet(<AiConsent onDone={(yes) => { onSheet(null); if (yes) void ask(); }} />);
  };
  const use = async () => {
    try { const n = await repo.applyChoices(offer!, today()); setOffer(null); setNote(n ? 'Done. Your plan is updated.' : 'Nothing was changed.'); onChanged(); } catch (e) { console.error(e); setNote('That was not saved. Try again.'); }
  };
  return (
    <Card>
      <T size="heading">Exercises chosen by the coach</T>
      <T>The AI coach can swap exercises for similar ones that are safe for you. Sets, reps, rest and weights stay with fixed rules.</T>
      {offer?.map((w) => <T key={w.id}><T bold>{showDay(w.date)}: </T>{w.swaps.join('. ')}.{w.why ? ` ${w.why}` : ''}</T>)}
      {offer && <T size="small" dim>AI suggestion</T>}
      {note && <T live>{note}</T>}
      {offer ? <><Button kind="primary" title="Use these" onPress={use} /><Button title="Keep my plan" onPress={() => setOffer(null)} /></>
        : <Button title={busy ? 'Choosing…' : 'Ask the coach'} disabled={busy} onPress={() => { void start(); }} />}
    </Card>
  );
}
