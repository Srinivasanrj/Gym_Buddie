import { BOX, exercise, figure, HAIR, MOVES } from '@coachmate/exercises';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { TINT } from './theme';

// A small circle that shows the movement again and again. A tap stops it, and starts it again.
// It stands still for people who asked their device for less motion.
// onPress: what a tap does instead.
export function HowTo({ exerciseId, size = 92, onPress }: { exerciseId: string; size?: number; onPress?: () => void }) {
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(true), at = useRef(0);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((less) => { if (less) setPlaying(false); }, () => {}); }, []);
  useEffect(() => {
    if (!playing) return;
    const began = Date.now() - at.current * 1000;
    const timer = setInterval(() => { at.current = (Date.now() - began) / 1000; setTime(at.current); }, 50);
    return () => clearInterval(timer);
  }, [playing]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={onPress ? `How to do it: ${exercise(exerciseId).name}` : `${playing ? 'Pause' : 'Play'} the example: ${exercise(exerciseId).name}`} onPress={onPress ?? (() => setPlaying(!playing))}
      style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: TINT }}>
      <Svg width={size} height={size} viewBox={MOVES[exerciseId].box ?? BOX} aria-hidden>
        {figure(exerciseId, time).shapes.map((s, i) => (s.kind === 'line' ? <Path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" />
          : s.kind === 'dot' ? <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} />
            : <Path key={i} d={HAIR} fill="#2B2B31" transform={`translate(${s.x} ${s.y}) rotate(${s.angle})`} />))}
      </Svg>
    </Pressable>
  );
}
