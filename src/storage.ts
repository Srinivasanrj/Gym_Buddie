import AsyncStorage from '@react-native-async-storage/async-storage';
import { bounded, EXERCISES, standardProfile, type ExerciseId, type Profile } from './engine.ts';
import type { SetRecord } from './coach.ts';

export type Settings = { exercise: ExerciseId; goal: number; rest: number; voice: boolean };
export type Profiles = Partial<Record<ExerciseId, Profile>>;
export const DEFAULTS: Settings = { exercise: 'squat', goal: 10, rest: 60, voice: true };

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const text = await AsyncStorage.getItem(key);
    return text ? JSON.parse(text) : fallback;
  } catch (e) {
    console.warn(`Could not read ${key}`, e);
    return fallback;
  }
}

export async function loadAll(): Promise<{ settings: Settings; sets: SetRecord[]; profiles: Profiles }> {
  const [saved, sets, stored] = await Promise.all([read<Partial<Settings>>('gym.settings', {}), read<SetRecord[]>('gym.sets', []), read<Profiles>('gym.profiles', {})]);
  const settings = { ...DEFAULTS, ...saved };
  if (!EXERCISES[settings.exercise]) settings.exercise = DEFAULTS.exercise;
  // Re-check saved limits, in case the standard rules changed since they were learned.
  const profiles: Profiles = {};
  for (const id of Object.keys(EXERCISES) as ExerciseId[]) {
    const p = stored[id];
    if (p) profiles[id] = bounded(id, { ...standardProfile(id), ...p });
  }
  return { profiles, settings, sets: sets.filter((s) => EXERCISES[s.exercise]) };
}
export const saveSettings = (s: Settings) => AsyncStorage.setItem('gym.settings', JSON.stringify(s));
export const saveProfiles = (p: Profiles) => AsyncStorage.setItem('gym.profiles', JSON.stringify(p));
export const saveSets = (s: SetRecord[]) => AsyncStorage.setItem('gym.sets', JSON.stringify(s.slice(-1000)));
