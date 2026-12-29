import { LIMITS } from '@coachmate/config';
import { byUse, homeCommand, REST_LINES, socialAsked, type SocialApp } from '@coachmate/rules';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { closesItself, openOutside } from '../platform/SocialView';
import { useApp } from '../state';
import { Frost, Pill, Words } from '../ui/chat';
import { Button, Chips, T } from '../ui/components';
import { SocialBreak, type Break } from './SocialBreak';

const MINUTES = LIMITS.rest.social.map((m) => ({ value: m, label: `${m} min` }));
// rest: names the rest that is on now, or null during a set. quiet: the user is talking, so nothing is said in between.
// waterAfter: seconds into the rest before the first spoken reminder.
type Options = { rest: string | null; quiet: boolean; waterAfter: number; tell: (text: string) => void; onAway: () => void; onBack: () => void };

// Everything the buddy offers between two sets: water again and again, and a social app when the user asks.
export function useRest({ rest, quiet, waterAfter, tell, onAway, onBack }: Options) {
  const [round, setRound] = useState(0), [drank, setDrank] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null); // the rest in which the social sheet was opened
  const { repo } = useApp(), [apps, setApps] = useState<SocialApp[]>([]), [picked, setPicked] = useState<string | null>(null), app = apps.find((a) => a.id === picked) ?? apps[0], [minutes, setMinutes] = useState<number>(LIMITS.rest.social[0]), [away, setAway] = useState<Break | null>(null);
  const due = `${rest}-${round}`, asking = !away && rest !== null && open === rest, busy = away !== null || asking;
  useEffect(() => { repo.socialApps().then(setApps, console.error); }, [repo]);

  const latest = useRef({ tell, quiet });
  useEffect(() => { latest.current = { tell, quiet }; });
  useEffect(() => {
    if (rest === null || busy) return;
    const { water } = REST_LINES;
    let n = 0, timer: ReturnType<typeof setTimeout>;
    const remind = () => {
      if (latest.current.quiet) { timer = setTimeout(remind, 3000); return; } // never into the middle of a sentence
      setRound((r) => r + 1);
      latest.current.tell(water[n % water.length]);
      n++; timer = setTimeout(remind, LIMITS.rest.waterAgain * 1000);
    };
    timer = setTimeout(remind, waterAfter * 1000);
    return () => clearTimeout(timer);
  }, [rest, busy, waterAfter]);

  const show = () => { if (rest !== null) setOpen(rest); };
  const leave = () => {
    if (!app) return;
    setOpen(null); onAway();
    if (!closesItself) openOutside(app.url);
    const used = { ...app, uses: app.uses + 1 };
    setApps((all) => byUse(all.map((a) => (a.id === used.id ? used : a)))); repo.saveSocialApp(used).catch(console.error);
    setAway({ app, minutes, until: Date.now() + minutes * 60_000 });
  };
  const back = (timeUp: boolean) => {
    const name = away?.app.name ?? 'it';
    setAway(null); onBack();
    tell(!timeUp ? 'Welcome back. Start when you are ready.' : closesItself ? `Time is up, so I closed ${name}. Ready for the next set?` : `Time is up. Please close ${name}. Ready for the next set?`);
  };
  const sheet: ReactNode = asking ? (
    <>
      <T size="title">Social break</T>
      <T>{closesItself ? 'It opens in here, and I close it when the time is up.' : 'It opens in a new tab, and I call you when the time is up.'}</T>
      {app ? <Chips columns={2} label="App" options={apps.map((a) => ({ value: a.id, label: a.name }))} selected={[app.id]} onPress={setPicked} /> : <T>You have no apps here yet. Add one under You, Rest and focus.</T>}
      <Chips label="How long" options={MINUTES} selected={[minutes]} onPress={setMinutes} />
      {app && <Button big kind="primary" title={`Open ${app.name} for ${minutes} min`} onPress={leave} />}
      <Button kind="text" title="Not now" onPress={() => setOpen(null)} />
    </>
  ) : null;

  const card: ReactNode = rest === null || busy ? null : (
    <View style={s.card}>
      <Frost radius={24} />
      {drank !== due && <View style={s.line}><Words kind="strong" style={{ flexGrow: 1 }}>Drink some water</Words><Pill kind="main" title="I had some" onPress={() => setDrank(due)} /></View>}
      <View style={s.line}><Pill title="Social break" onPress={show} /></View>
    </View>
  );
  return {
    card, sheet, busy, away: away !== null,
    cover: away ? <SocialBreak {...away} onLastMinute={() => tell(REST_LINES.lastMinute)} onEnd={back} /> : null,
    // What the user says about social apps. null: about something else.
    heard: (text: string): string | null => {
      if (homeCommand(text) === 'hurt') return null;
      const social = socialAsked(text, apps);
      if (social) { if (rest === null) return REST_LINES.notNow; if (social !== 'any') setPicked(social.id); show(); return 'Sure, you earned it. How long do you want?'; }
      return null;
    },
  };
}
const s = StyleSheet.create({ card: { borderRadius: 24, padding: 12, gap: 8 }, line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 } });
