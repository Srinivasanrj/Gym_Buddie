import { LIMITS } from '@coachmate/config';
import { exercise } from '@coachmate/exercises';
import { customWorkout, minutesAsked, optionsFor, planDraft, SCREENING, type PlanInput, type PlannedExercise, type SymptomId } from '@coachmate/rules';
import { useRef, useState, type ReactNode } from 'react';
import { askWorkout, COACH_URL } from '../ai';
import { today, useApp } from '../state';
import { Button, T } from '../ui/components';

const WAIT = 30; // seconds for the AI. After that, the app's own rules make the workout
const NOBODY: PlanInput = { goal: 'health', experience: 'beginner', injuries: [], equipment: [], freeDays: [], training: 'gentle' }; // the health questions are not answered
export type Made = { id: string | null; title: string; exercises: PlannedExercise[] };
type Answer = { say: string } | { symptom: SymptomId | null } | null;

// "Plan a workout for me" on the camera page. It is for home unless the user says gym, and 10 minutes unless they name a time.
// talks: the user has agreed to the AI. Without it, or when it is slow, the workout is made by the app's own rules.
export function usePlanner(talks: boolean) {
  const { repo, user, reload } = useApp(), [made, setMade] = useState<Made | null>(null), turn = useRef(0), busy = useRef(false);
  // The one health question, before the first plan. Without an answer there are only gentle moves.
  const open = user !== null && !user.screened, [asking, setAsking] = useState(false), settle = useRef<(answer: boolean | null) => void>(() => {});
  const health = () => new Promise<boolean | null>((done) => { settle.current = (x) => { setAsking(false); done(x); }; setAsking(true); });
  const sheet: ReactNode = asking ? (
    <>
      <T size="title">Is any of this true for you?</T>
      {SCREENING.map((q) => <T key={q.id}>{q.text}</T>)}
      <Button big kind="primary" title="No, none of these" onPress={() => settle.current(true)} />
      <Button big title="Yes, at least one" onPress={() => settle.current(false)} />
      <Button kind="text" title="Not now" onPress={() => settle.current(null)} />
    </>
  ) : null;
  const byAi = async (text: string) => {
    const { facts, options } = await repo.getMaking(today()), gym = /\bgym\b/i.test(text), minutes = minutesAsked(text);
    return askWorkout(`${text}. One workout for today${gym ? '' : ', at home'}${minutes ? '' : `, ${LIMITS.lazyMinutes} minutes`}.`, facts, gym ? options : { gym: [], home: options.home }, user!.persona, WAIT);
  };
  const make = async (text: string): Promise<Answer> => {
    if (busy.current) return null;
    busy.current = true;
    const mine = turn.current++ + new Date().getDate();
    try {
      let next: Made | null = null, gentle = '';
      if (open) {
        const none = await health();
        if (none === null) gentle = ' These are gentle moves, because the health question is still open.';
        else { await repo.answerHealth(none, today()); await reload(); if (!none) gentle = ' I keep it gentle. Please check with a doctor before you train harder.'; }
      }
      if (user) {
        let ids: string[] = [];
        if (talks && COACH_URL) {
          try {
            const got = await byAi(text);
            if (got.danger) return { symptom: got.symptom };
            if (got.made) ids = await repo.addCustom([{ ...got.made, inDays: 0 }], today());
          } catch (e) { console.warn('The AI made no workout, so the app does', e); }
        }
        if (!ids.length) { const draft = await repo.draftFor(text, mine); if (draft) ids = await repo.addCustom([draft], today()); }
        const [w] = await repo.getMade(ids);
        if (w) next = { id: w.id, title: w.title!, exercises: w.exercises };
      } else {
        const draft = planDraft(text, NOBODY, mine), w = draft && optionsFor(NOBODY).home.length ? customWorkout(draft, NOBODY, today()) : null;
        if (w) next = { id: null, title: w.title, exercises: w.exercises };
      }
      if (!next) return { say: 'I have nothing that is safe for you right now, so let us leave it for today.' };
      setMade(next);
      const names = next.exercises.map((e) => exercise(e.exerciseId).name.toLowerCase()), few = names.slice(0, 4), more = names.length - few.length;
      return { say: `Your workout is ready. ${next.title}: ${more ? `${few.join(', ')}, and ${more} more` : few.length > 1 ? `${few.slice(0, -1).join(', ')} and ${few.at(-1)}` : few[0]}.${gentle} Say start, and I lead you through it.` };
    } finally { busy.current = false; }
  };
  return { made, make, sheet, asks: open, clear: () => setMade(null) };
}
