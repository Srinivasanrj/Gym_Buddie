// What the AI cost, for each workout. Only amounts are written down, never what anyone wrote or said.
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SARVAM } from './config.ts';

export type Used = { model: string; input?: number; cached?: number; output?: number; audioSeconds?: number; characters?: number; pages?: number; dubSeconds?: number };
export type Entry = Used & { at: string; workout: string; rupees: number };
export type Spend = (used: Used) => void;
export const USAGE_FILE = fileURLToPath(new URL('../data/usage.jsonl', import.meta.url));

export function rupees(u: Used, price = SARVAM.rupees): number {
  const cached = Math.min(u.cached ?? 0, u.input ?? 0);
  if (u.model === SARVAM.models.sort) return ((u.input ?? 0) * price.prismPerMillion) / 1e6;
  const tokens = u.model.startsWith('glm') ? price.glm : price.perMillion;
  return (((u.input ?? 0) - cached) * tokens.input + cached * tokens.cached + (u.output ?? 0) * tokens.output) / 1e6
    + ((u.audioSeconds ?? 0) / 60) * (u.model === 'dictate' ? price.dictatePerMinute : price.perAudioMinute) + ((u.characters ?? 0) / 1000) * (u.model === 'bulbul:v3' ? price.bulbulV3PerThousand : price.perThousandCharacters) + (u.pages ?? 0) * price.perPage
    + ((u.dubSeconds ?? 0) / 60) * price.perDubMinute;
}
// The app sends the random id of the open workout. Anything else counts as "no workout".
export const workoutId = (x: unknown) => (typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x) ? x : 'no workout');
let last: Promise<unknown> = Promise.resolve();
export function fileLog(file = USAGE_FILE) {
  return (entry: Entry) => { last = last.then(async () => { await mkdir(dirname(file), { recursive: true }); await appendFile(file, `${JSON.stringify(entry)}\n`); }).catch((e) => console.error('Usage was not saved:', e)); };
}
export function report(entries: Entry[]) {
  const by = new Map<string, { workout: string; day: string; tokensIn: number; tokensOut: number; audioMinutes: number; characters: number; rupees: number }>();
  for (const e of entries) {
    const r = by.get(e.workout) ?? { workout: e.workout, day: e.at.slice(0, 10), tokensIn: 0, tokensOut: 0, audioMinutes: 0, characters: 0, rupees: 0 };
    r.tokensIn += e.input ?? 0; r.tokensOut += e.output ?? 0; r.audioMinutes += (e.audioSeconds ?? 0) / 60; r.characters += e.characters ?? 0; r.rupees += e.rupees;
    by.set(e.workout, r);
  }
  return [...by.values()].map((r) => ({ ...r, audioMinutes: Number(r.audioMinutes.toFixed(2)), rupees: Number(r.rupees.toFixed(3)) }));
}
// npm run usage
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = await readFile(USAGE_FILE, 'utf8').catch(() => '');
  if (!text) console.log('Nothing has been used yet.');
  else console.table(report(text.trim().split('\n').map((l) => JSON.parse(l) as Entry)));
}
