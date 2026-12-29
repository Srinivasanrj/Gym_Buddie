import { LIMITS } from '@coachmate/config';
import { homeCommand, MUSIC_LINES, musicAsked, MusicWatch, songAnswer, songFact, songLink, songMore, songReply, SONGS, songSaid, songTalk, type FoundSong, type Song, type SongLanguage } from '@coachmate/rules';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { COACH_URL, sendFile } from '../ai';
import { hearMusic, needsMicrophone } from '../platform/music';
import { mayTalk } from '../platform/voice';
import { toWav } from '../platform/wav';
import { useApp } from '../state';
import { usePlaylist } from './usePlaylist';
import { Frost, Pill, Words } from '../ui/chat';
import { Button, Chips, Field, T } from '../ui/components';

const LANGUAGES = (Object.keys(SONGS) as SongLanguage[]).map((l) => ({ value: l, label: l }));
// calm: nobody is talking, so the buddy may say something. moment: during a set nothing is said or looked for.
// clip: a few seconds from the microphone. playing: tells the chat what is on, so it can talk about it.
type Options = { active: boolean; moment: 'start' | 'set' | 'rest'; calm: () => boolean; tell: (text: string) => void; clip: (seconds: number) => Promise<Int16Array | null>; playing: (fact: string | null) => void; ears: boolean; own: (text: string) => boolean; covered: boolean };
type Card = 'heard' | 'quiet' | 'stopped' | 'unknown' | 'found' | 'off';
const CARDS: Record<Exclude<Card, 'found'>, string> = { heard: 'I can hear your music', quiet: 'A song to get going', stopped: 'Your music stopped', unknown: 'I do not know this song', off: 'The microphone is off, so I cannot hear your music' };

