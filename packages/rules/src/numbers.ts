// Reads "3 sets of 12", "3x12", "15 reps" or "5 sets 10 reps mattum" from the user's own words, for when the AI forgets a number.
// Two different numbers for the same thing are left to the AI: 0 means not said, or not clear.
const one = (all: number[]) => (new Set(all).size === 1 ? all[0] : 0);
const TIME = String.raw`(?!\d|[.:]\d|\s*-?\s*(?:s|secs?|seconds?|m|mins?|minutes?|kg|kgs|kilos?|lbs?|days?|weeks?|exercises?)\b)`;

export function saidNumbers(text: string): { sets: number; reps: number } {
  const t = text.toLowerCase(), sets: number[] = [], reps: number[] = [];
  const take = (re: RegExp, into: (m: RegExpMatchArray) => void) => { for (const m of t.matchAll(re)) into(m); };
  take(/(?<![\d.])(\d{1,2})\s*-?\s*sets?\b/g, (m) => sets.push(Number(m[1])));
  take(new RegExp(String.raw`\bsets?\s+of\s+(\d{1,3})${TIME}`, 'g'), (m) => reps.push(Number(m[1])));
  take(/(?<![\d.])(\d{1,3})\s*-?\s*(?:reps?|repetitions?)\b/g, (m) => reps.push(Number(m[1])));
  take(new RegExp(String.raw`(?<![\d.])(\d{1,2})\s*[x×*]\s*(\d{1,3})${TIME}`, 'g'), (m) => { sets.push(Number(m[1])); reps.push(Number(m[2])); });
  return { sets: one(sets), reps: one(reps) };
}
