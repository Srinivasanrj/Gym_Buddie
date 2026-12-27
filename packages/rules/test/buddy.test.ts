import test from 'node:test';
import assert from 'node:assert/strict';
import { BUDDY, BUDDY_AS, BUDDY_PHRASES, personaInText, buddyLines, buddyTurn, sentences, softVoice, wantsQuiet, urgentInText } from '../src/index.ts';

test('every line is different, short, kind and safe to say', () => {
  assert.equal(new Set(BUDDY_PHRASES).size, BUDDY_PHRASES.length);
  for (const p of BUDDY_PHRASES) {
    assert.ok(p.split(' ').length <= 24, p);
    assert.doesNotMatch(p, /\b(?:lazy|fat|weak|ugly|stupid|skinny|pain|hurt|tired|must)\b/i, p);
    assert.equal(urgentInText(p), null, p);
  }
  for (const p of BUDDY.done) assert.equal(sentences(p).length, 1, `${p} follows the number, so it is one sentence`);
});
test('a line comes back only after all the others', () => {
  const next = buddyLines(() => 0.5), got = BUDDY.idle.map(() => next('idle'));
  assert.equal(new Set(got).size, BUDDY.idle.length);
  assert.equal(next('idle'), got[0]);
});
test('it speaks up when nothing happens, never during a set, and stops after a while', () => {
  assert.equal(buddyTurn('busy', 999, 0), null);
  assert.deepEqual([buddyTurn('idle', 5, 0), buddyTurn('idle', 12, 0), buddyTurn('away', 12, 1), buddyTurn('rest', 30, 1)], [null, 'idle', null, 'rest']);
  assert.deepEqual([buddyTurn('idle', 99, 6), buddyTurn('idle', 999, 7)], ['hush', null]);
});
test('a soft voice on the device is chosen, and never one that sends the words away', () => {
  const v = (name: string, language = 'en-US', localService = true) => ({ identifier: name, name, language, localService });
  assert.equal(softVoice([v('Microsoft David'), v('Microsoft Zira'), v('Google UK English Female', 'en-GB', false)]), 'Microsoft Zira');
  assert.equal(softVoice([v('Microsoft Zira'), v('Microsoft Heera', 'en-IN')]), 'Microsoft Heera');
  assert.equal(softVoice([v('Microsoft David'), v('Hedda Female', 'de-DE')]), undefined);
  assert.ok(wantsQuiet('ok bye') && wantsQuiet('please stop talking') && !wantsQuiet('do not stop'));
});

test('the buddy is neither bro nor bestie until the user picks one', () => {
  const all = (who: 'bro' | 'bestie' | null) => { const next = buddyLines(() => 0); return Array.from({ length: 12 }, () => next('hello', who)).join(' '); };
  assert.doesNotMatch(all(null), /\b(?:bro|bestie)\b/i); assert.match(all('bro'), /\bbro\b/i); assert.match(all('bestie'), /\bbestie\b/i);
  for (const who of ['bro', 'bestie'] as const) for (const p of BUDDY_AS[who].done!) assert.equal(sentences(p).length, 1, p);
  assert.equal(softVoice([{ identifier: 'a', name: 'Microsoft Zira', language: 'en-US' }, { identifier: 'b', name: 'Microsoft David', language: 'en-US' }], 'bro'), 'b');
  for (const [text, want] of [['can you use a female voice', 'bestie'], ['talk like a bro', 'bro'], ['switch to the male voice', 'bro'], ['I train with my bro', null], ['why is your voice male', null], ['male or female voice?', null]] as const) assert.equal(personaInText(text), want, text);
});
