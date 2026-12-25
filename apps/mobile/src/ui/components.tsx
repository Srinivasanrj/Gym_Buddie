import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rings } from './art';
import { GREY, INK, LILAC, LIME, OnBright, OnPaper, PINK, useColors } from './theme';

export const FONT = { regular: 'Outfit_400Regular', medium: 'Outfit_500Medium', bold: 'Outfit_600SemiBold', wide: 'Unbounded_500Medium', wideBold: 'Unbounded_600SemiBold' };
const SIZES = {
  small: [14, 1.4, FONT.regular], body: [16, 1.4, FONT.regular], heading: [19, 1.3, FONT.bold],
  title: [24, 1.2, FONT.wide], display: [28, 1.12, FONT.wideBold], number: [30, 1.1, FONT.wideBold], huge: [68, 1.1, FONT.wideBold],
} as const;
type TProps = { children: ReactNode; size?: keyof typeof SIZES; dim?: boolean; color?: string; bold?: boolean; style?: TextStyle; live?: boolean };
export function T({ children, size = 'body', dim, color, bold, style, live }: TProps) {
  const c = useColors(), [px, line, family] = SIZES[size];
  return (
    <Text accessibilityRole={size === 'title' || size === 'heading' || size === 'display' ? 'header' : undefined} accessibilityLiveRegion={live ? 'polite' : undefined}
      style={[{ color: color ?? (dim ? c.dim : c.text), fontSize: px, lineHeight: Math.round(px * line), fontFamily: bold ? FONT.bold : family, flexShrink: 1 }, style]}>
      {children}
    </Text>
  );
}

type ButtonProps = { title: string; onPress: () => void; kind?: 'primary' | 'plain' | 'dark' | 'danger' | 'text'; big?: boolean; small?: boolean; disabled?: boolean; color?: string; label?: string };
export function Button({ title, onPress, kind = 'plain', big, small, disabled, color, label }: ButtonProps) {
  const c = useColors(), height = big ? 60 : small ? 44 : 50;
  const back = color ?? { primary: LIME, plain: c.chip, dark: INK, danger: c.chip, text: 'transparent' }[kind];
  const ink = color || kind === 'primary' ? INK : kind === 'dark' ? '#FFFFFF' : kind === 'danger' ? c.bad : c.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.button, { minHeight: height, borderRadius: height / 2, backgroundColor: back, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }, small && { paddingHorizontal: 12 }]}>
      <Text style={{ color: ink, fontSize: big ? 19 : small ? 15 : 16, fontFamily: FONT.bold, textAlign: 'center' }}>{title}</Text>
    </Pressable>
  );
}

