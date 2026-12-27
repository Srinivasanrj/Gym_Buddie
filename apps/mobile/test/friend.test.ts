import test from 'node:test';
import assert from 'node:assert/strict';
import { readFriend } from '../src/friend.ts';

const stream = (meta: object, ...words: string[]) => [{ type: 'start', messageMetadata: meta }, ...words.map((delta) => ({ type: 'text-delta', id: 'reply', delta })), { type: 'finish' }].map((p) => `data: ${JSON.stringify(p)}\n\n`).join('') + 'data: [DONE]\n\n';
test('a spoken answer is read from the stream, and danger is never read out as a joke', () => {
  assert.deepEqual(readFriend(stream({ source: 'ai', action: 'lazy' }, 'Hello ', 'friend.')), { danger: false, text: 'Hello friend.', action: 'lazy' });
  assert.deepEqual(readFriend(stream({ source: 'safety_rule', symptom: 'dizziness' }, 'Stop')), { danger: true, symptom: 'dizziness' });
  assert.deepEqual(readFriend(stream({ source: 'safety_rule', symptom: null }, 'Stop')), { danger: true, symptom: null });
  assert.throws(() => readFriend(stream({ source: 'ai' }, ' '))); assert.throws(() => readFriend(''));
});
