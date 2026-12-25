// Short coach messages for Today and the summary. Written by hand and based only on real numbers.
export type CoachStyle = 'friendly' | 'strict' | 'funny';
type Lines = Record<CoachStyle, string>;

export type TodayFacts = { name: string; workout: { focus: string; minutes: number } | null; inProgress: boolean; doneToday: boolean; resting: boolean };
export function todayLine(f: TodayFacts, style: CoachStyle): string {
  // Being tired or unwell is never joked about or pushed against.
  if (f.resting && !f.inProgress) return `Rest today, ${f.name}. Drink some water and get to bed early.`;
  const w = f.workout;
  const lines: Lines = f.inProgress
    ? { friendly: `Welcome back, ${f.name}. Your workout is saved. Pick up where you left off.`, strict: `${f.name}, you have a workout open. Finish it.`, funny: `${f.name}, your workout has been waiting. It did not start without you. Carry on.` }
    : f.doneToday
      ? { friendly: `Nice work today, ${f.name}. Rest, eat well and sleep.`, strict: `Work done, ${f.name}. Now recover properly.`, funny: `Done for today, ${f.name}. The sofa is now officially training equipment.` }
      : w
        ? { friendly: `Hi ${f.name}. ${w.focus} today, about ${w.minutes} minutes. Ready when you are.`, strict: `${f.name}. ${w.focus}, ${w.minutes} minutes. Start now.`, funny: `Hi ${f.name}. ${w.focus} today: ${w.minutes} minutes, shorter than most meetings. Shall we?` }
        : { friendly: `No workout planned today, ${f.name}. Enjoy the rest.`, strict: `Rest day, ${f.name}. Rest is part of the plan.`, funny: `Rest day, ${f.name}. Your only task: do not reply to email from bed.` };
  return lines[style];
}

export type SummaryFacts = { sets: number; exercises: number; outcome: 'done' | 'partial' | 'nothing'; stoppedForSafety: boolean };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function summaryLine(f: SummaryFacts, style: CoachStyle): string {
  // Safety is never joked about, whatever the style.
  if (f.stoppedForSafety) return 'Stopping was the right decision. Look after yourself first. Your plan can wait.';
  if (f.outcome === 'nothing') return 'No sets this time, and that is fine. Your next workout is on the plan.';
  const did = `${plural(f.sets, 'set')} across ${plural(f.exercises, 'exercise')}`;
  if (f.outcome === 'partial') return { friendly: `You did ${did}. That still counts. Drink some water.`, strict: `${did} logged. Finish the full list next time.`, funny: `${did} done. A partial download still counts. Drink some water.` }[style];
  return { friendly: `Every set done: ${did}. That is real effort. Rest well.`, strict: `Complete: ${did}. Good work. Recover well.`, funny: `${did}, all finished. Zero bugs reported. Go and rest.` }[style];
}

// The short line on today's workout card.
export function startLine(style: CoachStyle): string {
  return { friendly: 'Ready when you are.', strict: 'Start now. No waiting.', funny: 'Shorter than most meetings.' }[style];
}
