import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMusic, lookAtSound, MUSIC_LINES, musicAsked, MusicWatch, songAnswer, songFact, SONGS, songLink, songMore, songSaid, songTalk, urgentInText, type FoundSong } from '../src/index.ts';

for (const [text, asked, want] of [
  ['I’m listening to Vaathi Coming', false, 'Vaathi Coming'], ['Believer is playing now', false, 'Believer'], ['this song is Zinda.', false, 'Zinda'], ['Vaathi Coming', true, 'Vaathi Coming'], ['It’s Believer', true, 'Believer'],
  ['Vaathi Coming', false, null], ['no', true, null], ['I don’t know', true, null], ['what song is playing?', true, null], ['music is playing', false, null], ['ten more reps', false, null],
] as const) test(`song in: ${text}${asked ? ' (just asked)' : ''}`, () => assert.equal(songSaid(text, asked), want));

test('music that is on is noticed once, the gap between two songs is ignored, and the end is noticed', () => {
  const w = new MusicWatch();
  assert.deepEqual([true, true, false, true, false, false, false, true].map((x) => w.saw(x)), ['heard', null, null, null, null, 'stopped', null, null]);
  const later = new MusicWatch();
  assert.deepEqual([false, false, true].map((x) => later.saw(x)), ['quiet', null, 'heard']);
});
const sound = (f: (t: number, i: number) => number) => Int16Array.from({ length: 80_000 }, (_, i) => f(i / 16_000, i));
let seed = 7; const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
test('a tune is music; silence, a hiss, a hum and a fan are not', () => {
  const tones = [262, 330, 392, 349, 440, 523]; let low = 0;
  assert.equal(isMusic(lookAtSound(sound((t) => { const beat = t % 0.5, f = tones[Math.floor(t * 2) % 6]; return 6000 * Math.exp(-3 * beat) * (Math.sin(6.283 * f * t) + 0.5 * Math.sin(12.566 * f * t)); }))), true);
  assert.equal(isMusic(lookAtSound(sound(() => chance() * 20))), false);
  assert.equal(isMusic(lookAtSound(sound(() => chance() * 6000))), false);
  assert.equal(isMusic(lookAtSound(sound((t) => 3000 * Math.sin(377 * t) + chance() * 300))), false);
  assert.equal(isMusic(lookAtSound(sound(() => (low = low * 0.98 + chance() * 1500)))), false);
  assert.equal(isMusic(lookAtSound(new Int16Array(0))), false);
});
test('music is suggested only when asked for, with safe links and lines', () => {
  assert.ok(musicAsked('suggest some music') && musicAsked('I need a song') && !musicAsked('no music please') && !musicAsked('I need water'));
  for (const s of Object.values(SONGS).flat()) assert.equal(new URL(songLink(s)).searchParams.get('q'), `${s.title} ${s.by}`);
  for (const line of Object.values(MUSIC_LINES)) assert.equal(urgentInText(line), null, line);
});

const found: FoundSong = { title: 'Vaathi Coming', artist: 'Anirudh Ravichander', album: 'Master', genre: 'Tamil', year: 2020 };
test('the buddy talks about the song that was found, and never says the year of a release', () => {
  assert.equal(songTalk(found), 'This is Vaathi Coming by Anirudh Ravichander. South Indian beats and training belong together.');
  assert.match(songMore(found)!, /on the album Master/); assert.match(songMore({ ...found, album: 'vaathi coming' })!, /Tamil going/);
  assert.equal(songMore({ ...found, album: null, genre: null }), null);
  for (const line of [songTalk(found), songMore(found)!, songFact(found)]) { assert.doesNotMatch(line, /2020/); assert.ok(line.split(' ').length <= 30, line); }
  for (const line of Object.values(MUSIC_LINES)) assert.doesNotMatch(line, /\?/, 'it finds out by itself, so it never asks');
});
for (const [text, want] of [['what song is playing', /Vaathi Coming by Anirudh/], ['What’s this song?', /Vaathi Coming/], ['who sings this?', /Anirudh/], ['who is the singer', /Anirudh/], ['which album is it from', /Master/], ['tell me about this song', /Master/],
  ['what should I do next', null], ['which song should I play', null], ['suggest a song', null], ['what is a squat', null], ['who are you', null]] as const) test(`about the song: ${text}`, () => {
  const got = songAnswer(text, found); if (want) assert.match(got ?? '', want); else assert.equal(got, null);
});
test('asked before the song is known, it says so', () => assert.match(songAnswer('what song is playing', null)!, /do not know this song yet/));
