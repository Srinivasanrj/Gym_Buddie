import { quickLine } from '@coachmate/rules';
import type { Agent, AgentResult } from './events.ts';

const say = (title: string, text: string, action: 'gym_time' | 'lazy' | 'busy' | 'tired'): AgentResult => ({ commands: [], message: { agent: 'motivation', urgent: false, title, text, action }, final: false });

// Offers something smaller when the plan does not fit the day. Never blames. Free conversation goes to the language model on the server.
export const motivationAgent: Agent = {
  id: 'motivation',
  run(event) {
    if (event.type === 'routine.checked' || event.type === 'reminder.opened') return say('It’s your gym time', 'Coming today?', 'gym_time');
    if (event.type === 'mood.given') return say('', quickLine(event.mode, event.style), event.mode);
    return null;
  },
};
