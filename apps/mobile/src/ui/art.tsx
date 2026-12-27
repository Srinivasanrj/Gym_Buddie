import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

// Drawings from the Gym Buddie design. All decorative unless a label is given.
export function Rings({ color, right, top }: { color: string; right: number; top: number }) {
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', pointerEvents: 'none' }]} aria-hidden>
      <Svg width={400} height={400} viewBox="0 0 400 400" style={{ position: 'absolute', right: right - 200, top: top - 200 }}>
        {[70, 112, 154, 190].map((r) => <Circle key={r} cx={200} cy={200} r={r} fill="none" stroke={color} strokeWidth={16} />)}
      </Svg>
    </View>
  );
}

const SKIN = '#B06F47';
export function Squatter({ height, shirt, dumbbell, label }: { height: number; shirt: string; dumbbell: boolean; label?: string }) {
  return (
    <View aria-hidden={!label} accessible={!!label} accessibilityRole={label ? 'image' : undefined} accessibilityLabel={label} style={{ pointerEvents: 'none' }}>
      <Svg width={(height * 196) / 334} height={height} viewBox="84 70 196 334">
        <G fill="none" strokeLinecap="round" strokeLinejoin="round">
          <Path d="M204 384 L246 304 L140 288" stroke="#8A5232" strokeWidth={32} />
          <Path d="M206 390 L246 390" stroke="#C9C9CF" strokeWidth={20} />
          <Path d="M182 380 L226 300 L128 288" stroke={SKIN} strokeWidth={35} />
          <Path d="M202 298 L126 286" stroke="#2B2B31" strokeWidth={50} />
          <Path d="M178 390 L220 390" stroke="#FFFFFF" strokeWidth={22} />
          <Path d="M180 168 L192 132" stroke="#995C39" strokeWidth={22} />
          <Path d="M130 268 L170 186" stroke={shirt} strokeWidth={58} />
        </G>
        <Circle cx={201} cy={110} r={27} fill={SKIN} />
        <Path d="M174 114 C168 84 192 74 208 78 C224 80 230 92 227 98 C212 94 198 98 192 104 C190 112 184 122 180 122 Z" fill="#2B2B31" />
        {dumbbell && (
          <G fill="#161618">
            <Rect x={222} y={160} width={48} height={22} rx={7} /><Rect x={239} y={178} width={14} height={44} /><Rect x={222} y={218} width={48} height={22} rx={7} />
          </G>
        )}
        <G fill="none" strokeLinecap="round" strokeLinejoin="round">
          <Path d="M174 184 L204 242 L240 202" stroke={SKIN} strokeWidth={22} />
          <Path d="M172 182 L188 212" stroke={shirt} strokeWidth={30} />
          <Path d="M184 196 L196 218" stroke="#161618" strokeOpacity={0.14} strokeWidth={4} />
        </G>
      </Svg>
    </View>
  );
}

const ICONS = {
  index: 'M4 11 12 4l8 7v9H4zM10 20v-6h4v6',
  coach: 'M4 5h16v11H11l-5 4v-4H4z',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
  next: 'M9 5l7 7-7 7',
  progress: 'M6 20v-7M12 20V4M18 20v-11',
  soundOn: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  soundOff: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
  plan: 'M4 6h16v14H4zM4 11h16M8 3v5M16 3v5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
};
export type IconName = keyof typeof ICONS;
export function Icon({ name, color }: { name: IconName; color: string }) {
  return <Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden><Path d={ICONS[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}

// A plain outline to copy, not a body to compare with.
export function PoseGuide({ pose }: { pose: 'front' | 'side' | 'back' }) {
  const d = pose === 'side' ? 'M42 50 L42 108 L38 150 L38 192 M43 58 L46 86 L44 112 M38 194 L26 194' : 'M40 50 L40 104 M24 56 L56 56 M24 56 L14 84 L10 110 M56 56 L66 84 L70 110 M40 104 L28 148 L26 192 M40 104 L52 148 L54 192';
  return (
    <Svg width={92} height={200} viewBox="0 0 80 204" aria-hidden>
      <Circle cx={40} cy={26} r={15} fill={pose === 'back' ? '#161618' : 'none'} stroke="#161618" strokeWidth={5} />
      <Path d={d} fill="none" stroke="#161618" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
