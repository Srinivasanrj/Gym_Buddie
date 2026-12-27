import test from 'node:test';
import assert from 'node:assert/strict';
import { BUDDY, BUDDY_PHRASES, buddyLines, buddyTurn, softVoice, wantsQuiet, urgentInText } from '../src/index.ts';

test('every line is different, short, kind and safe to say', () => {
  assert.equal(new Set(BUDDY_PHRASES).size, BUDDY_PHRASES.length);
  for (const p of BUDDY_PHRASES) {
    assert.ok(p.split(' ').length <= 24, p);
    assert.doesNotMatch(p, /\b(?:lazy|fat|weak|ugly|stupid|skinny|pain|hurt|tired|must)\b/i, p);
    assert.equal(urgentInText(p), null, p);
  }
  for (const p of BUDDY.done) assert.match(p, /10.*take rest/i);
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
