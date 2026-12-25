import type { ActionId, CoachStyle, DayMode, RoutineCheck, StopReason, SymptomId } from '@coachmate/rules';

// Agents are added one phase at a time. Only the ones listed here exist.
export type AgentId = 'safety' | 'routine' | 'motivation';

// Everything that can happen. Agents read these and never call each other.
export type AppEvent =
  | { type: 'workout.started'; sessionId: string }
  | { type: 'set.logged'; sessionId: string; exerciseId: string; setNo: number; weightKg: number | null; reps: number }
  | { type: 'set.removed'; sessionId: string; exerciseId: string; setNo: number }
  | { type: 'workout.ended'; sessionId: string; reason: string }
  | { type: 'safety.reported'; sessionId: string | null; itemId: string | null; reason: StopReason }
  | { type: 'safety.cleared' }
  | ({ type: 'routine.checked'; locked: boolean } & RoutineCheck)
  | { type: 'reminder.opened' }
  | { type: 'mood.given'; mode: DayMode; style: CoachStyle };

// What the app must do. Only fixed code creates these.
export type Command =
  | { type: 'pause_training'; sessionId: string | null; symptom: SymptomId }
  | { type: 'stop_exercise'; sessionId: string; itemId: string; status: 'pain' | 'unsafe' }
  | { type: 'schedule_reminders'; at: number[] };

export type Message = { agent: AgentId; urgent: boolean; title: string; text: string; action?: ActionId };
// final: no other agent may run or speak after this one.
export type AgentResult = { commands: Command[]; message: Message | null; final: boolean };
export type Agent = { id: AgentId; run: (event: AppEvent) => AgentResult | null };