type ChipsProps<V> = { label: string; options: readonly { value: V; label: string }[]; selected: readonly V[]; onPress: (value: V) => void; columns?: 2 | 4 };
export function Chips<V extends string | number>({ label, options, selected, onPress, columns }: ChipsProps<V>) {
  const c = useColors();
  return (
    <View accessibilityLabel={label} style={s.wrap}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <Pressable key={o.value} accessibilityRole="button" accessibilityLabel={`${label}: ${o.label}`} accessibilityState={{ selected: on }} onPress={() => onPress(o.value)}
            style={({ pressed }) => [s.chip, columns && { flexGrow: 1, flexBasis: columns === 2 ? '45%' : '20%', paddingHorizontal: 6 }, { backgroundColor: on ? c.chipOn : c.chip, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={{ color: on ? c.chipOnInk : c.text, fontSize: columns === 4 ? 19 : 16, fontFamily: columns === 4 ? FONT.bold : FONT.medium, textAlign: 'center' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const TONES = { lime: [LIME, '#CBE23F'], pink: [PINK, '#E5B0F1'], lilac: [LILAC, '#A28EF5'], grey: [GREY, '#DADADF'] } as const;
export type Tone = keyof typeof TONES;
type CardProps = { children: ReactNode; tone?: Tone; rings?: { right: number; top: number }; style?: { flex?: number; flexGrow?: number; minHeight?: number; padding?: number; justifyContent?: 'space-between' } };
export function Card({ children, tone, rings, style }: CardProps) {
  const c = useColors();
  if (!tone) return <View style={[s.card, { backgroundColor: c.card }, style]}>{children}</View>;
  return (
    <OnBright>
      <View style={[s.card, { borderRadius: 28, backgroundColor: TONES[tone][0], overflow: 'hidden' }, style]}>
        {rings && <Rings color={TONES[tone][1]} {...rings} />}
        {children}
      </View>
    </OnBright>
  );
}

// One line of a list: a name, and an amount on the right.
export function Row({ name, amount }: { name: string; amount: string }) {
  return <View style={s.row}><T style={{ flex: 1, fontFamily: FONT.medium, fontSize: 17 }}>{name}</T><T size="heading">{amount}</T></View>;
}

// The dark circle with one number in it.
export function Dial({ big, small }: { big: string; small: string }) {
  return (
    <View style={s.dial}>
      <T color="#FFFFFF" style={{ fontFamily: FONT.wideBold, fontSize: big.length > 5 ? 17 : big.length > 3 ? 21 : 29, lineHeight: 34 }}>{big}</T>
      <T size="small" color="#FFFFFF">{small}</T>
    </View>
  );
}

export function Field({ label, value, onChange, numeric, placeholder, maxLength = 60 }: { label: string; value: string; onChange: (text: string) => void; numeric?: boolean; placeholder?: string; maxLength?: number }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <T bold>{label}</T>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} inputMode={numeric ? 'decimal' : 'text'} maxLength={maxLength} placeholder={placeholder} placeholderTextColor={c.dim}
        style={[s.input, { color: c.text, backgroundColor: c.chip }]} />
    </View>
  );
}

export const parseNumber = (text: string): number | null => {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(n) ? null : n;
};

// A number with big minus and plus buttons that can also be typed. null means empty.
type StepperProps = { label: string; caption: string; value: number | null; step: number; max: number; whole?: boolean; small?: boolean; onChange: (value: number | null) => void };
export function Stepper({ label, caption, value, step, max, whole, small, onChange }: StepperProps) {
  const c = useColors(), size = small ? 48 : 60;
  const [text, setText] = useState<string | null>(null); // only while typing
  const move = (by: number) => { setText(null); onChange(Math.min(max, Math.max(0, Math.round(((value ?? 0) + by) * 100) / 100))); };
  const type = (next: string) => {
    setText(next);
    const n = parseNumber(next);
    onChange(n === null || n < 0 || n > max || (whole && !Number.isInteger(n)) ? null : n);
  };
  const side = (sign: string, by: number, verb: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${verb} ${label.toLowerCase()}`} onPress={() => move(by)} style={({ pressed }) => [s.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: c.text, fontSize: 28, lineHeight: 34, fontFamily: FONT.regular }}>{sign}</Text>
    </Pressable>
  );
  return (
    <View style={s.stepper}>
      {side('−', -step, 'Decrease')}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <TextInput accessibilityLabel={label} inputMode={whole ? 'numeric' : 'decimal'} selectTextOnFocus maxLength={6} value={text ?? (value === null ? '' : String(value))} onChangeText={type} onBlur={() => setText(null)} placeholder="–" placeholderTextColor={c.dim}
          style={{ width: '100%', textAlign: 'center', padding: 0, color: c.text, fontFamily: FONT.wideBold, fontSize: small ? 26 : 60, height: small ? 34 : 72 }} />
        <T dim>{caption}</T>
      </View>
      {side('+', step, 'Increase')}
    </View>
  );
}

// A white panel over everything else on the screen.
// inTabs keeps its buttons above the floating tab bar.
export function Sheet({ children, inTabs }: { children: ReactNode; inTabs?: boolean }) {
  const inset = useSafeAreaInsets();
  return (
    <View accessibilityViewIsModal role="dialog" style={[s.back, { paddingBottom: inset.bottom + (inTabs ? 100 : 12) }]}>
      <OnPaper><ScrollView style={s.sheet} contentContainerStyle={{ gap: 12, padding: 18, paddingTop: 26 }}>{children}</ScrollView></OnPaper>
    </View>
  );
}

// fill: the content may stretch to the height of the screen.
// hero: a colourful top part. The content then sits on a white panel over it.
type ScreenProps = { children: ReactNode; footer?: ReactNode; sheet?: ReactNode; inTabs?: boolean; hero?: ReactNode; fill?: boolean };
export function Screen({ children, footer, sheet, inTabs, hero, fill }: ScreenProps) {
  const c = useColors(), inset = useSafeAreaInsets();
  const side = { paddingLeft: inset.left + 16, paddingRight: inset.right + 16 };
  const foot = footer && <View style={hero ? { backgroundColor: '#FFFFFF', marginTop: -1 } : null}><View style={[s.column, side, { gap: 8, paddingTop: 10, paddingBottom: inset.bottom + 14 }]}>{footer}</View></View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1 }} aria-hidden={!!sheet} importantForAccessibility={sheet ? 'no-hide-descendants' : 'auto'}>
        {hero ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
            {hero}
            <View style={s.panel}><OnPaper><View style={[s.column, side, { gap: 18 }]}>{children}</View></OnPaper></View>
          </ScrollView>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.column, side, { flexGrow: fill ? 1 : 0, gap: 14, paddingTop: inset.top + 28, paddingBottom: inTabs ? inset.bottom + 112 : footer ? 28 : inset.bottom + 28 }]}>{children}</ScrollView>
        )}
        {hero ? <OnPaper>{foot}</OnPaper> : foot}
      </View>
      {sheet && <Sheet inTabs={inTabs}>{sheet}</Sheet>}
    </View>
  );
}

const s = StyleSheet.create({
  button: { paddingHorizontal: 18, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 50, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 24, padding: 20, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  dial: { width: 108, height: 108, borderRadius: 54, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 54, borderRadius: 18, paddingHorizontal: 16, fontSize: 18, fontFamily: FONT.medium },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  round: { alignItems: 'center', justifyContent: 'center' },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  panel: { flexGrow: 1, marginTop: -28, paddingTop: 22, paddingBottom: 12, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: '#FFFFFF' },
  back: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', backgroundColor: '#000B', paddingHorizontal: 12 },
  sheet: { flexGrow: 0, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', borderRadius: 32, backgroundColor: '#FFFFFF' },
});
