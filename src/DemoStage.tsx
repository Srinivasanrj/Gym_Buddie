// Shows a simulated person, so the app can be tried without exercising. Every third rep has a mistake.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EXERCISES, type ExerciseId, type Landmark } from './engine.ts';
import { repPhase, simulate } from './sim.ts';

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const ASPECT = 1; // the figure is drawn in a square
const THICK = 6;

type Props = { exercise: ExerciseId; color: string; onFrame: (landmarks: Landmark[], aspect: number) => void };

export function DemoStage({ exercise, color, onFrame }: Props) {
  const [size, setSize] = useState(0);
  const [pose, setPose] = useState<Landmark[] | null>(null);
  const send = useRef(onFrame);
  useLayoutEffect(() => { send.current = onFrame; });

  useEffect(() => {
    const start = Date.now(), faults = EXERCISES[exercise].faults;
    const timer = setInterval(() => {
      const t = (Date.now() - start) / 1000, rep = Math.floor(t / 3);
      const fault = rep % 3 === 2 ? faults[Math.floor(rep / 3) % faults.length].id : undefined;
      const landmarks = simulate(exercise, repPhase(t, 3), { fault, aspect: ASPECT });
      setPose(landmarks);
      send.current(landmarks, ASPECT);
    }, 40);
    return () => clearInterval(timer);
  }, [exercise]);

  const head = size * 0.1;
  return (
    <View style={styles.fill} onLayout={(e) => setSize(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height))}>
      <View style={{ width: size, height: size }}>
        {pose && BONES.map(([a, b]) => {
          const p = pose[a], q = pose[b];
          const dx = (q.x - p.x) * size, dy = (q.y - p.y) * size, length = Math.hypot(dx, dy);
          return (
            <View key={`${a}-${b}`} style={{
              position: 'absolute', height: THICK, borderRadius: THICK / 2, backgroundColor: color, width: length + THICK,
              left: ((p.x + q.x) * size - length - THICK) / 2, top: ((p.y + q.y) * size - THICK) / 2,
              transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
            }} />
          );
        })}
        {pose && <View style={{ position: 'absolute', width: head, height: head, borderRadius: head / 2, backgroundColor: color, left: pose[0].x * size - head / 2, top: pose[0].y * size - head / 2 }} />}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({ fill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' } });
