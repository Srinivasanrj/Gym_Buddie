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
import { ThemeProvider, useColors } from '../ui/theme';

export default function Root() {
  const [loaded, fontError] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Unbounded_500Medium, Unbounded_600SemiBold });
  if (!loaded && !fontError) return null; // if the fonts fail, the app still opens with the phone's own
  return (
    <SafeAreaProvider>
      <AppProvider fallback={(error) => (
        <ThemeProvider theme="dark">
          <Screen>
            <T size="title">{app.name}</T>
            {error && <T>Your saved data could not be opened. Close other tabs or windows with this app, then open it again.</T>}
            {error && <T size="small" dim>{error}</T>}
          </Screen>
        </ThemeProvider>
      )}>
        {(user) => <ThemeProvider theme={user?.theme ?? 'dark'}><Routes ready={user !== null} /></ThemeProvider>}
      </AppProvider>
    </SafeAreaProvider>
  );
}

function Routes({ ready }: { ready: boolean }) {
  const c = useColors();
  useEffect(() => { deleteOldClips().catch((e) => console.warn('Old clips could not be deleted', e)); }, []);
  return (
    <>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={ready}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="edit" />
          <Stack.Screen name="preview/[id]" />
          <Stack.Screen name="profile/progress" />
          <Stack.Screen name="profile/history" />
          <Stack.Screen name="profile/answers" />
          <Stack.Screen name="profile/routine" />
          <Stack.Screen name="profile/photos" />
          <Stack.Screen name="profile/measure" />
          <Stack.Screen name="profile/reels" />
          <Stack.Screen name="reel/[id]" />
          <Stack.Screen name="profile/settings" />
          <Stack.Screen name="profile/camera-test" />
          <Stack.Screen name="summary/[id]" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        {/* Without a profile this is the first page there is, so the app opens with the camera. */}
        <Stack.Screen name="camera" />
        <Stack.Protected guard={!ready}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
      </Stack>
      {ready && <Reminders />}
    </>
  );
}
