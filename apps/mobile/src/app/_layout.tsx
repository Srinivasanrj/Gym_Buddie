import app from '@coachmate/config/src/app.json';
import { Outfit_400Regular } from '@expo-google-fonts/outfit/400Regular';
import { Outfit_500Medium } from '@expo-google-fonts/outfit/500Medium';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit/600SemiBold';
import { Unbounded_500Medium } from '@expo-google-fonts/unbounded/500Medium';
import { Unbounded_600SemiBold } from '@expo-google-fonts/unbounded/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect } from 'react';
import { Reminders } from '../features/Reminders';
import { deleteOldClips } from '../platform/clips';
import { AppProvider } from '../state';
import { Screen, T } from '../ui/components';
import { useColors } from '../ui/theme';

export default function Root() {
  const [loaded, fontError] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Unbounded_500Medium, Unbounded_600SemiBold });
  if (!loaded && !fontError) return null; // if the fonts fail, the app still opens with the phone's own
  return (
    <SafeAreaProvider>
      <AppProvider fallback={(error) => (
        <Screen>
            <T size="title">{app.name}</T>
            {error && <T>Your saved data could not be opened. Close other tabs or windows with this app, then open it again.</T>}
            {error && <T size="small" dim>{error}</T>}
          </Screen>
      )}>
        {() => <Routes />}
      </AppProvider>
    </SafeAreaProvider>
  );
}

function Routes() {
  const c = useColors();
  useEffect(() => { deleteOldClips().catch((e) => console.warn('Old clips could not be deleted', e)); }, []);
  return (
    <>
      <StatusBar style="dark" />
      {/* The chat is the first page there is. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="camera" />
        <Stack.Screen name="summary/[id]" options={{ gestureEnabled: false }} />
      </Stack>
      <Reminders />
    </>
  );
}
