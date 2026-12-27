import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { ArrowUp, BatteryLow, BriefcaseBusiness, HeartPulse, Mic, Sofa, Square, SquarePen, Volume2, VolumeX, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { Orb } from './Orb';
import { FACE, GLASS, useColors } from './theme';

// The parts of the chat screen. They only show things: what a tap does is decided in coach.tsx.
// The device's own typeface: San Francisco on Apple devices.
const KINDS = {
  hero: { fontSize: 34, lineHeight: 40, letterSpacing: -0.9, fontWeight: '700' }, title: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontWeight: '700' },
  body: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontWeight: '400' }, strong: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontWeight: '600' },
  button: { fontSize: 16, lineHeight: 21, letterSpacing: -0.2, fontWeight: '600' }, note: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
} as const satisfies Record<string, TextStyle>;
export function Words({ children, kind = 'body', color, live, style }: { children: ReactNode; kind?: keyof typeof KINDS; color?: string; live?: boolean; style?: TextStyle }) {
  const c = useColors();
  return <Text accessibilityRole={kind === 'hero' || kind === 'title' ? 'header' : undefined} accessibilityLiveRegion={live ? 'polite' : undefined} style={[{ fontFamily: FACE, color: color ?? c.text, flexShrink: 1 }, KINDS[kind], style]}>{children}</Text>;
}

// Frosted glass behind whatever it is put in. Older Android phones show plain see-through white instead.
export const Frost = ({ radius }: { radius: number }) => (
  <View style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: GLASS.shadow }]}>
    <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}><BlurView intensity={45} tint="light" style={StyleSheet.absoluteFill} /></View>
    <View style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: GLASS.edge, backgroundColor: GLASS.fill }]} />
  </View>
);
// The conversation fades out softly under the top and bottom of the screen.
export const Edge = ({ at }: { at: 'top' | 'bottom' }) => {
  const c = useColors();
  return <View style={[s.edge, at === 'top' ? { top: 0, bottom: -24 } : { top: -24, bottom: 0 }, { backgroundImage: `linear-gradient(to ${at}, ${GLASS.clear}, ${c.bg} 45%)` }]} />;
};

const Touch = Animated.createAnimatedComponent(Pressable);
type PressProps = { label?: string; onPress: () => void; disabled?: boolean; dim?: number; style?: StyleProp<ViewStyle>; children: ReactNode };
// Gives way under the finger and springs back.
export function Press({ label, onPress, disabled, dim = 0.45, style, children }: PressProps) {
  const still = useReducedMotion(), size = useSharedValue(1), moving = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));
  const go = (to: number) => { if (!still) size.set(withSpring(to, { damping: 16, stiffness: 320, mass: 0.6 })); };
  return (
    <Touch accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPressIn={() => go(0.95)} onPressOut={() => go(1)}
      onPress={() => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onPress(); }} style={[style, { opacity: disabled ? dim : 1 }, moving]}>
      {children}
    </Touch>
  );
}

const arrive = FadeInDown.duration(320);
export function Message({ from, urgent, note, live, children }: { from: 'user' | 'coach'; urgent?: boolean; note?: string; live?: boolean; children: string }) {
  const c = useColors();
  if (from === 'user') return <Animated.View entering={arrive} style={s.mine}><Words color={GLASS.white}>{children}</Words></Animated.View>;
  return (
    <Animated.View entering={arrive} style={[s.theirs, urgent && s.urgent]}>
      <Words live={live} kind={urgent ? 'strong' : 'body'}>{children}</Words>
      {note && <Words kind="note" color={c.dim}>{note}</Words>}
    </Animated.View>
  );
}
export function Thinking() {
  const c = useColors();
  return <Animated.View entering={FadeIn.duration(250)} accessibilityLiveRegion="polite" style={s.thinking}><Orb id="think" size={30} does="think" /><Words color={c.dim}>Thinking…</Words></Animated.View>;
}

type PillProps = { title: string; onPress: () => void; kind?: 'main' | 'plain' | 'danger'; icon?: LucideIcon; tint?: string; disabled?: boolean };
export function Pill({ title, onPress, kind = 'plain', icon: Icon, tint, disabled }: PillProps) {
  const c = useColors(), ink = kind === 'main' ? GLASS.white : kind === 'danger' ? c.bad : c.text;
  return (
    <Press onPress={onPress} disabled={disabled} style={[s.pill, kind === 'main' ? s.main : s.plain]}>
      {Icon && <Icon size={18} color={tint ?? ink} strokeWidth={2} />}
      <Words kind="button" color={ink}>{title}</Words>
    </Press>
  );
}
export const Unwell = ({ onPress, small }: { onPress: () => void; small?: boolean }) => small ? <Press label="I feel unwell" onPress={onPress} style={s.fresh}><HeartPulse size={21} color="#B3261E" strokeWidth={2} /></Press> : <Pill kind="danger" icon={HeartPulse} title="I feel unwell" onPress={onPress} />;

