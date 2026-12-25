// The live camera. Pose detection and the skeleton overlay run natively, on the phone.
import { useMemo, useRef } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { PoseCamera, type OverlayConfig, type PoseFrame } from 'react-native-pose-detection';
import type { Landmark } from './engine.ts';
import type { StageProps } from './stageProps.ts';

const JOINTS: OverlayConfig['only'] = [
  'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftWrist', 'rightWrist',
  'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle',
];

export function PoseStage({ active, facing, color, onReady, onFrame, onProblem }: StageProps) {
  const { width, height } = useWindowDimensions();
  const ratio = useRef(16 / 9); // long side / short side of the frame the model sees
  const overlay = useMemo(() => ({ color, lineWidth: 5, pointRadius: 5, only: JOINTS }), [color]);

  const onPose = (frame: PoseFrame) => {
    const f = frame.landmarks, landmarks: Landmark[] = [];
    for (let i = 0; i < f.length; i += 4) landmarks.push({ x: f[i], y: f[i + 1], visibility: f[i + 3] });
    // Landmarks arrive upright, so the frame is tall when the phone is.
    onFrame(landmarks, height >= width ? 1 / ratio.current : ratio.current);
  };

  return (
    <PoseCamera
      style={StyleSheet.absoluteFill}
      active={active}
      facing={facing}
      overlay={overlay}
      data={{ mode: 'live' }}
      onPose={onPose}
      onReady={(e) => {
        const { width: w, height: h } = e.analysisResolution;
        if (w && h) ratio.current = Math.max(w, h) / Math.min(w, h);
        onReady();
      }}
      onError={(e) => { if (e.fatal) onProblem(e.message); else console.warn(e.code, e.message); }}
    />
  );
}
export { useCameraPermission } from 'react-native-pose-detection';
