import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAMERA_PHRASES, FORM_PHRASES } from '@coachmate/pose';
import { EXERCISES } from '@coachmate/exercises';
import { GUIDE_PHRASES, phrasesOf, guide, quickLine, sentences } from '@coachmate/rules';

for (const [who, name] of [['bro', 'voicePack'], ['bestie', 'voicePackBestie']] as const) {
  const file = new URL(`../src/platform/${name}.ts`, import.meta.url);
  const pack = new Map([...readFileSync(file, 'utf8').matchAll(/^ {2}(".*"): require\('(.+)'\),$/gm)].map((m) => [JSON.parse(m[1]) as string, m[2]]));
  const missing = (text: string) => (pack.has(text) ? [] : sentences(text).filter((s) => !pack.has(s)));

  test(`${who}: every recorded sentence has its sound`, () => {
    assert.ok(pack.size > 300);
    for (const [text, path] of pack) assert.ok(existsSync(new URL(path, file)), text);
  });
  // If this fails: record the new lines, see training/voice/record.py.
  test(`${who}: every line the app can say was recorded`, () => {
    const modes = (['lazy', 'busy', 'tired'] as const).flatMap((m) => (['friendly', 'strict', 'funny'] as const).map((s) => quickLine(m, s)));
    const guided = EXERCISES.flatMap((e) => [true, false].flatMap((first) => [1, 2].flatMap((setNumber) => [10, 30].flatMap((amount) => guide(e, { amount, setNumber, sets: 3, restBefore: 30, first }).cues.map((c) => c.say)))));
    assert.deepEqual([...new Set([...CAMERA_PHRASES, ...FORM_PHRASES, ...phrasesOf(who), ...GUIDE_PHRASES, ...modes, ...guided, ...EXERCISES.map((e) => e.steps.join(' '))].flatMap(missing))], []);
  });
}
