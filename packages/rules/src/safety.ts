// Fixed safety rules. Nothing here may ever be decided by a language model.
import { LIMITS } from '@coachmate/config';

export const RULES_VERSION = 1;

export const DISCLAIMER = 'Gym Buddie does not replace a doctor, a trainer or a spotter.';

export const SCREENING = [
  { id: 'heart', text: 'Has a doctor ever told you that you have a heart condition or high blood pressure?' },
  { id: 'chest_pain', text: 'Do you get chest pain, at rest or when you are active?' },
  { id: 'dizzy', text: 'In the last 12 months, have you fainted or lost your balance because of dizziness?' },
  { id: 'breathless', text: 'Do you get unusually short of breath with light activity?' },
  { id: 'condition', text: 'Do you have another long-term condition, such as diabetes, asthma or epilepsy?' },
  { id: 'joint', text: 'Do you have a bone, joint or muscle problem that exercise could make worse?' },
  { id: 'pregnant', text: 'Are you pregnant, or have you given birth in the last 6 months?' },
  { id: 'supervised', text: 'Have you had recent surgery, or been told to exercise only under medical supervision?' },
] as const;
export type ScreeningId = (typeof SCREENING)[number]['id'];
export type ScreeningAnswers = Partial<Record<ScreeningId, boolean>>;
// cleared: the user says a doctor has approved exercise.
export type ScreeningResult = 'ok' | 'see_doctor' | 'cleared';

// null until every question has an answer: a missing answer is never treated as "no".
export function screen(answers: ScreeningAnswers): 'ok' | 'see_doctor' | null {
  if (SCREENING.some((q) => answers[q.id] === true)) return 'see_doctor';
  return SCREENING.every((q) => answers[q.id] === false) ? 'ok' : null;
}

export function oldEnough(birthYear: number, thisYear: number, confirmed: boolean): boolean {
  return confirmed && Number.isInteger(birthYear) && birthYear > thisYear - 110 && thisYear - birthYear >= LIMITS.minAge;
}

export const SYMPTOMS = [
  { id: 'chest_pain', label: 'Chest pain or pressure' },
  { id: 'fainting', label: 'Fainting, or nearly fainting' },
  { id: 'dizziness', label: 'Dizziness' },
  { id: 'breathless', label: 'Unusual trouble breathing' },
] as const;
export type SymptomId = (typeof SYMPTOMS)[number]['id'];

export type StopReason = SymptomId | 'pain' | 'unsafe';
export type StopAction = { stop: 'workout' | 'exercise'; urgent: boolean; title: string; message: string };

export function onStop(reason: StopReason): StopAction {
  if (reason === 'pain') return { stop: 'exercise', urgent: false, title: 'Stop this exercise', message: 'Do not push through pain. We will skip the rest of this exercise. If the pain is strong or does not ease, end the workout and see a doctor or physiotherapist.' };
  if (reason === 'unsafe') return { stop: 'exercise', urgent: false, title: 'Good call. Stop here.', message: 'Put the weight down safely. We will move on to the next exercise.' };
  return {
    stop: 'workout', urgent: true, title: 'Stop now and get medical help',
    message: 'Sit or lie down. Call your local emergency number now, or ask someone near you to call. Do not drive yourself.',
  };
}

export type Training = 'full' | 'gentle' | 'locked';
// locked: an urgent symptom was reported and the user has not said they were medically checked.
export function trainingAllowed(screening: ScreeningResult | null, openUrgentEvent: boolean): Training {
  if (openUrgentEvent || screening === null) return 'locked';
  return screening === 'see_doctor' ? 'gentle' : 'full';
}