// Music, from the moment the workout page opens until it closes. It looks by itself and never asks whether music is on.
// A phone knows whether something is playing. A browser does not, so there the microphone listens for a few seconds.
// Finding the name of the song needs a service on the internet, so the user allows that once.
export function useMusic({ active, moment, calm, tell, clip, playing, ears, own, covered }: Options) {
  const { repo } = useApp(), [watch] = useState(() => new MusicWatch()), [on, setOn] = useState(false), [names, setNames] = useState<boolean | null>(null);
  const [card, setCard] = useState<Card | null>(null), [song, setSong] = useState<FoundSong | null>(null), [open, setOpen] = useState(false), [language, setLanguage] = useState<SongLanguage>('Tamil'), [typed, setTyped] = useState('');
  const [boost, setBoost] = useState<Song>(SONGS.Tamil[0]), state = useRef({ looking: false, songAt: 0, lookups: 0, found: null as FoundSong | null, more: null as string | null, unknown: false, music: false });
  useEffect(() => { Promise.all([repo.musicCheck(), repo.nameSongs()]).then(([yes, may]) => { setNames(may); setOn(yes); }, console.error); }, [repo]);

  // The app's own player knows its song, so nothing has to be listened to. The buddy says it in the next rest.
  const mine = usePlaylist({ active, covered: covered || open, ears, own, calm, tell, onOpen: () => setOpen(true), onSong: (title, channel) => {
    const x: FoundSong = { title, artist: channel ?? 'YouTube', album: null, genre: null, year: null };
    state.current.found = x; state.current.more = channel ? songTalk(x) : null; setSong(x); setCard(null); playing(songFact(x));
  } }), ownMusic = mine.on;

  // Which song it is. Says something only about a song that is new.
  const identify = async (sound: Int16Array | null) => {
    const s = state.current;
    if (!COACH_URL || s.lookups >= LIMITS.music.most) return;
    s.songAt = Date.now(); // also after a problem, so it does not try again at once
    if (!sound && Platform.OS === 'ios') return; // an iPhone stops the music when the microphone opens
    const heard = sound ?? await clip(LIMITS.music.listen);
    if (!heard) return;
    s.lookups++;
    const { song: got } = await sendFile<{ song: FoundSong | null }>('/song', toWav([heard.slice().buffer]), 'audio/wav', { seconds: 12 }), free = latest.current.calm() && latest.current.moment !== 'set';
    if (!got) { if (!s.found && !s.unknown) { s.unknown = true; setCard('unknown'); if (free) tell(MUSIC_LINES.unknown); } return; }
    if (got.title === s.found?.title && got.artist === s.found.artist) return;
    s.found = got; s.more = songMore(got); playing(songFact(got)); setSong(got); setCard('found');
    if (free) tell(songTalk(got)); else s.more = songTalk(got); // said in the next rest
  };
  const look = async (may: boolean) => {
    const s = state.current;
    if (s.looking) return;
    s.looking = true;
    try {
      const { playing: yes, sound } = await hearMusic(LIMITS.music.listen);
      if (yes === null) return;
      if (!latest.current.calm() || latest.current.moment === 'set') { latest.current.soon(); return; } // somebody began to talk or to train, so it looks again later
      const news = watch.saw(yes);
      s.music = yes;
      if (news === 'quiet' || news === 'stopped') {
        const all = Object.values(SONGS).flat();
        setBoost(all[Math.floor(Math.random() * all.length)]); setCard(news); tell(MUSIC_LINES[news]);
        s.found = null; s.unknown = false; setSong(null); playing(null);
      }
      if (!yes) return;
      const due = !s.found || Date.now() - s.songAt > LIMITS.music.song * 1000;
      if (may && due && Date.now() - s.songAt > LIMITS.music.every * 4000) await identify(sound);
      if (news === 'heard' && !s.found && !s.unknown) { setCard('heard'); tell(MUSIC_LINES.heard); }
    } catch (e) {
      console.warn('Music could not be checked', e);
      if (e instanceof Error && e.name === 'NotAllowedError') { setOn(false); setCard('off'); } else if (s.music && !s.found) setCard('heard');
    } finally { s.looking = false; }
  };
  const next = useRef(0), latest = useRef({ look, calm, moment, names, soon: () => {} });
  useEffect(() => { latest.current = { look, calm, moment, names, soon: () => { next.current = Date.now() + 3000; } }; });
  useEffect(() => {
    if (!on || !active || open) return;
    next.current = Math.max(next.current, Date.now() + LIMITS.music.first * 1000);
    const timer = setInterval(() => {
      const s = latest.current;
      if (s.moment === 'set' || state.current.looking || !s.calm() || !mayTalk()) return; // a browser gives no sound before the first tap
      // One more thing about the song, once, in a rest.
      const more = s.moment === 'rest' ? state.current.more : null;
      if (more) { state.current.more = null; next.current = Math.max(next.current, Date.now() + 10_000); tell(more); return; }
      if (Date.now() < next.current || ownMusic) return;
      next.current = Date.now() + (needsMicrophone ? LIMITS.music.everyMic : LIMITS.music.every) * 1000; void s.look(s.names === true);
    }, 500);
    return () => clearInterval(timer);
  }, [on, active, open, tell, ownMusic]);

  const allow = () => { setNames(true); setCard(null); state.current.songAt = 0; next.current = 0; repo.setNameSongs(true).catch(console.error); };
  const know = (title: string) => { setCard(null); setOpen(false); setTyped(''); playing(`The user says this song is playing: "${title}".`); return songReply(title); };
  const play = (x: Song) => {
    setOpen(false); setCard(null);
    Linking.openURL(songLink(x)).then(() => tell(`${x.title}? Yes! That is workout energy.`), (e) => { console.error(e); tell('I could not open your music. Try your music app.'); });
  };
  const suggest = card === 'quiet' || card === 'stopped', once = card === 'heard' && names === null && COACH_URL !== null;
  const box: ReactNode = !active || open || moment === 'set' || !card ? null : (
    <View style={s.card}>
      <Frost radius={24} />
      <Words live kind="strong">{card === 'found' ? song?.title ?? '' : CARDS[card]}</Words>
      {card === 'found' && song && <Words>{[song.artist, song.album, song.genre, song.year && `${song.year} release`].filter(Boolean).join(' · ')}</Words>}
      {suggest && <Words>{`${boost.title}, ${boost.by}`}</Words>}
      {once && <Words>To name your songs, about 8 seconds of sound go through our server to AudD. Voices nearby can be in it. Allow it once, and I do it by myself from then on.</Words>}
      <View style={s.line}>
        {once && <Pill kind="main" title="Allow once" onPress={allow} />}
        {suggest && mine.lists.length > 0 && <Pill kind="main" title={`Play ${mine.lists[0].name}`} onPress={() => { setCard(null); mine.start(mine.lists[0]); }} />}
        {suggest && <><Pill title="Play it" onPress={() => play(boost)} /><Pill title="More songs" onPress={() => setOpen(true)} /></>}
        <Pill title="Not now" onPress={() => { setCard(null); if (once) { setNames(false); repo.setNameSongs(false).catch(console.error); } }} />
      </View>
    </View>
  );
  const sheet: ReactNode = active && open ? (
    <>
      <T size="title">Music</T>
      {mine.section(() => setOpen(false))}
      {song && <><T bold>{`${song.title}, ${song.artist}`}</T><T>{[song.album && `Album: ${song.album}`, song.genre && `Style: ${song.genre}`, song.year && `This release: ${song.year}`].filter(Boolean).join('. ')}</T></>}
      <Field label={song ? 'Is it another song?' : 'Song name'} value={typed} onChange={setTyped} maxLength={40} placeholder="Song name" />
      {typed.trim() !== '' && <Button kind="primary" title="That is my song" onPress={() => tell(know(typed.trim()))} />}
      <T bold>Songs for a boost</T>
      <Chips label="Language" options={LANGUAGES} selected={[language]} onPress={setLanguage} />
      {SONGS[language].map((x) => <Button key={x.title} title={`${x.title}, ${x.by}`} onPress={() => play(x)} />)}
      <T dim>Songs open in YouTube Music.</T>
      <Button kind="text" title="Close" onPress={() => setOpen(false)} />
    </>
  ) : null;
  return {
    player: mine.player, order: (text: string) => mine.command(text),
    card: box, sheet, busy: active && open, open: () => setOpen(true),
    // What the user says about music. null: about something else.
    heard: (text: string): string | null => {
      if (homeCommand(text)) return null;
      const about = songAnswer(text, state.current.found);
      if (about) { if (!state.current.found) next.current = 0; return about; }
      const said = songSaid(text);
      if (said) return know(said);
      if (!musicAsked(text)) return null;
      if (moment === 'set') return 'Finish this set first, then ask me for a song.';
      setOpen(true); return 'I have some ideas. Pick one.';
    },
  };
}
const s = StyleSheet.create({ card: { borderRadius: 24, padding: 12, gap: 8 }, line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 } });
