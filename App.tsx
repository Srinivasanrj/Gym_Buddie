import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { SetRecord } from './src/coach.ts';
import { standardProfile, type ExerciseId, type Profile } from './src/engine.ts';
import { adjustProfile, correctSet, type Report } from './src/feedback.ts';
import { HomeScreen } from './src/HomeScreen.tsx';
import { useCameraPermission } from './src/PoseStage';
import { loadAll, saveProfiles, saveSets, saveSettings, type Profiles, type Settings } from './src/storage.ts';
import { C } from './src/ui.tsx';
import { WorkoutScreen } from './src/WorkoutScreen.tsx';

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [sets, setSets] = useState<SetRecord[]>([]);
  const [profiles, setProfiles] = useState<Profiles>({});
  // A workout holds on to its first callbacks, so these must read the newest values, not a render's copy.
  const latest = useRef<{ settings: Settings | null; sets: SetRecord[]; profiles: Profiles }>({ settings: null, sets: [], profiles: {} });
  const [mode, setMode] = useState<'home' | 'workout' | 'setup' | 'demo'>('home');
  const [notice, setNotice] = useState<string | null>(null);
  const camera = useCameraPermission({ ask: false });

  useEffect(() => { loadAll().then((saved) => { latest.current = saved; setSets(saved.sets); setProfiles(saved.profiles); setSettings(saved.settings); }); }, []);

  const notSaved = () => setNotice('Could not save on this device. Check that it has free space.');
  const change = (patch: Partial<Settings>) => {
    if (!latest.current.settings) return;
    const next = { ...latest.current.settings, ...patch };
    latest.current.settings = next;
    setSettings(next);
    saveSettings(next).catch(notSaved);
  };
  const addSet = (set: SetRecord) => putSets([...latest.current.sets, set]);
  const fixSet = (set: SetRecord) => putSets(latest.current.sets.map((s) => (s.at === set.at ? set : s)));
  const saveProfile = (id: ExerciseId, profile: Profile) => {
    const next = { ...latest.current.profiles, [id]: profile };
    latest.current.profiles = next;
    setProfiles(next);
    saveProfiles(next).catch(notSaved);
  };
  const report = (set: SetRecord, what: Report) => {
    fixSet(correctSet(set, what));
    saveProfile(set.exercise, adjustProfile(set.exercise, latest.current.profiles[set.exercise] ?? standardProfile(set.exercise), what).profile);
  };
  const putSets = (next: SetRecord[]) => {
    latest.current.sets = next;
    setSets(next);
    saveSets(next).catch(notSaved);
  };
  const start = async (kind: 'workout' | 'setup' | 'demo') => {
    setNotice(null);
    if (kind === 'demo') return setMode('demo');
    try {
      const result = camera.granted ? camera : await camera.request();
      if (result.granted) return setMode(kind);
      setNotice('The coach needs the camera to see your form. Allow camera access to start.');
      if (!result.canAskAgain) await Linking.openSettings();
    } catch (e) {
      setNotice(`The camera is not available: ${e instanceof Error ? e.message : e}`);
    }
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {!settings ? <View style={{ flex: 1, backgroundColor: C.bg }} />
        : mode === 'home' ? <HomeScreen settings={settings} sets={sets} profile={profiles[settings.exercise]} notice={notice} onChange={change} onStart={start} onReport={report} />
        : <WorkoutScreen settings={settings} demo={mode === 'demo'}
            profile={profiles[settings.exercise]} setup={mode === 'setup'} onProfile={(p) => saveProfile(settings.exercise, p)} onCorrect={fixSet} onSet={addSet} onEnd={(problem) => { setMode('home'); if (problem) setNotice(problem); }} />}
    </SafeAreaProvider>
  );
}
