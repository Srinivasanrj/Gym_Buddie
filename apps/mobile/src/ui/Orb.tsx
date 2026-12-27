import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { GLASS, LIGHTS } from './theme';

// A spot of light that fades to nothing at its edge. id: every gradient on a page needs its own name.
function Light({ id, color, size, strong = 0.9 }: { id: string; color: string; size: number; strong?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs><RadialGradient id={id} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor={color} stopOpacity={strong} /><Stop offset="0.55" stopColor={color} stopOpacity={strong * 0.45} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs>
      <Circle cx={50} cy={50} r={50} fill={`url(#${id})`} />
    </Svg>
  );
}

function Drift({ to, turn, children, style }: { to: [number, number]; turn: SharedValue<number>; children: React.ReactNode; style: object }) {
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: turn.get() * to[0] }, { translateY: turn.get() * to[1] }] }));
  return <Animated.View style={[{ position: 'absolute' }, style, moving]}>{children}</Animated.View>;
}
// The light behind the whole chat. It moves very slowly, and is quieter once there is something to read.
export function Glow({ calm }: { calm: boolean }) {
  const still = useReducedMotion(), turn = useSharedValue(0), full = useSharedValue(calm ? 0.55 : 1);
  useEffect(() => { if (still) return; turn.set(withRepeat(withTiming(1, { duration: 11_000, easing: Easing.inOut(Easing.sin) }), -1, true)); return () => cancelAnimation(turn); }, [still, turn]);
  useEffect(() => { full.set(withTiming(calm ? 0.55 : 1, { duration: 900 })); }, [calm, full]);
  const shine = useAnimatedStyle(() => ({ opacity: full.get() }));
  return (
    <Animated.View aria-hidden style={[StyleSheet.absoluteFill, { overflow: 'hidden', pointerEvents: 'none' }, shine]}>
      <Drift turn={turn} to={[50, 40]} style={{ top: -190, left: -170 }}><Light id="glow-lilac" color={LIGHTS.lilac} size={560} strong={0.6} /></Drift>
      <Drift turn={turn} to={[-60, 30]} style={{ top: 60, right: -240 }}><Light id="glow-pink" color={LIGHTS.pink} size={540} strong={0.42} /></Drift>
      <Drift turn={turn} to={[40, -50]} style={{ bottom: -180, left: -200 }}><Light id="glow-peach" color={LIGHTS.peach} size={560} strong={0.5} /></Drift>
      <Drift turn={turn} to={[-40, -30]} style={{ bottom: -220, right: -200 }}><Light id="glow-lime" color={LIGHTS.lime} size={500} strong={0.42} /></Drift>
    </Animated.View>
  );
}

const PACE = { rest: 14_000, listen: 5000, think: 2200 };
function Spin({ turn, times, children }: { turn: SharedValue<number>; times: number; children: React.ReactNode }) {
  const moving = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 360 * times}deg` }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, moving]}>{children}</Animated.View>;
}
// The buddy itself: a glass ball with light turning inside. It turns faster while it listens or thinks.
export function Orb({ size, does = 'rest', id }: { size: number; does?: keyof typeof PACE; id: string }) {
  const still = useReducedMotion(), turn = useSharedValue(0), breath = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    turn.set(turn.get() % 1);
    turn.set(withRepeat(withTiming(turn.get() + 1, { duration: PACE[does], easing: Easing.linear }), -1));
    breath.set(withRepeat(withTiming(1, { duration: does === 'rest' ? 3200 : 700, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => { cancelAnimation(turn); cancelAnimation(breath); };
  }, [does, still, turn, breath]);
  const alive = useAnimatedStyle(() => ({ transform: [{ scale: 1 + breath.get() * (does === 'rest' ? 0.03 : 0.07) }] }));
  const spot = (name: keyof typeof LIGHTS, x: number, y: number, wide: number, strong = 1) => <View style={{ position: 'absolute', left: size * x, top: size * y }}><Light id={`${id}-${name}`} color={LIGHTS[name]} size={size * wide} strong={strong} /></View>;
  return (
    <Animated.View aria-hidden style={[{ width: size, height: size, borderRadius: size / 2, boxShadow: size > 60 ? GLASS.glow : GLASS.lift }, alive]}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: LIGHTS.lilac }}>
        <Spin turn={turn} times={1}>{spot('violet', -0.25, 0.2, 1)}{spot('pink', 0.35, -0.2, 1)}</Spin>
        <Spin turn={turn} times={-1}>{spot('peach', 0.3, 0.4, 0.9)}{spot('lime', -0.2, -0.25, 0.75, 0.95)}</Spin>
        <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`${id}-shade`} cx="50" cy="42" r="58" gradientUnits="userSpaceOnUse"><Stop offset="0.6" stopColor={LIGHTS.white} stopOpacity={0} /><Stop offset="0.92" stopColor={LIGHTS.white} stopOpacity={0.35} /><Stop offset="1" stopColor={LIGHTS.white} stopOpacity={0.75} /></RadialGradient>
            <RadialGradient id={`${id}-shine`} cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={LIGHTS.white} stopOpacity={0.95} /><Stop offset="1" stopColor={LIGHTS.white} stopOpacity={0} /></RadialGradient>
          </Defs>
          <Circle cx={50} cy={50} r={50} fill={`url(#${id}-shade)`} /><Ellipse cx={38} cy={22} rx={26} ry={14} fill={`url(#${id}-shine)`} />
        </Svg>
      </View>
    </Animated.View>
  );
}
