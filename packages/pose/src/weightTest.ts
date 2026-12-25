// Scores weight reading against what the user says is really written on the dumbbell.
export type WeightRun = { kind: 'camera' | 'photo'; realKg: number; readKg: number | null; sure: boolean };
export type WeightResult = 'right' | 'asked, right' | 'asked, wrong' | 'not read' | 'wrong';
// "wrong" is the only bad one: a wrong weight that would have been saved without asking.
export function weightResult({ realKg, readKg, sure }: WeightRun): WeightResult {
  if (readKg === null) return 'not read';
  const right = Math.abs(readKg - realKg) < 0.05;
  return sure ? (right ? 'right' : 'wrong') : right ? 'asked, right' : 'asked, wrong';
}
// Plain text for the user to share. No name and no pictures.
export function weightReport(device: string, runs: readonly WeightRun[]): string {
  const kg = (n: number | null) => (n === null ? 'nothing' : `${Math.round(n * 100) / 100} kg`), of = (r: WeightResult) => runs.filter((x) => weightResult(x) === r).length;
  return [`Gym Buddie weight test, ${device}`, ...runs.map((r, i) => `${i + 1}. ${r.kind}: ${weightResult(r)}. Read ${kg(r.readKg)}, really ${kg(r.realKg)}.`),
    `Total of ${runs.length}: right ${of('right')}, asked ${of('asked, right') + of('asked, wrong')}, not read ${of('not read')}, wrong without asking ${of('wrong')}.`].join('\n');
}