export const ReadAloud = ({ on, onPress }: { on: boolean; onPress: () => void }) => {
  const c = useColors(), Icon = on ? Volume2 : VolumeX;
  return <Press label={on ? 'Read aloud is on' : 'Read aloud is off'} onPress={onPress} style={[s.fresh, on && s.speaks]}><Icon size={20} color={on ? GLASS.white : c.dim} strokeWidth={2} /></Press>;
};
export const NewChat = ({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) => <Press label="New chat" onPress={onPress} disabled={disabled} style={s.fresh}><SquarePen size={20} color={GLASS.accent} strokeWidth={2} /></Press>;

export const MOOD_LOOKS = { lazy: { icon: Sofa, tint: '#C2368F' }, busy: { icon: BriefcaseBusiness, tint: '#765AEE' }, tired: { icon: BatteryLow, tint: '#6B7A00' } };
type ComposerProps = { onSend: () => void; value: string; onChange: (text: string) => void; placeholder: string; maxLength: number; listening: boolean; children: ReactNode };
const LINE = 24, MOST = 120;
export function Composer({ onSend, value, onChange, placeholder, maxLength, listening, children }: ComposerProps) {
  const c = useColors(), [focused, setFocused] = useState(false), [tall, setTall] = useState(LINE), on = focused || listening;
  return (
    <View style={s.composer}>
      <Frost radius={30} />
      <View style={[StyleSheet.absoluteFill, { borderRadius: 30, borderWidth: 1.5, borderColor: on ? GLASS.accent : GLASS.line, pointerEvents: 'none' }]} />
      <TextInput accessibilityLabel="Message to your buddy" value={value} editable={!listening} onChangeText={onChange} maxLength={maxLength} multiline rows={1}
        // Enter sends. On a keyboard, Shift and Enter start a new line.
        submitBehavior="submit" returnKeyType="send" enterKeyHint="send" onSubmitEditing={Platform.OS === 'web' ? undefined : onSend}
        onKeyPress={Platform.OS === 'web' ? (e) => { const k = e.nativeEvent as unknown as KeyboardEvent; if (k.key === 'Enter' && !k.shiftKey && !k.isComposing) { e.preventDefault(); onSend(); } } : undefined}
        placeholder={placeholder} placeholderTextColor={c.dim} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onContentSizeChange={(e) => setTall(e.nativeEvent.contentSize.height)} // browsers do not let a text box grow by itself
        style={[s.input, { color: c.text, fontFamily: FACE }, Platform.OS === 'web' && { height: value ? Math.min(MOST, Math.max(LINE, tall)) : LINE, outline: 'none' } as object]} />
      {children}
    </View>
  );
}

const ROUND = { Send: ArrowUp, Speak: Mic, Stop: Square };
export function Round({ does, onPress, disabled }: { does: keyof typeof ROUND; onPress: () => void; disabled?: boolean }) {
  const Icon = ROUND[does], still = useReducedMotion(), wave = useSharedValue(0), on = does === 'Stop';
  useEffect(() => {
    if (!on || still) return;
    wave.set(0); wave.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1));
    return () => { cancelAnimation(wave); wave.set(0); };
  }, [on, still, wave]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.4 * (1 - wave.get()), transform: [{ scale: 1 + wave.get() * 0.5 }] }));
  return (
    <View>
      {on && <Animated.View style={[StyleSheet.absoluteFill, s.ring, ring]} />}
      <Press label={does} onPress={onPress} disabled={disabled} style={s.round}><Icon size={on ? 16 : 21} color={GLASS.white} fill={on ? GLASS.white : 'none'} strokeWidth={2.4} /></Press>
    </View>
  );
}

const s = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, pointerEvents: 'none' },
  mine: { maxWidth: '80%', alignSelf: 'flex-end', marginVertical: 6, borderRadius: 22, borderBottomRightRadius: 7, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: GLASS.accent, backgroundImage: GLASS.mine, boxShadow: GLASS.button },
  theirs: { maxWidth: '86%', alignSelf: 'flex-start', gap: 4, borderRadius: 22, borderBottomLeftRadius: 7, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: GLASS.fill, borderWidth: 1, borderColor: GLASS.edge, boxShadow: GLASS.lift },
  urgent: { backgroundColor: GLASS.red },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingVertical: 6 },
  pill: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8 },
  plain: { backgroundColor: GLASS.fill, borderColor: GLASS.edge, boxShadow: GLASS.lift },
  main: { backgroundColor: GLASS.accent, borderColor: GLASS.accent, backgroundImage: GLASS.mine, boxShadow: GLASS.button },
  fresh: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: GLASS.fill, borderColor: GLASS.edge, boxShadow: GLASS.lift },
  speaks: { backgroundColor: GLASS.accent, borderColor: GLASS.accent },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderRadius: 30, padding: 7 },
  input: { position: 'relative', zIndex: 1, flex: 1, minHeight: LINE, maxHeight: MOST, marginVertical: 11, marginLeft: 14, padding: 0, fontSize: 17, lineHeight: LINE, letterSpacing: -0.2 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GLASS.accent, backgroundImage: GLASS.mine, boxShadow: GLASS.button },
  ring: { borderRadius: 23, backgroundColor: GLASS.accent },
});
