import { PERSONAS, PICKED, WEEKDAYS, type Persona } from '@coachmate/rules';
import { useRouter, type Href } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AREAS, GOALS, KIT, LEVELS } from '../../features/facts';
import { say, setVoicePersona } from '../../platform/voice';
import { today, useUser } from '../../state';
import { Pill, Press, Words } from '../../ui/chat';
import { Button, Chips, Field, Sheet, T } from '../../ui/components';
import { Glow } from '../../ui/Orb';
import { GLASS, useColors } from '../../ui/theme';

const BUDDIES = PERSONAS.map((p) => ({ value: p.id, label: p.id === 'bestie' ? 'Bestie (female voice)' : 'Bro (male voice)' }));
const healthInChat = () => ({ pathname: '/' as const, params: { health: String(Date.now()) } }); // new each time, so the chat asks again
type Fact = 'Name' | 'Why you train' | 'Goal' | 'Experience' | 'Go easy on' | 'Equipment at home';
const toggle = <V,>(list: readonly V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const names = <V,>(all: readonly { value: V; label: string }[], mine: readonly V[]) => all.filter((x) => mine.includes(x.value)).map((x) => x.label).join(', ');

// What the buddy goes by. It learns this from the chat, and here the user can check and correct it.
export default function You() {
  const { repo, user, reload } = useUser(), router = useRouter(), c = useColors(), inset = useSafeAreaInsets();
  const [changing, setChanging] = useState<Fact | null>(null), [name, setName] = useState(''), [why, setWhy] = useState('');
  const [asking, setAsking] = useState(false), [problem, setProblem] = useState(false);
  const act = async (work: () => Promise<unknown>) => { try { await work(); await reload(); setProblem(false); setAsking(false); } catch (e) { console.error(e); setProblem(true); } };
  // The new voice says hello at once, and reads the chat from then on, unless that was turned off.
  const pick = (who: Persona) => act(async () => {
    await repo.setPersona(who); setVoicePersona(who);
    if (!await repo.voiceOn()) return;
    if (await repo.chatAloud() == null) await repo.setChatAloud(true);
    say(PICKED[who], { chat: true });
  });
  const askHealth = () => router.navigate(healthInChat());
  const facts: [Fact, string][] = [
    ['Name', user.name || 'Not told yet'], ['Why you train', user.purpose ?? 'Not told yet'], ['Goal', names(GOALS, [user.goal])], ['Experience', names(LEVELS, [user.experience])], ['Go easy on', names(AREAS, user.injuries) || 'Nothing'], ['Equipment at home', names(KIT, user.equipment) || 'None'],
  ];
  const line = (title: string, value: string | null, to: Href | (() => void), first?: boolean) => (
    <Press key={title} label={value ? `${title}: ${value}` : title} onPress={typeof to === 'function' ? to : () => router.push(to)} style={[s.row, !first && { borderTopWidth: 1, borderColor: GLASS.line }]}>
      <Words style={{ flex: 1 }}>{title}</Words>{value && <Words color={c.dim} style={{ maxWidth: '55%', textAlign: 'right' }}>{value}</Words>}<ChevronRight size={18} color={c.dim} />
    </Press>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Glow calm />
      <ScrollView aria-hidden={asking || changing !== null} showsVerticalScrollIndicator={false} contentContainerStyle={[s.page, { paddingTop: inset.top + 24, paddingBottom: inset.bottom + 116 }]}>
        <Words kind="hero">{user.name || 'You'}</Words>
        {problem && !asking && <Words live color={c.bad}>That was not saved. Try again.</Words>}
        {!user.screened && (
          <View style={[s.glass, s.note]}>
            <Words kind="title">I am keeping it gentle for now</Words><Words>For real strength work I need one health answer first.</Words>
            <View style={s.left}><Pill kind="main" title="Answer the health question" onPress={askHealth} /></View>
          </View>
        )}
        {user.screened && user.screening === 'see_doctor' && (
          <View style={[s.glass, s.note]}>
            <Words kind="title">Please speak with a doctor first</Words><Words>Your health answers mean strength training needs a doctor’s approval. Until then, you get only easy mobility.</Words>
            <View style={s.left}><Pill kind="main" title="A doctor has cleared me" onPress={() => setAsking(true)} /></View>
          </View>
        )}
        <View style={[s.glass, { gap: 10 }]}>
          <Words kind="title">Rest and focus</Words>
          <Words>Connect the apps you use most, so they are ready in your rest. They stay closed while you train.</Words>
          <View style={s.left}><Pill kind="main" title="Connect my apps" onPress={() => router.push('/profile/rest')} /></View>
        </View>
        <View style={s.glass}>
          <Words kind="title">What I go by</Words>
          <Words kind="note" color={c.dim}>Just tell me in the chat when something changes, or tap to correct it.</Words>
          <View style={{ marginTop: 6 }}>
            {facts.map(([title, value], i) => line(title, value, () => { setName(user.name); setWhy(user.purpose ?? ''); setProblem(false); setChanging(title); }, i === 0))}
            {user.screened && user.screening !== 'see_doctor' && line('Health question', 'None of these', askHealth)}
            {line('Training days', user.freeDays.map((d) => WEEKDAYS[d.weekday].slice(0, 3)).join(', ') || 'Not fixed', '/profile/days')}
          </View>
        </View>
        <View style={[s.glass, { gap: 12 }]}>
          <Words kind="title">Your buddy</Words>
          <Chips columns={2} label="Your buddy" options={BUDDIES} selected={user.persona ? [user.persona] : []} onPress={(v) => { void pick(v); }} />
        </View>
        <View style={s.glass}>
          {line('Bring a trainer’s plan', null, '/profile/days', true)}
          {line('Food and sleep answers', null, '/profile/answers')}
          {line('Settings and privacy', null, '/profile/settings')}
        </View>
      </ScrollView>
      {changing && (
        <Sheet inTabs>
          <T size="title">{changing}</T>
          {changing === 'Name' && <Field label="What should I call you?" value={name} onChange={setName} maxLength={40} />}
          {changing === 'Why you train' && <Field label="In your own words" value={why} onChange={setWhy} maxLength={200} />}
          {changing === 'Goal' && <Chips label="Goal" options={GOALS} selected={[user.goal]} onPress={(goal) => { void act(() => repo.correct({ goal }, today())); }} />}
          {changing === 'Experience' && <Chips label="Experience" options={LEVELS} selected={[user.experience]} onPress={(experience) => { void act(() => repo.correct({ experience }, today())); }} />}
          {changing === 'Go easy on' && <><T>I leave out exercises that load these.</T><Chips label="Go easy on" options={AREAS} selected={user.injuries} onPress={(v) => { void act(() => repo.correct({ injuries: toggle(user.injuries, v) }, today())); }} /></>}
          {changing === 'Equipment at home' && <Chips label="Equipment" options={KIT} selected={user.equipment} onPress={(v) => { void act(() => repo.correct({ equipment: toggle(user.equipment, v) }, today())); }} />}
          {problem && <T live bold>That was not saved. Try again.</T>}
          <Button big kind="primary" title="Done" onPress={() => { if (changing === 'Name' && name.trim() !== user.name) void act(() => repo.correct({ name: name.trim() }, today())); if (changing === 'Why you train' && why.trim() !== (user.purpose ?? '')) void act(() => repo.correct({ purpose: why.trim() || null }, today())); setChanging(null); }} />
        </Sheet>
      )}
      {asking && (
        <Sheet inTabs>
          <T size="title">Has a doctor cleared you to exercise?</T>
          <T>Only continue if a doctor knows about your answers and said you can exercise. Your workouts can then include strength work.</T>
          {problem && <T live bold>That was not saved. Try again.</T>}
          <Button big kind="primary" title="Yes, continue" onPress={() => { void act(() => repo.doctorCleared(today())); }} />
          <Button kind="text" title="Not yet" onPress={() => setAsking(false)} />
        </Sheet>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16, gap: 14 },
  glass: { borderRadius: 24, padding: 18, borderWidth: 1, borderColor: GLASS.edge, backgroundColor: GLASS.fill, boxShadow: GLASS.shadow },
  note: { gap: 10, backgroundColor: GLASS.red },
  left: { flexDirection: 'row' },
  row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
