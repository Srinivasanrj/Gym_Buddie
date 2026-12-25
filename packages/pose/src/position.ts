// Camera position check: bad angles and distances are a main cause of wrong corrections.
import { EXERCISES, lean, mid, PoseReader, type ExerciseId, type Landmark } from './engine.ts';

const HOLD = 1.5;         // seconds the position must stay good
const SIDE_MAX = 0.45;    // shoulder width / torso length when side-on; about 0.7 when facing the camera
const FRONT_MIN = 0.5;
const TILT_MAX = 15;      // degrees

const SAY = {
  EDGE: 'Move back a little. You are at the edge of the picture.',
  ABOVE: 'Move back so there is space above your head for your arms.',
  CLOSER: 'Come closer to the camera.',
  SIDE_ON: 'Turn side-on to the camera.',
  FACE_ON: 'Turn to face the camera.',
  STILL: 'Hold still in your start position.',
  TALL: 'Stand tall. If you are, the camera is tilted, so level it.',
};
export const MOVING = [SAY.STILL, SAY.TALL]; // also said in the middle of a rep
export const MESSAGES = Object.values(SAY);

export class PositionCheck {
  private readonly id: ExerciseId;
  private readonly reader: PoseReader;
  private since: number | null = null;

  constructor(id: ExerciseId) {
    this.id = id;
    this.reader = new PoseReader(id);
  }

  // Returns what to fix, or passed once the position has been good for a moment.
  update(landmarks: readonly Landmark[] | null, aspect: number, t: number): { passed: boolean; problem: string | null } {
    const problem = this.problem(landmarks, aspect);
    if (problem) this.since = null;
    else this.since ??= t;
    return { passed: this.since !== null && t - this.since >= HOLD, problem };
  }

  private problem(landmarks: readonly Landmark[] | null, aspect: number): string | null {
    const ex = EXERCISES[this.id];
    const { pose, message } = this.reader.read(landmarks, aspect);
    if (!pose) return message ?? 'Step into view of the camera';
    const both = ex.view === 'front' || ex.bothSides;
    const points = ex.joints.flatMap((j) => (both ? [pose.l[j], pose.r[j]] : [pose.s[j]]));
    const xs = points.map((p) => p.x / aspect), ys = points.map((p) => p.y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const shoulders = mid(pose.l.shoulder, pose.r.shoulder), hips = mid(pose.l.hip, pose.r.hip);
    const torso = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y) || 1e-6;

    if (left < 0.02 || right > 0.98 || top < 0.02 || bottom > 0.98) return SAY.EDGE;
    if (ex.view === 'front' && shoulders.y - torso * 1.1 < 0.02) return SAY.ABOVE;
    if (Math.max(right - left, bottom - top) < (ex.joints.includes('ankle') ? 0.4 : 0.2)) return SAY.CLOSER;
    const width = Math.hypot(pose.l.shoulder.x - pose.r.shoulder.x, pose.l.shoulder.y - pose.r.shoulder.y) / torso;
    if (ex.view === 'side' && !ex.anyView && width > SIDE_MAX) return SAY.SIDE_ON;
    if (ex.view === 'front' && width < FRONT_MIN) return SAY.FACE_ON;
    if ((ex.measure(pose) - ex.rest) / (ex.target - ex.rest) > 0.5) return SAY.STILL;
    if (this.id !== 'pushup' && this.id !== 'row' && lean(hips, shoulders) > TILT_MAX) return SAY.TALL;
    return null;
  }
}
