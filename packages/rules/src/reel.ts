// Chooses what goes into a reel. Fixed rules only, and only from what was really counted and saved.
import { LIMITS } from '@coachmate/config';

// at: when the rep was counted, in seconds on the camera's clock. size: how far the body moved, 1 is just a whole rep.
export type RepMark = { at: number; seconds: number; size: number };
const middle = (list: number[]) => { const s = [...list].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

// The rep with the fullest movement. Among those that are about as full, the one closest to the pace of the set.
// It says nothing about form or safety. Returns its place in the list, or null when there is none.
export function bestRep(reps: readonly RepMark[]): number | null {
  if (!reps.length) return null;
  const pace = middle(reps.map((r) => r.seconds)), fullest = Math.max(...reps.map((r) => r.size));
  const off = (i: number) => Math.abs(reps[i].seconds - pace);
  return reps.map((_, i) => i).filter((i) => reps[i].size >= fullest * (1 - LIMITS.reel.sameSize)).reduce((a, b) => (off(b) < off(a) ? b : a));
}

export type ReelSet = { exerciseId: string; kg: number | null; reps: number; record: boolean; repMax: number };
// Which set to show first: a new record, then the most reps compared with the plan, then the later one.
export const setOrder = (a: ReelSet, b: ReelSet) => Number(b.record) - Number(a.record) || b.reps / b.repMax - a.reps / a.repMax;

export type WorkoutScore = { id: string; at: number; records: number; kg: number; reps: number };
// The best workout: most new records, then most weight moved, then most reps, then the newest.
export const bestWorkout = (list: readonly WorkoutScore[]): WorkoutScore | null =>
  list.filter((w) => w.reps > 0).reduce<WorkoutScore | null>((top, w) => (!top || (w.records - top.records || w.kg - top.kg || w.reps - top.reps || w.at - top.at) > 0 ? w : top), null);

// Clips that are in no reel are deleted after this time.
export const clipIsOld = (at: number, now: number) => now - at > LIMITS.reel.clipHours * 3_600_000;

// What the coach says over a reel. Fixed words around the saved numbers, short enough for the video.
export function reelLine(r: { title: string; scenes: readonly { name: string; line: string; note: string | null }[] }): string {
  const parts = r.scenes.slice(0, 3).map((s) => `${s.name}, ${s.line.replace(/ × (\d+)/, ', $1 reps')}.${s.note === 'New record' ? ' New record!' : ''}`).join(' ');
  return r.title === 'Best rep' ? `My best rep today. ${parts}` : `${r.title}, done. ${parts} See you next time.`;
}
