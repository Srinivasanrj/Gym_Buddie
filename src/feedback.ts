// "That was wrong": fixes the saved set and relaxes the rule that misjudged it, within safe bounds.
import { bounded, cueFor, EXERCISES, type ExerciseId, type Profile } from './engine.ts';
import type { SetRecord } from './coach.ts';

// A fault id, 'partial' (a full rep was called too small), 'missed' or 'extra'.
export type Report = string;

export function reportOptions(set: SetRecord): { report: Report; label: string }[] {
  const wrong = Object.keys(set.faults).filter((f) => set.faults[f] > 0)
    .map((f) => ({ report: f, label: `“${cueFor(set.exercise, f)}” was wrong` }));
  const count = [{ report: 'missed', label: 'You missed a rep' }];
  if (set.reps > 0) count.push({ report: 'extra', label: 'You counted a rep I did not do' });
  return [...wrong, ...count];
}

export function correctSet(set: SetRecord, report: Report): SetRecord {
  let repFaults = set.repFaults ?? [];
  const partial = set.faults.partial ?? 0;
  if (report === 'missed') repFaults = [...repFaults, []];
  else if (report === 'extra') repFaults = repFaults.slice(0, -1);
  else if (report === 'partial') repFaults = [...repFaults, ...Array.from({ length: partial }, () => [])];
  else repFaults = repFaults.map((rep) => rep.filter((f) => f !== report));

  const faults: Record<string, number> = {};
  for (const f of repFaults.flat()) faults[f] = (faults[f] ?? 0) + 1;
  if (partial && report !== 'partial') faults.partial = partial;
  return { ...set, repFaults, faults, reps: repFaults.length, clean: repFaults.filter((f) => f.length === 0).length };
}

// changed is false when the rule is already as loose (or, for extra reps, as strict) as it may be.
export function adjustProfile(id: ExerciseId, profile: Profile, report: Report): { profile: Profile; changed: boolean } {
  const ex = EXERCISES[id], step = (ex.target - ex.rest) * 0.06;
  const next = { ...profile, limits: { ...profile.limits }, reports: { ...profile.reports, [report]: (profile.reports[report] ?? 0) + 1 } };
  if (report === 'missed') { next.rest += step; next.target -= step; }
  else if (report === 'extra') { next.rest -= step; next.target += step; }
  else if (report === 'partial') next.target -= step;
  else if (report === 'fast') next.fastest -= 0.1;
  else next.limits[report] += 3;
  const result = bounded(id, next);
  const rules = (p: Profile) => JSON.stringify([p.rest, p.target, p.fastest, p.limits]);
  return { profile: result, changed: rules(result) !== rules(profile) };
}
