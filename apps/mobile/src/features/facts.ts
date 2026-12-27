import type { BodyArea, Equipment } from '@coachmate/exercises';
import type { Experience, Goal } from '@coachmate/rules';

// The words for what the buddy knows about the user.
export const GOALS: { value: Goal; label: string }[] = [{ value: 'health', label: 'Feel healthier' }, { value: 'strength', label: 'Get stronger' }, { value: 'muscle', label: 'Build muscle' }, { value: 'lose_weight', label: 'Lose weight' }];
export const LEVELS: { value: Experience; label: string }[] = [{ value: 'beginner', label: 'New, or coming back' }, { value: 'intermediate', label: 'Training for 6+ months' }];
export const AREAS: { value: BodyArea; label: string }[] = [{ value: 'neck', label: 'Neck' }, { value: 'shoulder', label: 'Shoulder' }, { value: 'wrist_elbow', label: 'Wrist or elbow' }, { value: 'lower_back', label: 'Lower back' }, { value: 'hip', label: 'Hip' }, { value: 'knee', label: 'Knee' }, { value: 'ankle', label: 'Ankle' }];
export const KIT: { value: Equipment; label: string }[] = [{ value: 'dumbbells', label: 'Dumbbells' }, { value: 'bench', label: 'Bench' }, { value: 'band', label: 'Resistance band' }];
