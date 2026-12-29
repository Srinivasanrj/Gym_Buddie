import { channelName, keyFor, musicCommand, playlistFrom, videoTitle, type MusicCommand, type Playlist } from '@coachmate/rules';
import { Pause, Play, SkipBack, SkipForward, X, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { canPressMediaKey, phonePlays, pressMediaKey } from '../platform/mediaKey';
import { TubePlayer, type Now, type Tube } from '../platform/TubePlayer';
import { playsHere } from '../platform/quieter';
import { onBuddyTalks } from '../platform/voice';
import { useApp } from '../state';
import { Frost, Press } from '../ui/chat';
import { Button, Field, T } from '../ui/components';
import { GLASS } from '../ui/theme';
import { useOrders } from './useOrders';

const QUIET = 0.15, CALLED = 5000; // how loud the music is while the buddy talks, and how long it waits after "Buddy"
const NEEDS_LIST = 'Connect a playlist first, then I can play it and change the songs.';
// covered: a sheet is on top, and YouTube may only play in view. ears: the coach's own microphone is on, so orders come from there.
type Options = { active: boolean; covered: boolean; ears: boolean; own: (text: string) => boolean; calm: () => boolean; tell: (text: string) => void; onSong: (title: string, channel: string | null) => void; onOpen: () => void };

// The user's own YouTube playlists, played inside the app and controlled by voice.
export function usePlaylist({ active, covered, ears, own, calm, tell, onSong, onOpen }: Options) {
  const { repo } = useApp(), [lists, setLists] = useState<Playlist[]>([]), [list, setList] = useState<Playlist | null>(null), [now, setNow] = useState<Now | null>(null);
  const [name, setName] = useState(''), [link, setLink] = useState(''), [note, setNote] = useState<string | null>(null), [voice, setVoice] = useState(false);
  const tube = useRef<Tube>(null), s = useRef({ level: 100, talking: false, called: false, broken: 0, wanted: true, outside: false, song: '', timer: undefined as ReturnType<typeof setTimeout> | undefined });
  useEffect(() => { Promise.all([repo.playlists(), repo.musicVoice()]).then(([all, yes]) => { setLists(all); setVoice(yes); }, console.error); }, [repo]);

  const loud = () => { const x = s.current; tube.current?.volume(x.talking || x.called ? x.level * QUIET : x.level); };
  const on = list !== null;
  useEffect(() => { playsHere(on); return () => playsHere(false); }, [on]);
  useEffect(() => onBuddyTalks((yes) => { s.current.talking = yes; loud(); }), []);
  // If YouTube does not answer, the user hears about it instead of looking at an empty box.
  const [ready, setReady] = useState(false), waiting = list !== null && !ready, silent = useRef(() => {});
  useEffect(() => { if (!waiting) return; const late = setTimeout(() => silent.current(), 20_000); return () => clearTimeout(late); }, [waiting]);
  // Never behind something else, and never in the background.
  const [front, setFront] = useState(true), hidden = !active || covered || !front;
  useEffect(() => { const sub = AppState.addEventListener('change', (x) => setFront(x === 'active')); return () => { sub.remove(); clearTimeout(s.current.timer); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the latest timer is the one to stop
  useEffect(() => { if (hidden) tube.current?.pause(); else if (s.current.wanted) tube.current?.play(); }, [hidden]);

  const start = (x: Playlist) => { s.current.wanted = true; s.current.broken = 0; s.current.song = ''; setNote(null); setNow(null); if (list?.id === x.id) tube.current?.play(); else setReady(false); setList(x); };
  const stop = () => { setList(null); setNow(null); setReady(false); };
  const heardNow = (next: Now) => {
    setNow(next);
    if (next.playing) { s.current.broken = 0; loud(); }
    const title = next.playing && next.title ? videoTitle(next.title) : '';
    if (title && title !== s.current.song) { s.current.song = title; onSong(title, next.channel && channelName(next.channel)); }
  };
  const trouble = (code: number | 'blocked') => {
    if (code === 'blocked') { tell('Tap play on the player once, then I can do the rest.'); return; }
    // Some videos may not be played outside YouTube, so it goes on to the next one.
    if ([100, 101, 150].includes(code) && s.current.broken++ < 5) { tube.current?.next(); return; }
    stop(); tell(code === 0 ? 'YouTube does not answer. Check the internet, then try again.' : 'I could not play that playlist. Make sure it is public or unlisted.');
  };
  useEffect(() => { silent.current = () => trouble(0); });
  // Does it, and gives back what to say. Empty: the music itself is the answer.
  const run = (c: MusicCommand): string => {
    const x = s.current;
    // Another music app on this phone gets the button of a headset.
    const key = canPressMediaKey() ? keyFor(c, { own: !list ? 'none' : now?.playing ? 'playing' : 'paused', outside: phonePlays(), waiting: x.outside, lists: lists.length > 0 }) : null;
    if (key && pressMediaKey(key)) {
      x.outside = key === 'pause';
      if (key !== 'pause') setTimeout(() => { if (!phonePlays() && calm()) tell('I pressed the button, but no music is playing. Start your music app once, then ask me again.'); }, 3000);
      return '';
    }
    x.outside = false;
    if (c.do === 'playlist') { start(lists.find((l) => l.id === c.id)!); return ''; }
    if (!list) {
      if (c.do === 'play' && lists.length) { start(lists[0]); return ''; }
      if (!lists.length) onOpen();
      return lists.length ? 'Say play my music first, then I can change the songs.' : NEEDS_LIST;
    }
    if (c.do === 'play') x.wanted = true; else if (c.do === 'pause') x.wanted = false; else if (c.do === 'next' || c.do === 'previous' || c.do === 'shuffle') x.wanted = true;
    if (c.do === 'louder' || c.do === 'softer') { x.level = Math.max(10, Math.min(100, x.level + (c.do === 'louder' ? 20 : -20))); loud(); return ''; }
    tube.current?.[c.do](); if (c.do === 'previous') tube.current?.play();
    return '';
  };
  const command = (text: string, strict = false): string | null => { const c = musicCommand(text, lists, strict); return c && run(c); };
  const called = (yes: boolean) => { s.current.called = yes; loud(); };
  const canOrder = useOrders(voice && active && !ears, (text) => {
    clearTimeout(s.current.timer); called(false);
    if (own(text)) return false; // that was the buddy. The user may interrupt it at any time
    const say = command(text, now?.playing === true || phonePlays());
    if (say) tell(say);
    return say !== null;
  }, () => { called(true); clearTimeout(s.current.timer); s.current.timer = setTimeout(() => called(false), CALLED); }, () => { setVoice(false); if (calm()) tell('I cannot use the microphone, so please use the buttons for your music.'); });

  const add = () => {
    const got = playlistFrom(link);
    if (got === null) return setNote('That is not a YouTube playlist link. Open the playlist on YouTube, tap Share, and copy the link.');
    if (got === 'private') return setNote('That list is private, so it cannot play here. Use a playlist that is public or unlisted.');
    if (lists.some((l) => l.id === got.id)) return setNote('That playlist is already here.');
    const mine = { id: got.id, name: name.trim() || `My music${lists.length ? ` ${lists.length + 1}` : ''}` };
    setNote(null); setName(''); setLink(''); setLists((all) => [...all, mine]); repo.savePlaylist(mine).catch((e) => { console.error(e); setNote('That was not saved. Try again.'); });
  };
  const player: ReactNode = list && (
    <View style={st.box}>
      <View style={st.video}><TubePlayer ref={tube} list={list.id} onReady={() => { setReady(true); loud(); }} onNow={heardNow} onProblem={trouble} /></View>
      <View style={st.bar}>
        <Frost radius={22} />
        <Control icon={SkipBack} label="Previous song" onPress={() => run({ do: 'previous' })} />
        {now?.playing ? <Control icon={Pause} label="Pause music" onPress={() => run({ do: 'pause' })} /> : <Control icon={Play} label="Play music" onPress={() => run({ do: 'play' })} />}
        <Control icon={SkipForward} label="Next song" onPress={() => run({ do: 'next' })} />
        <Control icon={X} label="Close player" onPress={stop} />
      </View>
    </View>
  );
  const section = (done: () => void): ReactNode => (
    <>
      <T bold>My playlists</T>
      {lists.map((l) => (
        <View key={l.id} style={st.row}>
          <View style={{ flex: 1 }}><Button kind="primary" label={`Play ${l.name}`} title={l.name} onPress={() => { start(l); done(); }} /></View>
          <Button label={`Remove ${l.name}`} title="Remove" onPress={() => { if (list?.id === l.id) stop(); setLists((all) => all.filter((x) => x.id !== l.id)); repo.removePlaylist(l.id).catch(console.error); }} />
        </View>
      ))}
      <T dim>On YouTube or YouTube Music, open your playlist, tap Share and copy the link. It must be public or unlisted.</T>
      <Field label="Playlist link" value={link} onChange={setLink} maxLength={300} placeholder="youtube.com/playlist?list=…" />
      <Field label="Its name, so you can ask for it" value={name} onChange={setName} maxLength={30} placeholder="Gym mix" />
      <Button title="Connect playlist" disabled={!link.trim()} onPress={add} />
      {note && <T live bold>{note}</T>}
      {canOrder && (voice
        ? <><T>Voice control is on. Say “next song”, or “Buddy, pause the music”.</T><Button title="Turn off voice control" onPress={() => { setVoice(false); repo.setMusicVoice(false).catch(console.error); }} /></>
        : <><T>Say “next song” and I change it. I listen all through the workout, with this device’s own speech service. It may send your voice to its maker, such as Google, Microsoft or Apple.</T><Button kind="primary" title="Turn on voice control" onPress={() => { setVoice(true); repo.setMusicVoice(true).catch(console.error); }} /></>)}
    </>
  );
  return { player, section, command, start, lists, on: list !== null, playing: now?.playing === true };
}
const Control = ({ icon: Shape, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) => <Press label={label} onPress={onPress} style={st.icon}><Shape size={20} color={GLASS.accent} /></Press>;
const st = StyleSheet.create({
  box: { width: 200, gap: 6 }, video: { width: 200, height: 200, overflow: 'hidden' },
  bar: { flexDirection: 'row', justifyContent: 'space-between', padding: 4, borderRadius: 22 }, icon: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' }, row: { flexDirection: 'row', gap: 8 },
});
