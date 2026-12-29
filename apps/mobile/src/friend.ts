import { isAiAction, SYMPTOMS, type ActionId, type CustomDraft, type Done, type SymptomId } from '@coachmate/rules';

// The first workout the buddy made in its answer. null: it made none.
export function readMade(stream: string): CustomDraft | null {
  for (const row of stream.split('\n')) {
    if (!row.startsWith('data: {')) continue;
    const made = (JSON.parse(row.slice(6)) as { messageMetadata?: Done }).messageMetadata?.sessions?.[0];
    if (made) return made;
  }
  return null;
}
// Reads a finished AI SDK chat stream: who answered, and the words.
export function readFriend(stream: string): { danger: true; symptom: SymptomId | null } | { danger: false; text: string; action: ActionId } {
  let text = '', source: unknown, symptom: unknown, action: unknown;
  for (const row of stream.split('\n')) {
    if (!row.startsWith('data: {')) continue;
    const part = JSON.parse(row.slice(6)) as { type: string; delta?: string; messageMetadata?: { source?: string; symptom?: string | null; action?: string } };
    if (part.type === 'text-delta') text += part.delta ?? '';
    if (part.messageMetadata) ({ source, symptom, action } = part.messageMetadata);
  }
  if (source === 'safety_rule') return { danger: true, symptom: SYMPTOMS.find((s) => s.id === symptom)?.id ?? null };
  if (source !== 'ai' || !text.trim()) throw new Error('There was no answer.');
  return { danger: false, text: text.trim(), action: isAiAction(action) ? action : 'none' };
}
