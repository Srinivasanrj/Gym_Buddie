import { Tabs, useRouter } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../ui/art';
import { Frost, Press, Words } from '../../ui/chat';
import { GLASS, useColors } from '../../ui/theme';

const NAMES = { index: 'Chat', progress: 'Progress', profile: 'You' } satisfies Partial<Record<IconName, string>>;

// Three places, and the camera always one tap away: that is what the app is for.
export default function TabLayout() {
  const c = useColors(), inset = useSafeAreaInsets(), router = useRouter();
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }} tabBar={({ state, emitter, navigateToTab }) => (
      <View style={[s.dock, { bottom: inset.bottom + 16 }]}>
        <View role="tablist" aria-label="Main" style={s.bar}>
          <Frost radius={34} />
          {state.routes.map((route, i) => {
            const name = route.name as keyof typeof NAMES, on = state.index === i, ink = on ? GLASS.accent : c.dim;
            return (
              <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={NAMES[name]} accessibilityState={{ selected: on }} style={[s.tab, on && { backgroundColor: GLASS.accentSoft }]}
                onPress={() => { const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }); if (!on && !e.defaultPrevented) navigateToTab(route.key); }}>
                <Icon name={name} color={ink} /><Words kind="note" color={ink} style={s.name}>{NAMES[name]}</Words>
              </Pressable>
            );
          })}
        </View>
        <Press label="Train with the camera" onPress={() => router.push('/camera')} style={s.train}><Camera size={25} color={GLASS.white} strokeWidth={2} /><Words kind="note" color={GLASS.white} style={s.name}>Train</Words></Press>
      </View>
    )}>
      <Tabs.Screen name="index" options={{ title: 'Chat' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
      <Tabs.Screen name="profile" options={{ title: 'You' }} />
    </Tabs>
  );
}

const s = StyleSheet.create({
  dock: { position: 'absolute', alignSelf: 'center', maxWidth: '96%', flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { flexShrink: 1, flexDirection: 'row', gap: 4, padding: 6, borderRadius: 34 },
  tab: { width: 74, flexShrink: 1, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 1 },
  name: { fontSize: 12, lineHeight: 15, fontWeight: '600' },
  train: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', gap: 1, backgroundColor: GLASS.accent, backgroundImage: GLASS.mine, boxShadow: GLASS.button },
});
