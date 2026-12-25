// Where a workout is up to. Worked out from what was logged, so it survives closing the app.
export type SessionItem = { exerciseId: string; sets: number; logged: number; status: 'pending' | 'skipped' | 'pain' | 'unsafe' };
export type NextStep = { index: number; setNumber: number } | null;

export const itemDone = (i: SessionItem) => i.status !== 'pending' || i.logged >= i.sets;

// null when nothing is left to do.
export function nextStep(items: SessionItem[]): NextStep {
  const index = items.findIndex((i) => !itemDone(i));
  return index < 0 ? null : { index, setNumber: items[index].logged + 1 };
}

export type Outcome = 'done' | 'partial' | 'nothing';
export function outcome(items: SessionItem[]): Outcome {
  if (items.every((i) => i.logged === 0)) return 'nothing';
  return items.every((i) => i.logged >= i.sets) ? 'done' : 'partial';
}
