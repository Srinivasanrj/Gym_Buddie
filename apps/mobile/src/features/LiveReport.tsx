import { exercise } from '@coachmate/exercises';
import { effort, formLine, LIVE } from '@coachmate/pose';
import type { LiveRow } from '../db/types';
import { Card, Row, T } from '../ui/components';
import { clock } from '../ui/format';

const EFFORT = { easy: 'steady to the end', working: 'slowing a little', limit: 'close to your limit' };
// What the camera saw in a session without a plan, in the order it happened.
export function LiveReport({ rows }: { rows: LiveRow[] }) {
  const counted = rows.filter((r) => exercise(r.exerciseId).measure === 'reps'), rests = rows.flatMap((r) => (r.rest === null ? [] : [r.rest])), hard = rows.filter((r) => effort(r.gaps) === 'limit').length, judged = rows.filter((r) => effort(r.gaps)).length;
  const groups: LiveRow[][] = [];
  for (const r of rows) { const g = groups.at(-1); if (g?.[0].exerciseId === r.exerciseId) g.push(r); else groups.push([r]); }
  return (
    <>
      <Card>
        <Row name="Sets" amount={String(rows.length)} />
        <Row name="Reps" amount={String(counted.reduce((n, r) => n + r.reps, 0))} />
        {rests.length > 0 && <Row name="Usual rest between sets" amount={clock(Math.round(rests.reduce((a, b) => a + b, 0) / rests.length))} />}
        {judged > 0 && <Row name="Sets close to your limit" amount={`${hard} of ${judged}`} />}
      </Card>
      {groups.map((g, i) => {
        const form = formLine(g.flatMap((r) => r.form));
        return (
          <Card key={i}>
            <T size="heading">{exercise(g[0].exerciseId).name}</T>
            {g.map((r, k) => { const e = effort(r.gaps); return <Row key={k} name={`Set ${k + 1}${r.rest === null ? '' : `, after ${clock(r.rest)} rest`}${e ? `, ${EFFORT[e]}` : ''}`} amount={exercise(r.exerciseId).measure === 'seconds' ? `${r.reps} s` : `${r.reps} reps`} />; })}
            {form && <T>{form}</T>}
          </Card>
        );
      })}
      <T size="small" dim>Counted by the camera. Effort is judged only from how much your last reps slowed down, in sets of {LIVE.from + 1} reps or more. The camera does not know your weights.</T>
    </>
  );
}
