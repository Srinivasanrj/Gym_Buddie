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

export type ClipScore = { exerciseId: string; at: number; size: number; seen: number; record: boolean };
// Only the best clips: the best one of each exercise, and more of the same when there are few exercises. A clip in which the body is not clearly seen is only used when there is nothing better.
// Best: a new record, then the fullest movement, then the newest. The very best opens the reel, and the others follow in the order they were done.
export function bestClips<C extends ClipScore>(clips: readonly C[]): C[] {
  const { most, few, clear } = LIMITS.reel.best, good = clips.filter((c) => c.seen >= clear);
  const ranked = [...(good.length ? good : clips)].sort((a, b) => Number(b.record) - Number(a.record) || b.size - a.size || b.at - a.at);
  const tops = ranked.filter((c, i) => ranked.findIndex((x) => x.exerciseId === c.exerciseId) === i).slice(0, most);
  const [first, ...rest] = [...tops, ...ranked.filter((c) => !tops.includes(c)).slice(0, Math.max(0, few - tops.length))];
  return first ? [first, ...rest.sort((a, b) => a.at - b.at)] : [];
}

// Clips that are in no reel are deleted after this time.
export const clipIsOld = (at: number, now: number) => now - at > LIMITS.reel.clipHours * 3_600_000;

// What the coach says over a reel. Fixed words around the saved numbers, short enough for the video.
export function reelLine(r: { title: string; scenes: readonly { name: string; line: string; note: string | null }[] }): string {
  const parts = r.scenes.slice(0, 3).map((s) => `${s.name}, ${s.line.replace(/ × (\d+)/, ', $1 reps')}.${s.note === 'New record' ? ' New record!' : ''}`).join(' ');
  return r.title === 'Best rep' ? `My best rep today. ${parts}` : `${r.title}, done. ${parts} See you next time.`;
}
