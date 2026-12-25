import type { Text } from '@coachmate/pose';
import { CameraView } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { removeTemp } from './files';
import type { Facing } from './PoseView';
import { readText } from './readText';

// Looks for the number on a dumbbell, on the phone. Each picture is read, then deleted at once.
export type WeightCameraProps = { active: boolean; facing: Facing; onRead: (texts: Text[], seconds: number) => void; onReady: () => void; onProblem: (message: string) => void };
export const BOX = 0.7; // the part of the picture that is read, as a share of its shorter side

async function readMiddle(uri: string, width: number, height: number): Promise<Text[]> {
  const side = Math.round(Math.min(width, height) * BOX);
  const cut = await (await ImageManipulator.manipulate(uri).crop({ originX: Math.round((width - side) / 2), originY: Math.round((height - side) / 2), width: side, height: side }).resize({ width: Math.min(side, 900) }).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  try { return await readText(cut.uri); } finally { removeTemp(cut.uri); }
}

export function WeightCamera(props: WeightCameraProps) {
  const { active, facing } = props, camera = useRef<CameraView>(null), latest = useRef(props), [ready, setReady] = useState(false);
  useLayoutEffect(() => { latest.current = props; });
  useEffect(() => {
    if (!active || !ready) return;
    let stopped = false;
    (async () => {
      latest.current.onReady();
      while (!stopped) {
        const p = await camera.current?.takePictureAsync({ quality: 0.7, shutterSound: false });
        if (!p) return;
        try { if (!stopped) { const texts = await readMiddle(p.uri, p.width, p.height); if (!stopped) latest.current.onRead(texts, Date.now() / 1000); } } finally { removeTemp(p.uri); }
      }
    })().catch((e) => { if (!stopped) { console.error(e); latest.current.onProblem(e instanceof Error ? e.message : String(e)); } });
    return () => { stopped = true; };
  }, [active, ready]);
  if (!active) return null;
  return (
    <>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} animateShutter={false} onCameraReady={() => setReady(true)} onMountError={(e) => props.onProblem(e.message)} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><View style={{ width: `${BOX * 100}%`, aspectRatio: 1, borderWidth: 4, borderColor: '#DDF35B', borderRadius: 28 }} /></View>
    </>
  );
}
