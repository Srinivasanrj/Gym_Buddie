import { onStop } from '@coachmate/rules';
import type { Agent } from './events.ts';

// Fixed rules only. It works offline and never waits for a language model.
export const safetyAgent: Agent = {
  id: 'safety',
  run(event) {
    // While training is paused, nobody is asked to come to the gym.
    if (event.type === 'routine.checked') return event.locked ? { commands: [{ type: 'schedule_reminders', at: [] }], message: null, final: true } : null;
    if (event.type !== 'safety.reported') return null;
    const { reason, sessionId, itemId } = event, { urgent, title, message: text } = onStop(reason);
    const message = { agent: 'safety' as const, urgent, title, text };
    if (reason !== 'pain' && reason !== 'unsafe') return { commands: [{ type: 'pause_training', sessionId, symptom: reason }], message, final: true };
    return { commands: sessionId && itemId ? [{ type: 'stop_exercise', sessionId, itemId, status: reason }] : [], message, final: true };
  },
};
