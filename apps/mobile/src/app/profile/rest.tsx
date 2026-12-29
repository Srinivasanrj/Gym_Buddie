import { appFrom, type SocialApp } from '@coachmate/rules';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { needsMicrophone } from '../../platform/music';
import { closesItself, openOutside, SocialView } from '../../platform/SocialView';
import { useUser } from '../../state';
import { Button, Card, Chips, Field, Screen, T } from '../../ui/components';
import { useColors } from '../../ui/theme';

const ON_OFF = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] as const;

// The apps for a rest, and what the buddy does by itself between sets. Logging in happens here, before the workout.
export default function RestAndFocus() {
  const { repo } = useUser(), c = useColors(), inset = useSafeAreaInsets();
  const [version, setVersion] = useState(0), [typed, setTyped] = useState(''), [note, setNote] = useState<string | null>(null), [login, setLogin] = useState<SocialApp | null>(null);
  const { data } = useLoad(useCallback(async () => ({ version, apps: await repo.socialApps(), rest: await repo.autoRest(), music: await repo.musicCheck(), names: await repo.nameSongs() === true }), [repo, version]));
  const act = async (work: () => Promise<unknown>) => { setNote(null); try { await work(); } catch (e) { console.error(e); setNote('That was not saved. Try again.'); } setVersion((n) => n + 1); };
  const connect = (app: SocialApp) => { setLogin(app); if (!closesItself) openOutside(app.url); };
  const done = (yes: boolean) => { const app = login!; setLogin(null); if (yes) void act(() => repo.saveSocialApp({ ...app, connected: true })); };
  const add = () => {
    const app = appFrom(typed);
    if (!app) return setNote('I do not know that app. Type its web address, such as example.com.');
    if (data?.apps.some((a) => a.id === app.id)) return setNote(`${app.name} is already in your list.`);
    setTyped(''); void act(() => repo.saveSocialApp(app));
  };

  if (login && closesItself) return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: inset.top, paddingBottom: inset.bottom }}>
      <View style={s.bar}><View style={{ flex: 1 }}><T bold>{`Log in to ${login.name}`}</T></View><Button small title="Cancel" onPress={() => done(false)} /><Button small kind="primary" title="I am logged in" onPress={() => done(true)} /></View>
      <SocialView url={login.url} />
    </View>
  );
  return (
    <Screen footer={<Back />} sheet={login && (
      <>
        <T size="title">{`Did you log in to ${login.name}?`}</T>
        <T>It opened in a new tab. Log in there, then come back here.</T>
        <Button big kind="primary" title="Yes, I am logged in" onPress={() => done(true)} />
        <Button title={`Open ${login.name} again`} onPress={() => openOutside(login.url)} />
        <Button kind="text" title="Not now" onPress={() => done(false)} />
      </>
    )}>
      <T size="title">Rest and focus</T>
      <T size="heading">My apps</T>
      <T>These can open in a rest, for 5 to 10 minutes, and only when you ask. Log in once now, so no rest time is lost. I never see your password.</T>
      {data?.apps.map((a) => (
        <Card key={a.id}>
          <T bold>{a.name}</T>
          <T dim>{a.connected ? 'Connected' : 'Not connected yet'}</T>
          <View style={s.row}>
            <View style={{ flex: 1 }}><Button small kind={a.connected ? 'plain' : 'primary'} label={`${a.connected ? 'Log in again to' : 'Connect'} ${a.name}`} title={a.connected ? 'Log in again' : 'Connect'} onPress={() => connect(a)} /></View>
            <View style={{ flex: 1 }}><Button small label={`Remove ${a.name}`} title="Remove" onPress={() => act(() => repo.removeSocialApp(a.id))} /></View>
          </View>
        </Card>
      ))}
      <Field label="Add the app you use most" value={typed} onChange={setTyped} maxLength={120} placeholder="Snapchat, or a web address" />
      <Button title="Add app" disabled={!typed.trim()} onPress={add} />
      {note && <T live bold>{note}</T>}
      <T size="heading">Rest after 10 reps</T>
      <T>When you train without a plan, your rest starts by itself after 10 reps. If you wait long before the next rep, I offer rest and water. When off, a set ends when you stop.</T>
      {data && <Chips columns={2} label="Rest after 10 reps" options={ON_OFF} selected={[data.rest ? 'on' : 'off']} onPress={(v) => act(() => repo.setAutoRest(v === 'on'))} />}
      <T size="heading">Look for my music</T>
      <T>{needsMicrophone ? 'I check by myself from the start of a workout. The microphone is on for a few seconds, and the sound stays on this device.' : 'From the start of a workout I check if music is playing on this phone. I only see that something plays, not which song, and nothing is recorded.'}</T>
      {data && <Chips columns={2} label="Look for my music" options={ON_OFF} selected={[data.music ? 'on' : 'off']} onPress={(v) => act(() => repo.setMusicCheck(v === 'on'))} />}
      <T size="heading">Name my songs</T>
      <T>When music is on, about 8 seconds of sound go through our server to AudD, which finds the song. Voices nearby can be in it. We do not keep the sound.</T>
      {data && <Chips columns={2} label="Name my songs" options={ON_OFF} selected={[data.names ? 'on' : 'off']} onPress={(v) => act(() => repo.setNameSongs(v === 'on'))} />}
    </Screen>
  );
}
const s = StyleSheet.create({ row: { flexDirection: 'row', gap: 8, marginTop: 8 }, bar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 } });
