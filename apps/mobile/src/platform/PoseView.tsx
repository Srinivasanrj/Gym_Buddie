import { useRef } from 'react';
import { StyleSheet } from 'react-native';
import { getCameraPermission, PoseCamera, requestCameraPermission, type OverlayConfig, type PoseCameraRef, type PoseFrame } from 'react-native-pose-detection';
import type { Landmark } from '@coachmate/pose';
import type { Film } from './clips';

// The live camera. Bodies are found on the phone. No picture leaves it, and nothing is recorded.
export const hasPoseCamera = true;
export const prepareCamera = () => {}; // the phone's own camera loads quickly by itself
export type Facing = 'front' | 'back';
// people: how many bodies were found. Only the browser version can tell.
// film: records the picture for a reel, only if the user agreed. Phones cannot do this yet.
export type PoseViewProps = { film?: Film | null; active: boolean; facing: Facing; onFrame: (landmarks: Landmark[], aspect: number, seconds: number, thinkMs: number, people?: number) => void; onEngine?: (engine: string) => void; onProblem: (message: string) => void };

const JOINTS: OverlayConfig['only'] = ['leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftWrist', 'rightWrist', 'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle'];
const OVERLAY: OverlayConfig = { color: '#DDF35B', lineWidth: 5, pointRadius: 5, only: JOINTS };
const LIVE = { mode: 'live' } as const;

export function toLandmarks({ landmarks: f }: PoseFrame): Landmark[] {
  const out: Landmark[] = [];
  for (let i = 0; i < f.length; i += 4) out.push({ x: f[i], y: f[i + 1], visibility: f[i + 3] });
  return out;
}

export function PoseView({ active, facing, onFrame, onEngine, onProblem }: PoseViewProps) {
  const camera = useRef<PoseCameraRef>(null), aspect = useRef(9 / 16), engine = useRef('');
  const tell = (now: string) => { if (now !== engine.current) { engine.current = now; onEngine?.(now); } };
  return (
    <PoseCamera ref={camera} style={StyleSheet.absoluteFill} active={active} facing={facing} overlay={OVERLAY} data={LIVE}
      onPose={(frame) => onFrame(toLandmarks(frame), aspect.current, frame.timestamp / 1000, frame.processingMs)}
      onReady={(e) => {
        // The app is held upright, and body points arrive upright, so the picture is taller than wide.
        const { width: w, height: h } = e.analysisResolution;
        if (w && h) aspect.current = Math.min(w, h) / Math.max(w, h);
        tell(`${e.model} model, ${e.delegate}`);
      }}
      onPerformanceChange={(e) => tell(`${e.delegate}, limited by ${e.limitedBy}, heat ${e.thermalState}${e.lowPower ? ', battery saver' : ''}`)}
      onError={(e) => { if (e.fatal) onProblem(e.message); else console.warn(e.code, e.message); }} />
  );
}

// blocked: only the phone's settings can allow it again.
export const cameraAllowed = async () => (await getCameraPermission()).granted;
export const askCamera = async (): Promise<'granted' | 'denied' | 'blocked'> => { const p = await requestCameraPermission(); return p.granted ? 'granted' : p.canAskAgain ? 'denied' : 'blocked'; };
