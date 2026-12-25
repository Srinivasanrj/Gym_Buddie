// Decides which weight is written on a dumbbell. Several pictures must agree. Anything doubtful is asked, never guessed.
import type { Text } from './reader.ts';

export type Unit = 'kg' | 'lb';
export type Read = { value: number; unit: Unit | null; sure: number };
const LB = 2.2046226, MOST_KG = 100, SAME = 0.03, UNCLEAR = 0.6; // "10 kg" and "22 lb" are the same dumbbell
const inKg = (r: Read, units: Unit) => ((r.unit ?? units) === 'kg' ? r.value : r.value / LB);
const UNIT = /^(KGS?|KILOS?|LBS?|POUNDS?)$/, unitOf = (x: string): Unit => (x.startsWith('K') ? 'kg' : 'lb');

function possible(value: number, unit: Unit | null) {
  const most = unit === 'kg' ? MOST_KG : MOST_KG * LB;
  return value >= 0.5 && value <= most && Number.isInteger(value * 4);
}
// Every weight in one picture. Only whole words count, so a year or a model number is not a weight.
export function weightsIn(texts: readonly Text[]): Read[] {
  const out: Read[] = [], units = new Set<Unit>();
  for (const { text, sure } of texts) {
    if (sure < UNCLEAR) continue;
    const words = text.toUpperCase().replace(/(\d)\s*[,.·]\s*(?=\d)/g, '$1.').replace(/(\d)(?=[A-Z])/g, '$1 ').replace(/([A-Z])(?=\d)/g, '$1 ').replace(/\bK\s+G\b/g, 'KG').split(/[\s/|()]+/).filter(Boolean);
    const numbers = words.filter((x) => /^\d{1,3}(\.\d{1,2})?$/.test(x));
    if (words.some((x) => !UNIT.test(x) && !numbers.includes(x))) { continue; }
    if (!numbers.length) { for (const u of words) units.add(unitOf(u)); continue; }
    for (let i = 0; i < words.length; i++) {
      if (!numbers.includes(words[i])) continue;
      const near = [words[i + 1], numbers.length === 1 ? words[i - 1] : undefined].find((x) => x && UNIT.test(x)), value = Number(words[i]), unit = near ? unitOf(near) : null;
      if (!/^0\d/.test(words[i]) && possible(value, unit)) out.push({ value, unit, sure });
    }
  }
  // "10" and "KG" are often found as two pieces.
  const bare = out.filter((r) => r.unit === null);
  if (bare.length === 1 && units.size === 1) { const [u] = units; if (possible(bare[0].value, u)) bare[0].unit = u; }
  return out;
}
// The one weight in the picture, or null if there is none, or more than one dumbbell.
export function weightIn(texts: readonly Text[], units: Unit): Read | null {
  const all = weightsIn(texts), first = all.find((r) => r.unit === units) ?? all.find((r) => r.unit) ?? all[0];
  return first && all.every((r) => Math.abs(inKg(r, units) - inKg(first, units)) <= inKg(first, units) * SAME) ? first : null;
}

// Numbers that easily become another one: a decimal point that is hard to see (2.5 and 25), or a dumbbell held upside down (6 and 9).
export function mistakable({ value, unit }: Read): boolean {
  if (Number.isInteger(value) && value >= 10 && value % 10 === 5) return true;
  const turn: Record<string, string> = { 0: '0', 6: '9', 8: '8', 9: '6' }, over = [...String(value)].reverse().map((d) => turn[d]);
  return !over.includes(undefined as never) && !/^0/.test(over.join('')) && Number(over.join('')) !== value && possible(Number(over.join('')), unit ?? 'kg');
}

const LOOK = 8, AGREE = 4, SHARE = 0.75, CLEAR = 0.8, JUMP = 1.5;
export const GIVE_UP = 12; // seconds
export type WeightEnd = { kg: number; sure: boolean; confidence: number; from: 'read' | 'known' } | { kg: null; sure: false };

export class WeightReader {
  end: WeightEnd | null = null;
  seen: Read | null = null; // the latest number, to show the user that something is happening
  private readonly units: Unit;
  private readonly knownKg: number | null;
  private readonly reads: Read[] = [];
  private from: number | null = null;

  constructor(units: Unit, knownKg: number | null) { this.units = units; this.knownKg = knownKg; }

  picture(texts: readonly Text[], t: number) {
    if (this.end) return;
    this.from ??= t;
    const read = weightIn(texts, this.units);
    this.seen = read;
    if (read) {
      this.reads.push(read); if (this.reads.length > LOOK) this.reads.shift();
      const same = this.reads.filter((r) => Math.abs(this.kg(r) - this.kg(read)) < 0.01), mean = same.reduce((n, r) => n + r.sure, 0) / same.length, share = same.length / this.reads.length;
      if (same.length >= AGREE && share >= SHARE && mean >= CLEAR) {
        const kg = this.kg(read), known = this.knownKg !== null && Math.abs(kg - this.knownKg) < 0.05, withUnit = same.filter((r) => r.unit).length * 2 > same.length;
        const jump = this.knownKg !== null && (kg > this.knownKg * JUMP || kg < this.knownKg / JUMP);
        this.end = { kg: known ? this.knownKg! : kg, sure: known || (withUnit && !mistakable(read) && !jump), confidence: Math.round(mean * share * 100) / 100, from: 'read' };
        return;
      }
    }
    this.tick(t);
  }
  // After a while the last weight is offered instead. Without one, the user types it.
  tick(t: number) { if (this.end) return; this.from ??= t; if (t - this.from >= GIVE_UP) this.end = this.knownKg === null ? { kg: null, sure: false } : { kg: this.knownKg, sure: false, confidence: 0, from: 'known' }; }
  private kg(r: Read) { return Math.round(inKg(r, this.units) * 1000) / 1000; }
}
