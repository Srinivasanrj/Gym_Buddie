import test from 'node:test';
import assert from 'node:assert/strict';
import { reelLine } from '../src/index.ts';

test('the words said over a reel use only saved numbers', () => {
  assert.equal(reelLine({ title: 'Best rep', scenes: [{ name: 'Goblet squat', line: '10 kg × 10', note: 'New record' }] }), 'My best rep today. Goblet squat, 10 kg, 10 reps. New record!');
  assert.match(reelLine({ title: 'Full body', scenes: [{ name: 'A', line: '1', note: null }, { name: 'B', line: '2', note: null }] }), /^Full body, done\. A, 1\. B, 2\. See you next time\.$/);
});
