import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '../ui/components';
import { INK } from '../ui/theme';

export type BarProps = { onEnd: () => void; onStop: () => void; onDark?: boolean };

// Always on screen during a workout, so stopping never needs a search.
export function PlayerBar({ onEnd, onStop, onDark }: BarProps) {
  const inset = useSafeAreaInsets();
  const pill = (title: string, back: string, ink: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ height: 48, paddingHorizontal: 20, borderRadius: 24, justifyContent: 'center', backgroundColor: back, opacity: pressed ? 0.7 : 1 })}>
      <T bold color={ink}>{title}</T>
    </Pressable>
  );
  return (
    <View style={{ position: 'absolute', zIndex: 1, top: inset.top + 20, left: 0, right: 0, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 640, paddingLeft: inset.left + 16, paddingRight: inset.right + 16, flexDirection: 'row', justifyContent: 'space-between' }}>
      {pill('Stop', onDark ? '#45454B' : INK, '#FFFFFF', onEnd)}
      {pill('Something hurts', '#FFFFFF', INK, onStop)}
      </View>
    </View>
  );
}
