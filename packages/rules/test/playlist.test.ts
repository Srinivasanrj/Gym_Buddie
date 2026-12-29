import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callsBuddy, channelName, homeCommand, keyFor, musicCommand, playlistFrom, videoTitle } from '../src/index.ts';

const lists = [{ id: 'PLa', name: 'Gym mix' }, { id: 'PLb', name: 'My Tamil hits' }];
for (const [text, want] of [
  ['next song', 'next'], ['Change to the next song, please.', 'next'], ['skip this song', 'next'], ['play another song', 'next'], ['change the music', 'next'], ['adutha pattu', 'next'], ['அடுத்த பாட்டு', 'next'], ['अगला गाना', 'next'], ['Buddy, next', 'next'],
  ['previous song', 'previous'], ['pause the music', 'pause'], ['stop the song', 'pause'], ['turn it up', 'louder'], ['volume down', 'softer'], ['shuffle my playlist', 'shuffle'], ['play music', 'play'], ['Hey Buddy, resume', 'play'],
  ['play gym mix', 'PLa'], ['put on my gym mix playlist', 'PLa'], ['play Tamil hits', 'PLb'],
  ['next', null], ['skip', null], ['pause', null], ['stop', null], ['next exercise', null], ['skip this set', null], ['stop the workout', null], ['don’t stop the music', null], ['suggest another song', null], ['who sings this song', null], ['I like this song a lot', null], ['play fair', null],
] as const) test(`music order: ${text}`, () => { const c = musicCommand(text, lists); assert.equal(c && (c.do === 'playlist' ? c.id : c.do), want); });

test('with music on, words that songs sing need the buddy to be called first', () => {
  assert.equal(musicCommand('play the music', lists, true), null); assert.equal(musicCommand('stop the music', lists, true), null);
  assert.equal(musicCommand('Buddy, stop the music', lists, true)?.do, 'pause'); assert.equal(musicCommand('next song', lists, true)?.do, 'next');
  assert.ok(callsBuddy('hey buddy') && !callsBuddy('nobody'));
});
test('workout words keep their meaning', () => { for (const w of ['skip', 'pause', 'next', 'stop']) assert.ok(homeCommand(w) && !musicCommand(w, lists), w); });
test('only a playlist that can be opened by link is taken', () => {
  assert.deepEqual(playlistFrom('https://www.youtube.com/playlist?list=PLC77007E23FF423C6'), { id: 'PLC77007E23FF423C6' });
  assert.deepEqual(playlistFrom('music.youtube.com/playlist?list=PLabc_-1&si=x'), { id: 'PLabc_-1' });
  assert.equal(playlistFrom('https://www.youtube.com/playlist?list=LL'), 'private');
  for (const bad of ['', 'hello', 'https://www.youtube.com/watch?v=abc', 'https://evil.com/?list=PLabc', 'https://youtube.com.evil.com/?list=PLabc', 'https://www.youtube.com/playlist?list=a"><script>']) assert.equal(playlistFrom(bad), null, bad);
});
test('titles are short enough to say', () => {
  assert.equal(videoTitle('Master - Vaathi Coming Lyric | Thalapathy Vijay | Anirudh'), 'Master - Vaathi Coming'); assert.equal(videoTitle('Believer (Official Music Video)'), 'Believer');
  assert.equal(videoTitle('(Untitled)'), '(Untitled)'); assert.equal(channelName('Anirudh Ravichander - Topic'), 'Anirudh Ravichander');
});

test('orders reach Spotify or another music app when that is what plays', () => {
  const at = (what: 'next' | 'previous' | 'pause' | 'play' | 'louder', own: 'playing' | 'paused' | 'none', outside: boolean, waiting = false, some = true) => keyFor({ do: what }, { own, outside, waiting, lists: some });
  for (const k of ['next', 'previous', 'pause'] as const) { assert.equal(at(k, 'none', true), k); assert.equal(at(k, 'paused', true), k); assert.equal(at(k, 'playing', true), null); assert.equal(at(k, 'paused', false), null); }
  assert.equal(at('play', 'none', false, true), 'play', 'it was paused by the buddy, so it comes back'); assert.equal(at('play', 'none', false, false, false), 'play'); assert.equal(at('play', 'none', false), null, 'the user has a playlist here');
  assert.equal(at('louder', 'none', true), null); assert.equal(keyFor({ do: 'playlist', id: 'PLa' }, { own: 'none', outside: true, waiting: true, lists: true }), null);
});
