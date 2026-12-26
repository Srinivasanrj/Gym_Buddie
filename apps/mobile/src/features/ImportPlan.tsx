import { exercise } from '@coachmate/exercises';
import { picksFrom } from '@coachmate/rules';
import { useState, type ReactNode } from 'react';
import { sendFile, COACH_URL } from '../ai';
import type { PlanChange } from '../db/types';
import { pickPlan } from '../platform/planFile';
import { today, useUser } from '../state';
import { Button, Card, T } from '../ui/components';
import { showDay } from '../ui/format';
import { AiConsent } from './AiConsent';

type Found = { written: string; id: string | null };
type Offer = { found: Found[]; changes: (PlanChange & { swaps: string[] })[]; used: Set<string> };

// Reads a trainer's written plan with Sarvam Document AI, and offers its exercises where the safety rules allow them. Nothing changes before a tap.
export function ImportPlan({ onSheet, onChanged }: { onSheet: (sheet: ReactNode) => void; onChanged: () => void }) {
  const { repo } = useUser(), [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null), [offer, setOffer] = useState<Offer | null>(null);
  if (!COACH_URL) return null;

  const read = async () => {
    setNote(null); setOffer(null);
    let file: Uint8Array<ArrayBuffer> | null;
    try { file = await pickPlan(); } catch (e) { return setNote(e instanceof Error ? e.message : 'That file could not be opened.'); }
    if (!file) return;
    setBusy(true);
    try {
      const { exercises: found } = await sendFile<{ exercises: Found[] }>('/import', file, 'application/octet-stream', { seconds: 130 });
      const wanted = [...new Set(found.flatMap((f) => (f.id ? [f.id] : [])))];
      if (!found.length) return setNote('I found no exercises in it. Try a sharper photo, taken from straight above.');
      const { workouts } = await repo.getChoices(today()), used = new Set<string>();
      const changes = workouts.flatMap((w) => {
        // One swap at a time, so a workout that would get too long still gets the others.
        let picks = w.slots.map((s) => s.now);
        for (const id of wanted) { const next = picksFrom(w.slots.map((s, i) => ({ ...s, now: picks[i] })), [...picks.filter((p) => wanted.includes(p)), id]); if (repo.choiceFits(w, next)) picks = next; }
        for (const p of picks) if (wanted.includes(p)) used.add(p);
        const swaps = picks.flatMap((x, i) => (x === w.slots[i].now ? [] : [`${exercise(w.slots[i].now).name} becomes ${exercise(x).name}`]));
        return swaps.length ? [{ id: w.id, date: w.date, exercises: picks, swaps }] : [];
      });
      setOffer({ found, changes, used });
    } catch (e) { console.warn('The plan was not read', e); setNote('The plan could not be read right now. Your own plan stays as it is.'); } finally { setBusy(false); }
  };
  const start = async () => {
    if (await repo.aiAllowed()) return read();
    // A tap is needed to open the photo picker, so the user taps again after agreeing.
    onSheet(<AiConsent onDone={(yes) => { onSheet(null); if (yes) setNote('Thank you. Now choose your photo.'); }} />);
  };
  const use = async () => {
    try { const n = await repo.applyChoices(offer!.changes, today()); setOffer(null); setNote(n ? 'Done. Your plan is updated.' : 'Nothing was changed.'); onChanged(); } catch (e) { console.error(e); setNote('That was not saved. Try again.'); }
  };
  const why = (f: Found) => (!f.id ? 'not in Gym Buddie yet' : offer!.used.has(f.id) ? `in your plan as ${exercise(f.id).name}` : `${exercise(f.id).name} does not fit your free days, equipment or areas to protect`);
  return (
    <Card>
      <T size="heading">Bring a trainer’s plan</T>
      <T>Choose a photo of a written plan, in English or an Indian language. I use its exercises where they are safe for you. Sets, reps, rest and weights stay with fixed rules.</T>
      <T size="small" dim>The photo goes to Sarvam AI to be read. Cover names and phone numbers first.</T>
      {busy && <T live>Reading your plan…</T>}
      {offer && <T bold>I found {offer.found.length} {offer.found.length === 1 ? 'exercise' : 'exercises'}:</T>}
      {offer?.found.map((f, i) => <T key={i}>• {f.written}: {why(f)}</T>)}
      {offer?.changes.map((w) => <T key={w.id}><T bold>{showDay(w.date)}: </T>{w.swaps.join('. ')}.</T>)}
      {offer && !offer.changes.length && <T live>There is nothing to change in your next workouts.</T>}
      {offer && <T size="small" dim>Read by AI. Check it before you use it.</T>}
      {note && <T live>{note}</T>}
      {offer?.changes.length ? <><Button kind="primary" title="Use these" onPress={() => { void use(); }} /><Button title="Keep my plan" onPress={() => setOffer(null)} /></>
        : <Button title={busy ? 'Reading…' : 'Choose a photo'} disabled={busy} onPress={() => { void start(); }} />}
    </Card>
  );
}
