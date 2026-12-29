// The user's own playlists, and what they say to control the music.

// id: YouTube's own, the part after list= in the address.
export type Playlist = { id: string; name: string };
const YOUTUBE = /^(?:(?:www|m|music)\.)?youtube\.com$|^youtu\.be$/;
// The playlist in a link the user pasted. private: only its owner can open it, so it cannot play here.
export function playlistFrom(link: string): { id: string } | 'private' | null {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`); } catch { return null; }
  const id = url.searchParams.get('list');
  if (!YOUTUBE.test(url.hostname.toLowerCase()) || !id || !/^[\w-]{2,64}$/.test(id)) return null;
  return /^(?:LL|LM|WL|HL)$/.test(id) ? 'private' : { id };
}

export type MusicCommand = { do: 'next' | 'previous' | 'pause' | 'play' | 'louder' | 'softer' | 'shuffle' } | { do: 'playlist'; id: string };
const WAKE = /^(?:(?:hey|hi|ok|okay) )?(?:buddy|body|buddie)\b[ ,]*/, THING = String.raw`(?:songs?|music|tracks?|tunes?|playlist|paattu|pattu|gaana|gana)`;
const plain = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
export const callsBuddy = (text: string) => WAKE.test(plain(text));
// Only clear, short commands. "Next" alone belongs to the workout, unless the user calls the buddy and says it is about the music.
// strict: the microphone may be hearing the song itself, so words that songs often sing need "Buddy" first.
export function musicCommand(text: string, lists: readonly Playlist[], strict = false): MusicCommand | null {
  const heard = plain(text), called = WAKE.test(heard), t = heard.replace(WAKE, '').replace(/^(?:please|can you|could you) | (?:please|now)$/g, '').trim();
  if (!t || t.split(' ').length > 9 || /\b(?:don't|do not|not|never|suggest|recommend|workout|exercise|set)\b/.test(t)) return null;
  const has = (pattern: string) => new RegExp(pattern, 'u').test(t);
  if (has(String.raw`\b(?:next|skip|change|another|different|adutha|agla)\b.*\b${THING}\b`) || /(?:அடுத்த|மாத்து).*(?:பாட்டு|பாடல்)|(?:अगला|दूसरा).*(?:गाना|गीत)|(?:பாட்டு|பாடல்).*மாத்து/.test(t)) return { do: 'next' };
  if (has(String.raw`\b(?:previous|last|go back|back)\b.*\b${THING}\b`)) return { do: 'previous' };
  if (strict && !called) return null;
  if (has(String.raw`^(?:pause|stop|turn off)\b.*\b${THING}$`)) return { do: 'pause' };
  if (has(String.raw`\b(?:louder|turn (?:it|the (?:music|volume)|music) up|turn up the (?:music|volume)|volume up|increase the volume)\b`)) return { do: 'louder' };
  if (has(String.raw`\b(?:quieter|softer|turn (?:it|the (?:music|volume)|music) down|turn down the (?:music|volume)|volume down|(?:lower|reduce|decrease) the (?:music|volume))\b`)) return { do: 'softer' };
  if (/\bshuffle\b/.test(t)) return { do: 'shuffle' };
  const wanted = /^(?:play|start|put on|open|change to|switch to) (.+)$/.exec(t)?.[1];
  if (wanted) {
    const name = (x: string) => plain(x).replace(/^(?:my|the) | playlist$/g, '').trim(), list = lists.find((l) => name(l.name) === name(wanted)) ?? lists.find((l) => name(l.name).length > 2 && ` ${name(wanted)} `.includes(` ${name(l.name)} `));
    if (list) return { do: 'playlist', id: list.id };
  }
  if (has(String.raw`^(?:play|resume|continue|start)\b(?: (?:the|my|some))* ${THING}$`)) return { do: 'play' };
  // Bare words, once the buddy was called.
  if (called) { if (/^(?:next|skip)$/.test(t)) return { do: 'next' }; if (/^(?:back|previous)$/.test(t)) return { do: 'previous' }; if (/^(?:play|resume)$/.test(t)) return { do: 'play' }; }
  return null;
}
// "Master - Vaathi Coming Lyric | Anirudh (Official Video)": only the part worth saying.
export function videoTitle(title: string): string {
  const short = title.split(/\s*[|([{]/)[0].replace(/\b(?:official|lyrics?|lyrical|video|audio|full|song|4k|hd)\b/gi, ' ').replace(/\s+/g, ' ').replace(/[\s\-–:]+$/, '').trim();
  return (short || title.trim()).slice(0, 60).trim();
}
export const channelName = (name: string) => name.replace(/ - Topic$|VEVO$/i, '').trim().slice(0, 60);

export type MediaKey = 'next' | 'previous' | 'play' | 'pause';
// Whether an order is for another music app on the phone, such as Spotify, and not for the player inside this one. null: it is for this app.
// own: the player here. outside: another app is playing. waiting: the buddy paused another app, so "play" brings that one back.
export function keyFor(c: MusicCommand, { own, outside, waiting, lists }: { own: 'playing' | 'paused' | 'none'; outside: boolean; waiting: boolean; lists: boolean }): MediaKey | null {
  if (own === 'playing' || (c.do !== 'next' && c.do !== 'previous' && c.do !== 'pause' && c.do !== 'play')) return null;
  if (c.do === 'play') return waiting || (own === 'none' && !lists) ? 'play' : null;
  return own === 'none' || outside ? c.do : null;
}
