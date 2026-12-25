import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export const C = { bg: '#14181b', panel: '#1d2327', line: '#3c474e', text: '#eef2f3', dim: '#a3afb5', go: '#ffd23f', good: '#5fd38d', bad: '#ff7a5c', ink: '#14181b' };

type ButtonProps = { title: string; onPress: () => void; primary?: boolean; selected?: boolean; solid?: boolean };
export function Button({ title, onPress, primary, selected, solid }: ButtonProps) {
  const on = primary || selected;
  return (
    <Pressable accessibilityRole="button" accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
      style={({ pressed }) => [s.button, solid && { backgroundColor: '#14181bdd' }, on && s.on, pressed && { opacity: 0.7 }]}>
      <Text style={[s.buttonText, on && { color: C.ink }]}>{title}</Text>
    </Pressable>
  );
}

type StepperProps = { label: string; value: number; step: number; min: number; max: number; onChange: (v: number) => void };
export function Stepper({ label, value, step, min, max, onChange }: StepperProps) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  const stepButton = (sign: string, by: number, verb: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${verb} ${label.toLowerCase()}`} onPress={() => set(value + by)}
      style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
      <Text style={s.sign}>{sign}</Text>
    </Pressable>
  );
  return (
    <View style={s.setting}>
      <Text style={s.text}>{label}</Text>
      <View style={s.stepper}>
        {stepButton('−', -step, 'Decrease')}
        <Text style={s.value}>{value}</Text>
        {stepButton('+', step, 'Increase')}
      </View>
    </View>
  );
}

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 10 }}>
    <Text accessibilityRole="header" style={s.heading}>{title}</Text>
    {children}
  </View>
);

export const s = StyleSheet.create({
  text: { color: C.text, fontSize: 16, lineHeight: 24, flexShrink: 1 },
  small: { color: C.dim, fontSize: 14, lineHeight: 20 },
  heading: { color: C.text, fontSize: 17, fontWeight: '700' },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: C.line },
  on: { backgroundColor: C.go, borderColor: C.go },
  buttonText: { color: C.text, fontSize: 16, fontWeight: '600' },
  setting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  round: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  sign: { color: C.text, fontSize: 24, lineHeight: 28 },
  value: { color: C.text, fontSize: 20, fontWeight: '700', width: 60, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
