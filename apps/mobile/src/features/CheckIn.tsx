import { exercise } from '@coachmate/exercises';
import { askLine, CAUSES, checkInPlan, type CheckInAnswer } from '@coachmate/rules';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { CheckIn as Ask, Item } from '../db/types';
import { Button, Card, Chips, Dial, FONT, Screen, T } from '../ui/components';
import { clock } from '../ui/format';

const ANSWERS = [...CAUSES.map((x) => ({ value: x.id as CheckInAnswer, label: x.label as string })), { value: 'fine' as const, label: 'I feel fine' }];
type Props = { ask: Ask; item: Item; sheet: ReactNode; problem: string | null; onAnswer: (answer: CheckInAnswer) => void; onUnwell: () => void; onEnd: () => void };

// Shown when a workout is much harder than usual. The guess is only the first choice offered, never a statement.
export function CheckIn({ ask, item, sheet, problem, onAnswer, onUnwell, onEnd }: Props) {
  const [answer, setAnswer] = useState<CheckInAnswer | null>(ask.guess);
  const e = exercise(item.exerciseId), rest = ask.noticed === 'rest', plan = answer && checkInPlan(answer);
  const show = (n: number) => (rest ? clock(Math.round(n)) : String(Math.round(n)));
  return (
    <Screen sheet={sheet} footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        <Button big kind="primary" disabled={!answer} title={answer === 'pain' ? 'Skip this exercise' : answer === 'fine' ? 'Continue as planned' : 'Continue lighter'} onPress={() => { if (answer) onAnswer(answer); }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button kind="danger" title="I feel unwell" onPress={onUnwell} /></View>
          <View style={{ flex: 1 }}><Button title="End workout" onPress={onEnd} /></View>
        </View>
      </>
    )}>
      {ask.value !== null && ask.usual !== null && (
        <Card tone="pink" rings={{ right: 74, top: 74 }}>
          <T style={{ fontFamily: FONT.medium }}>{rest ? 'Rest between sets today' : `${e.name} today`}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T><T size="huge" style={{ fontSize: 48, lineHeight: 54 }}>{show(ask.value)}</T>{rest ? '' : e.measure === 'seconds' ? ' seconds' : ' reps'}</T>
            </View>
            <Dial big={show(ask.usual)} small="your usual" />
          </View>
        </Card>
      )}
      <T size="title" live>{askLine(ask.guess)}</T>
      <Chips columns={2} label="Reason" options={ANSWERS} selected={answer ? [answer] : []} onPress={setAnswer} />
      {plan && <Card tone="lilac"><T size="heading" live>{plan.plan}</T><T>{plan.why}</T></Card>}
    </Screen>
  );
}
