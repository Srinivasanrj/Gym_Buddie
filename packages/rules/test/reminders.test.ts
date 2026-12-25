import test from 'node:test';
import assert from 'node:assert/strict';
import { moveOffer } from '../src/index.ts';

const slot = (date: string, status = 'planned') => ({ id: date, date, focus: 'lower' as const, status });
test('two missed Mondays lead to one offer to move the next', () => {
  const plan = [slot('2026-12-07'), slot('2026-12-14'), slot('2026-12-21'), slot('2026-12-23')];
  const offer = moveOffer(plan, [], [], '2026-12-20')!;
  assert.deepEqual([offer.workoutId, offer.to, offer.line], ['2026-12-21', '2026-12-22', 'You missed two Mondays. Shall I move legs and core to Tuesday?']);
  assert.equal(moveOffer([...plan, slot('2026-12-22')], [], [], '2026-12-20')!.to, '2026-12-24', 'a day already taken is skipped');
});
test('no offer after one miss, a swap, a medical pause or a workout that was done', () => {
  const plan = [slot('2026-12-07'), slot('2026-12-14'), slot('2026-12-21')];
  assert.equal(moveOffer(plan.slice(1), [], [], '2026-12-20'), null);
  assert.equal(moveOffer(plan, ['2026-12-14'], [], '2026-12-20'), null);
  assert.equal(moveOffer(plan, [], ['2026-12-07'], '2026-12-20'), null);
  assert.equal(moveOffer([plan[0], slot('2026-12-14', 'partial'), plan[2]], [], [], '2026-12-20'), null);
});
