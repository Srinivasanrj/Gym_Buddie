import test from 'node:test';
import assert from 'node:assert/strict';
import { SYMPTOMS } from '@coachmate/rules';
import { coordinate, safetyAgent, type Agent, type AgentId, type AppEvent } from '../src/index.ts';

const report = (reason: (AppEvent & { type: 'safety.reported' })['reason'], sessionId: string | null = 's', itemId: string | null = 'i'): AppEvent => ({ type: 'safety.reported', sessionId, itemId, reason });

test('every urgent symptom pauses training and advises urgent help, in or out of a workout', () => {
  for (const { id } of SYMPTOMS) for (const session of ['s', null]) {
    const d = coordinate(report(id, session, null));
    assert.deepEqual(d.commands, [{ type: 'pause_training', sessionId: session, symptom: id }]);
    assert.equal(d.message?.urgent, true);
    assert.match(d.message!.text, /emergency number/);
  }
});
test('pain stops only that exercise', () => {
  const d = coordinate(report('pain'));
  assert.deepEqual(d.commands, [{ type: 'stop_exercise', sessionId: 's', itemId: 'i', status: 'pain' }]);
  assert.equal(d.message?.urgent, false);
});
test('Safety always wins: other agents neither run nor speak, whatever their order', () => {
  let ran = 0;
  const loud: Agent = { id: 'loud' as AgentId, run: () => { ran++; return { commands: [], message: { agent: 'loud' as AgentId, urgent: false, title: 'Come on!', text: 'One more set!' }, final: false }; } };
  const d = coordinate(report('chest_pain'), [loud, safetyAgent]);
  assert.deepEqual([ran, d.message?.agent, d.ran], [0, 'safety', ['safety']]);
});
test('one event leads to one message at most', () => {
  const say = (id: string): Agent => ({ id: id as AgentId, run: () => ({ commands: [], message: { agent: id as AgentId, urgent: false, title: id, text: id }, final: false }) });
  const d = coordinate({ type: 'workout.started', sessionId: 's' }, [say('a'), say('b')]);
  assert.deepEqual([d.message?.title, d.ran], ['a', ['a', 'b']]);
});
test('ordinary events say nothing', () => {
  assert.deepEqual(coordinate({ type: 'set.logged', sessionId: 's', exerciseId: 'push-up', setNo: 1, weightKg: null, reps: 10 }), { commands: [], message: null, ran: [] });
});

const FRI = '2026-12-25', check: AppEvent = { type: 'routine.checked', locked: false, on: true, now: new Date(2026, 11, 25, 7).getTime(), days: [{ date: FRI, place: 'gym', usual: '18:30' }], startedToday: false, restingToday: false, sent: [], snoozedUntil: null };
test('Routine decides when to ask, and Motivation decides the words', () => {
  const d = coordinate(check);
  assert.deepEqual(d.commands, [{ type: 'schedule_reminders', at: [new Date(2026, 11, 25, 18, 45).getTime()] }]);
  assert.deepEqual([d.message?.title, d.message?.text, d.ran], ['It’s your gym time', 'Coming today?', ['routine', 'motivation']]);
});
test('while training is paused, Safety clears every reminder and nobody speaks', () => {
  assert.deepEqual(coordinate({ ...check, locked: true }), { commands: [{ type: 'schedule_reminders', at: [] }], message: null, ran: ['safety'] });
});
test('every mood gets one offer that never blames', () => {
  for (const mode of ['lazy', 'busy', 'tired'] as const) for (const style of ['friendly', 'strict', 'funny'] as const) {
    const d = coordinate({ type: 'mood.given', mode, style });
    assert.equal(d.message?.action, mode);
    assert.doesNotMatch(d.message!.text, /\blazy\b|miss|fail|skip|again|guilt|excuse|should have/i);
  }
});
