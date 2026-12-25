import type { Landmark } from './engine.ts';

export type StageProps = {
  active: boolean;
  facing: 'front' | 'back';
  color: string;
  onReady: () => void; // the camera is live and the model is running
  onFrame: (landmarks: Landmark[], aspect: number) => void;
  onProblem: (message: string) => void;
};
