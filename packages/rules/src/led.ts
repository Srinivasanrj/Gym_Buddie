// How much the voice leads in one set. Reps: the number on the workout card, so the card, the voice and the saved set always agree. Seconds: the short end of the range shown.
import type { Exercise } from '@coachmate/exercises';
import type { PlannedExercise } from './planning.ts';

export const ledAmount = (e: Pick<Exercise, 'measure'>, p: Pick<PlannedExercise, 'repMin' | 'repMax'>): number => (e.measure === 'reps' ? p.repMax : p.repMin);
