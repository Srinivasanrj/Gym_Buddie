import type { Agent, AgentId, AppEvent, Command, Message } from './events.ts';
import { motivationAgent } from './motivation.ts';
import { routineAgent } from './routine.ts';
import { safetyAgent } from './safety.ts';

// Highest priority first. Later phases add their agents below Safety.
const ORDER: Agent[] = [safetyAgent, routineAgent, motivationAgent];

export type Decision = { commands: Command[]; message: Message | null; ran: AgentId[] };

// The only place that decides what the user is told: at most one message for each event.
export function coordinate(event: AppEvent, agents: Agent[] = ORDER): Decision {
  const decision: Decision = { commands: [], message: null, ran: [] };
  const ordered = [...agents].sort((a, b) => Number(b.id === 'safety') - Number(a.id === 'safety'));
  for (const agent of ordered) {
    const result = agent.run(event);
    if (!result) continue;
    decision.ran.push(agent.id);
    decision.commands.push(...result.commands);
    decision.message ??= result.message;
    if (result.final) break;
  }
  return decision;
}
