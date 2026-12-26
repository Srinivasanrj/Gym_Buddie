import { CROWD, NO_VIEW, SLOW, STEP_IN } from './cameraSet.ts';
import { COUNTED, RULES } from './counter.ts';
import { MESSAGES } from './position.ts';

export const MAX_SPOKEN = 30;
export const LAST_DONE = 'Last set done. Well done.';
export const setDone = (reps: number) => `${reps} ${reps === 1 ? 'rep' : 'reps'}. Take rest.`;
const count = Array.from({ length: MAX_SPOKEN }, (_, i) => i + 1);
// Everything the camera may say, so it can be stored as sound beforehand.
export const CAMERA_PHRASES: string[] = [...count.map(String), ...count.map(setDone), LAST_DONE, 'Good. Start when you are ready.', ...new Set(Object.values(COUNTED).flatMap((id) => (RULES[id!].cue ? [`Not counted. ${RULES[id!].cue}.`] : []))), CROWD, SLOW, STEP_IN, NO_VIEW, ...MESSAGES];
