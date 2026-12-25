import { Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../ui/art';
import { INK, LILAC, useColors } from '../../ui/theme';

const NAMES = { index: 'Home', coach: 'Coach', profile: 'Profile' } satisfies Partial<Record<IconName, string>>;

export default function TabLayout() {
  const c = useColors(), inset = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }} tabBar={({ state, emitter, navigateToTab }) => (
      <View role="tablist" aria-label="Main" style={{ position: 'absolute', bottom: inset.bottom + 18, alignSelf: 'center', maxWidth: '96%', flexDirection: 'row', gap: 16, padding: 8, borderRadius: 34, backgroundColor: c.bar }}>
        {state.routes.map((route, i) => {
          const name = route.name as keyof typeof NAMES, on = state.index === i;
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={NAMES[name]} accessibilityState={{ selected: on }}
              onPress={() => { const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }); if (!on && !e.defaultPrevented) navigateToTab(route.key); }}
              style={{ width: 52, flexShrink: 1, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? LILAC : c.barItem }}>
              <Icon name={name} color={on ? INK : c.barInk} />
            </Pressable>
          );
        })}
      </View>
    )}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
