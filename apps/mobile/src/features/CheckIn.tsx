import { exercise } from '@coachmate/exercises';
import { askLine, CAUSES, checkInPlan, type CheckInAnswer } from '@coachmate/rules';
import { useState } from 'react';
import type { CheckIn as Ask, Item } from '../db/types';
import { Button, Chips, T } from '../ui/components';
import { clock } from '../ui/format';

const ANSWERS = [...CAUSES.map((x) => ({ value: x.id as CheckInAnswer, label: x.label as string })), { value: 'fine' as const, label: 'I feel fine' }];
type Props = { ask: Ask; item: Item; onAnswer: (answer: CheckInAnswer) => void; onUnwell: () => void };

// Asked over the camera when a workout is much harder than usual. The guess is only the first choice offered, never a statement.
export function CheckIn({ ask, item, onAnswer, onUnwell }: Props) {
  const [answer, setAnswer] = useState<CheckInAnswer | null>(ask.guess);
  const rest = ask.noticed === 'rest', plan = answer && checkInPlan(answer);
  const show = (n: number) => (rest ? clock(Math.round(n)) : `${Math.round(n)} ${exercise(item.exerciseId).measure === 'seconds' ? 'seconds' : 'reps'}`);
  return (
    <>
      <T size="title" live>{askLine(ask.guess)}</T>
      {ask.value !== null && ask.usual !== null && <T>{rest ? 'Rest between sets' : exercise(item.exerciseId).name}: {show(ask.value)} today, usually {show(ask.usual)}.</T>}
      <Chips columns={2} label="Reason" options={ANSWERS} selected={answer ? [answer] : []} onPress={setAnswer} />
      {plan && <T live>{plan.plan} {plan.why}</T>}
      <Button big kind="primary" disabled={!answer} title={answer === 'pain' ? 'Skip this exercise' : answer === 'fine' ? 'Continue as planned' : 'Continue lighter'} onPress={() => { if (answer) onAnswer(answer); }} />
      <Button kind="danger" title="I feel unwell" onPress={onUnwell} />
    </>
  );
}
