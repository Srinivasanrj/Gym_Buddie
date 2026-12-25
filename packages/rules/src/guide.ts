// Turns one set into spoken cues, so a short workout can be followed without touching the phone.
// The voice sets the pace. It does not see or check the movement.
import { LIMITS } from '@coachmate/config';
import type { Exercise } from '@coachmate/exercises';

// The short lines used in every guided workout, so they can be stored as sound.
export const GUIDE_PHRASES = ['Rest.', 'Ten seconds left.', 'Go.', 'Halfway.', 'Halfway. Swap sides.', 'Five seconds.', 'Done.'];

export type Phase = { kind: 'rest' | 'ready' | 'work'; from: number; to: number };
export type Guide = { phases: Phase[]; cues: { at: number; say: string }[]; workEnd: number; total: number }; // seconds
export type GuideSet = { amount: number; setNumber: number; sets: number; restBefore: number; first: boolean };

const PER_REP = LIMITS.secondsPerRep, SWAP = 5;
const speaking = (text: string) => Math.ceil(text.split(/\s+/).length / 2.4); // seconds to say it calmly

export function guide(e: Pick<Exercise, 'name' | 'steps' | 'measure' | 'perSide'>, s: GuideSet): Guide {
  const cues: Guide['cues'] = [], phases: Phase[] = [];
  let t = 0;
  const say = (at: number, text: string) => cues.push({ at, say: text });
  const phase = (kind: Phase['kind'], seconds: number) => { phases.push({ kind, from: t, to: t + seconds }); t += seconds; };
  if (s.restBefore > 0) {
    say(0, 'Rest.');
    if (s.restBefore >= 20) say(s.restBefore - 10, 'Ten seconds left.');
    phase('rest', s.restBefore);
  }
  const amount = e.measure === 'seconds' ? `${s.amount} seconds` : `${s.amount} reps${e.perSide ? ' on each side' : ''}`;
  const intro = s.setNumber > 1 ? `Set ${s.setNumber} of ${s.sets}. ${amount}.`
    : `${s.first ? 'Let’s start. Stop at any time if something hurts. First' : 'Next'}: ${e.name}. ${e.steps[0]} ${e.steps[1] ?? ''} ${amount}.`.replace(/ {2,}/g, ' ');
  say(t, intro);
  phase('ready', speaking(intro) + 3);
  say(t, 'Go.');
  const start = t;
  if (e.measure === 'seconds') {
    if (s.amount >= 20) say(t + Math.round(s.amount / 2), e.steps.some((x) => /halfway/i.test(x)) ? 'Halfway. Swap sides.' : 'Halfway.');
    if (s.amount >= 15) say(t + s.amount - 5, 'Five seconds.');
    t += s.amount;
  } else for (const side of e.perSide ? [1, 2] : [1]) {
    for (let n = 1; n < s.amount; n++) say(t + n * PER_REP, String(n));
    t += s.amount * PER_REP;
    if (e.perSide && side === 1) { say(t, `${s.amount}. Swap sides.`); t += SWAP; }
  }
  phases.push({ kind: 'work', from: start, to: t });
  say(t, 'Done.');
  return { phases, cues, workEnd: t, total: t + 2 };
}
