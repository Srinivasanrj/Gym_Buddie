import { reminderTimes } from '@coachmate/rules';
import type { Agent } from './events.ts';

// Knows when the user usually trains. It only decides when to ask: the words come from the Motivation Agent.
export const routineAgent: Agent = {
  id: 'routine',
  run: (event) => (event.type === 'routine.checked' ? { commands: [{ type: 'schedule_reminders', at: reminderTimes(event) }], message: null, final: false } : null),
};
