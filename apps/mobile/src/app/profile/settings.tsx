import { DISCLAIMER, LANGUAGES, type CoachStyle, type Language } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import type { Theme, Units } from '../../db/types';
import { Back } from '../../features/Back';
import { AiConsent } from '../../features/AiConsent';
import { CAN_TEST } from '../../features/CameraTestScreen';
import { REFUSED, RemindMe } from '../../features/GymTime';
import { refreshReminders } from '../../features/Reminders';
import { useLoad } from '../../features/useLoad';
import { askPermission } from '../../platform/notify';
import { askCamera } from '../../platform/PoseView';
import { deleteClips, deleteVideos, hasClips } from '../../platform/clips';
import { saveText } from '../../platform/files';
import { today, useUser } from '../../state';
import { Button, Chips, Screen, T } from '../../ui/components';

const STYLES: { value: CoachStyle; label: string }[] = [{ value: 'friendly', label: 'Friendly' }, { value: 'strict', label: 'Strict' }, { value: 'funny', label: 'Funny' }];
const THEMES: { value: Theme; label: string }[] = [{ value: 'system', label: 'Same as device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }];
const LANGUAGE_CHOICES = LANGUAGES.map(([value, label]) => ({ value, label }));
const ON_OFF = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] as const;
const UNITS: { value: Units; label: string }[] = [{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }];

// The usual smallest jumps. The user's own gym decides which one is right.
const STEP_CHOICES: Record<Units, { dumbbells: number[]; machine: number[] }> = { kg: { dumbbells: [1, 2, 2.5], machine: [1.25, 2.5, 5] }, lb: { dumbbells: [2.5, 5], machine: [2.5, 5, 10] } };

export default function Settings() {
  const { repo, user, reload } = useUser(), router = useRouter();
  const [sheet, setSheet] = useState<'delete' | 'ai' | null>(null);
  const [version, setVersion] = useState(0);
  const { data } = useLoad(useCallback(async () => ({ version, remind: await repo.remindersOn(), ai: await repo.aiAllowed(), voice: await repo.voiceOn(), camera: await repo.cameraOn(), clips: await repo.clipsOn(), language: await repo.coachLanguage() }), [repo, version]));
  const [note, setNote] = useState<string | null>(null);
  const act = async (work: () => Promise<unknown>) => { setNote(null); try { await work(); } catch (e) { console.error(e); setNote('That did not work. Try again.'); } setVersion((n) => n + 1); };
  const set = async (key: 'theme' | 'coach_style' | 'units' | 'dumbbell_step' | 'machine_step', value: string | number) => { await repo.setPreference(key, value); await reload(); };

  return (
    <Screen footer={<Back />} sheet={sheet === 'ai' ? <AiConsent onDone={() => { setSheet(null); setVersion((n) => n + 1); }} /> : sheet === 'delete' && (
      <>
        <T size="heading">Delete everything?</T>
        <T>This removes your profile, health answers, plan, workouts, chat, measurements, photos, clips and reels from this device. It cannot be undone, and there is no other copy.</T>
        <Button kind="danger" big title="Delete everything" onPress={() => act(async () => { await deleteVideos(); await repo.deleteEverything(); await reload(); })} />
        {note && <T live bold>{note}</T>}
        <Button title="Keep my data" onPress={() => setSheet(null)} />
      </>
    )}>
      <T size="title">Settings</T>
      <T size="heading">Your plan</T>
      <T>Change your goal, health answers, injuries, equipment or free days.</T>
      <Button title="Update my answers" onPress={() => router.push('/edit')} />
      <T size="heading">Coach style</T>
      <Chips label="Coach style" options={STYLES} selected={[user.coachStyle]} onPress={(v) => set('coach_style', v)} />
      <T size="heading">Reminders</T>
      {data && <RemindMe on={data.remind} onChange={(on) => act(async () => { if (on && !await askPermission()) { setNote(REFUSED); return; } await repo.setReminders(on); refreshReminders(); })} />}
      <T size="heading">Voice</T>
      <T>Reads the coach’s answers aloud when you speak to it, and leads short workouts.</T>
      {data && <Chips columns={2} label="Voice" options={ON_OFF} selected={[data.voice ? 'on' : 'off']} onPress={(v) => act(() => repo.setVoice(v === 'on'))} />}
      {data?.ai && <T bold>Coach language</T>}
      {data?.ai && <T>The voice in your workouts, the words after them, and reels. Translated by AI, so a line may sound a little unusual. The screens stay in English.</T>}
      {data?.ai && <Chips columns={2} label="Coach language" options={LANGUAGE_CHOICES} selected={[data.language]} onPress={(v: Language) => act(() => repo.setCoachLanguage(v))} />}
      <T size="heading">AI replies</T>
      <T>When on, what you write to the coach is answered by an AI, using a short list about your training. The buttons in Coach work without it.</T>
      {data && <Chips columns={2} label="AI coach and voice" options={ON_OFF} selected={[data.ai ? 'on' : 'off']} onPress={(v) => (v === 'on' ? setSheet('ai') : act(() => repo.allowAi(false)))} />}
      <Button title="Delete chat messages" onPress={() => act(async () => { await repo.clearChat(); setNote('Your chat messages are deleted.'); })} />
      {note && <T live bold>{note}</T>}
      <T size="heading">Camera</T>
      <T>Counts your reps and saves each set. It is on only during a set, and no picture leaves this device.</T>
      {data && <Chips columns={2} label="Camera" options={ON_OFF} selected={[data.camera ? 'on' : 'off']} onPress={(v) => act(async () => {
        if (v === 'on' && await askCamera() !== 'granted') { setNote('The camera is not allowed. You can allow it in the settings of this device or browser.'); return; }
        await repo.setCamera(v === 'on');
      })} />}
      {hasClips && <T size="heading">Clips for reels</T>}
      {hasClips && <T>When on, the camera records each set and keeps only the few seconds of your best rep, on this device. Clips are deleted after a day, the next time the app is open. Turning this off deletes them now.</T>}
      {hasClips && data && <Chips columns={2} label="Clips for reels" options={ON_OFF} selected={[data.clips ? 'on' : 'off']} onPress={(v) => act(async () => { await repo.setClips(v === 'on'); if (v === 'off') await deleteClips(); })} />}
      {CAN_TEST && <T size="heading">Camera test</T>}
      {CAN_TEST && <T>Only in test builds. Checks how well this device counts squats.</T>}
      {CAN_TEST && <Button title="Test the camera" onPress={() => router.push('/profile/camera-test')} />}
      <T size="heading">Appearance</T>
      <Chips label="Appearance" options={THEMES} selected={[user.theme]} onPress={(v) => set('theme', v)} />
      <T size="heading">Weights in</T>
      <Chips label="Units" options={UNITS} selected={[user.units]} onPress={(v) => set('units', v)} />
      <T size="heading">Smallest weight jump</T>
      <T>I use this to suggest your next weight. Pick what your gym or home weights allow.</T>
      <T bold>Dumbbells</T>
      <Chips label="Dumbbell jump" options={STEP_CHOICES[user.units].dumbbells.map((value) => ({ value, label: `${value} ${user.units}` }))} selected={[user.steps.dumbbells]} onPress={(v) => set('dumbbell_step', v)} />
      <T bold>Machines</T>
      <Chips label="Machine jump" options={STEP_CHOICES[user.units].machine.map((value) => ({ value, label: `${value} ${user.units}` }))} selected={[user.steps.machine]} onPress={(v) => set('machine_step', v)} />
      <T size="heading">Privacy and safety</T>
      <T>Your data is stored on this device. Nothing is sent anywhere{data?.ai ? ', except what the AI coach needs: what you write or say to it, facts about your training, the words it says aloud, a photo of a plan if you scan one, and the numbers in a reel if you ask for a voice or caption. That goes to Sarvam AI' : ''}, and it is never used for advertising. If you remove the app or clear your browser data, it is lost.{Platform.OS === 'ios' ? ' Your own iCloud backup may include it.' : ''}</T>
      <T bold>Your data</T>
      <T>Download everything the app knows about you, photos included. Reels are saved one by one, in Profile, Reels. Keep the file somewhere safe: anyone who has it can read it.</T>
      <Button title="Download my data" onPress={() => act(async () => saveText(`gym-buddie-data-${today()}.json`, await repo.exportAll()))} />
      {note && <T live bold>{note}</T>}
      <T>{DISCLAIMER}</T>
      <T size="small" dim>Exercise recognition learned from the MM-Fit dataset (Strömbäck, Huang, Radu) and 3D Exercise Animations by SportsReflector (sportsreflector.com/animations), changed for training, licensed under CC BY 4.0.</T>
      <Button kind="danger" title="Delete everything" onPress={() => setSheet('delete')} />
    </Screen>
  );
}
