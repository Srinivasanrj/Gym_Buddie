import test from 'node:test';
import assert from 'node:assert/strict';
import { exercise } from '@coachmate/exercises';
import { customWorkout, minutesAsked, planAsked, planDraft, type PlanInput } from '../src/index.ts';

const person: PlanInput = { goal: 'health', experience: 'beginner', injuries: [], equipment: [], freeDays: [], training: 'full' };
test('it knows when the user asks for a workout to be planned', () => {
  for (const yes of ['plan the workout for me', 'Plan a workout for me please', 'can you make me a workout', 'Make me a workout', 'create a 15 minute leg workout', 'I want a home workout', 'give me a quick workout', 'I need some exercises for my back', 'I want you to plan my workout', 'workout plan for me', 'Build me a routine.']) assert.ok(planAsked(yes), yes);
  for (const no of ['what is my plan today', 'I want to stop the workout', 'end the workout', 'how was your day', 'play music for the workout', 'I need rest after this workout', 'make it louder', 'that was a good workout', 'do not plan a workout', 'I plan to eat rice', 'next song', 'why is training good']) assert.ok(!planAsked(no), no);
});
test('it hears how long', () => {
  assert.deepEqual(['a 15 minute workout', 'twenty minutes', 'half an hour of legs', 'for an hour', '999 min', 'a workout'].map(minutesAsked), [15, 20, 30, 60, 120, null]);
});
test('without the AI there is still a workout that fits the time and what was asked', () => {
  for (const minutes of [5, 10, 20, 30]) {
    const w = customWorkout(planDraft(`plan a ${minutes} minute workout`, person)!, person, '2026-12-28')!;
    assert.ok(w.exercises.length && w.minutes <= minutes && w.minutes >= minutes * 0.7, `${minutes}: ${w.minutes}`); assert.equal(w.place, 'home'); assert.equal(w.title, `${minutes} Minute Full Body`);
  }
  assert.equal(planDraft('plan a workout for me', person)!.minutes, 10);
  assert.ok(planDraft('plan a leg workout', person)!.exercises.every((e) => ['legs', 'hinge'].includes(exercise(e.id).pattern)));
  assert.notDeepEqual(planDraft('plan a workout', person, 0)!.exercises, planDraft('plan a workout', person, 1)!.exercises);
  assert.ok(planDraft('plan a leg workout', { ...person, training: 'gentle' })); assert.equal(planDraft('plan a workout', { ...person, training: 'locked' }), null);
  const sore = customWorkout(planDraft('plan a workout', { ...person, injuries: ['knee'] })!, { ...person, injuries: ['knee'] }, '2026-12-28')!;
  assert.ok(sore.exercises.every((e) => !exercise(e.exerciseId).avoidFor.includes('knee')));
});
