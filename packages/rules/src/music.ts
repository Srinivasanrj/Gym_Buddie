// Music while training: is something playing, what to say about it, and what to suggest. The sound is judged on the device and never kept.

export type Song = { title: string; by: string };
export const SONGS = {
  Tamil: [{ title: 'Vaathi Coming', by: 'Anirudh Ravichander' }, { title: 'Aaluma Doluma', by: 'Anirudh Ravichander' }, { title: 'Surviva', by: 'Anirudh Ravichander' }],
  Hindi: [{ title: 'Chak De! India', by: 'Sukhwinder Singh' }, { title: 'Zinda', by: 'Siddharth Mahadevan' }, { title: 'Sultan', by: 'Sukhwinder Singh' }],
  English: [{ title: 'Eye of the Tiger', by: 'Survivor' }, { title: 'Believer', by: 'Imagine Dragons' }, { title: 'Till I Collapse', by: 'Eminem' }],
} satisfies Record<string, Song[]>;
export type SongLanguage = keyof typeof SONGS;
export const songLink = (s: Song) => `https://music.youtube.com/search?q=${encodeURIComponent(`${s.title} ${s.by}`)}`;

// Statements, not questions: the app finds out by itself.
export const MUSIC_LINES = {
  heard: 'I can hear your music. Nice start!',
  quiet: 'It is quiet in here. I picked a song to get you going.',
  stopped: 'Your music stopped. I have another song ready for you.',
  unknown: 'I like this beat, but I do not know this song.',
} as const;

// What the recognition service found. year: of this release, which may be a later edition, so it is shown but never said.
export type FoundSong = { title: string; artist: string; album: string | null; genre: string | null; year: number | null };
const KINDS: [RegExp, string][] = [[/hip.?hop|rap/i, 'Those beats were made for strong reps.'], [/rock|metal/i, 'Those guitars will carry your last reps.'], [/dance|electro|house|edm/i, 'That beat is a great pace to move to.'], [/tamil|telugu|kollywood|tollywood|malayalam|kannada/i, 'South Indian beats and training belong together.'], [/bollywood|hindi|punjabi|bhangra|indian/i, 'That one brings the whole gym to life.'], [/pop/i, 'Easy to sing along, but save your breath for the set.']];
const taste = (s: FoundSong) => KINDS.find(([k]) => k.test(s.genre ?? ''))?.[1] ?? 'Good choice for a workout.';
export const songTalk = (s: FoundSong) => `This is ${s.title} by ${s.artist}. ${taste(s)}`;
// One more thing about it, for the next rest. null: nothing more is known.
export function songMore(s: FoundSong): string | null {
  const album = s.album && s.album.toLowerCase() !== s.title.toLowerCase() ? s.album : null;
  if (album) return `${s.title} is on the album ${album}. Let the next set follow the beat.`;
  return s.genre ? `${s.artist} keeps the ${s.genre} going. Let the next set follow the beat.` : null;
}
export const songFact = (s: FoundSong) => `Music playing now, found by a recognition service: "${s.title}" by ${s.artist}${s.album ? `, album "${s.album}"` : ''}${s.genre ? `, genre ${s.genre}` : ''}. The user may talk about it.`;
// A question about the song that is on. null: about something else.
export function songAnswer(text: string, s: FoundSong | null): string | null {
  const t = tidy(text).toLowerCase(), about = /\b(?:song|music|track|album|singer|artist|tune)\b/.test(t);
  const who = /\bwho(?:'s| is)? (?:sings?|singing|made|the (?:singer|artist))\b/.test(t), album = /\b(?:which|what|name of the)\b.*\balbum\b/.test(t);
  const name = /\bwhat(?:'s| is)? (?:playing|this song|the song|that song)\b/.test(t) || (about && /\b(?:what|which|name|tell me about|know)\b.*\b(?:song|music|track|tune)\b/.test(t) && !/\b(?:should|can|suggest|recommend|good)\b/.test(t));
  if (!who && !album && !name) return null;
  if (!s) return 'I do not know this song yet. I will keep listening for it.';
  if (who) return `That is ${s.artist}, with ${s.title}.`;
  if (album) return s.album ? `It is on the album ${s.album}.` : `I know it is ${s.title} by ${s.artist}, but not the album.`;
  return `This is ${s.title} by ${s.artist}${s.album ? `, from the album ${s.album}` : ''}.`;
}

const tidy = (text: string) => text.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
const NO_TITLE = /^(?:it|that|this|you|yes|yeah|yep|no|nope|nothing|okay|ok|done|stop|wait|hello|hi|what|(?:a |some |the |my )?(?:song|songs|music)|i (?:don't|do not) know|not sure)$/i;
// The song the user says is on, in their own words. asked: they were just asked for it, so a short answer is the title.
export function songSaid(text: string, asked = false): string | null {
  const t = tidy(text), clean = (x: string) => x.replace(/[.!,]+$/, '').replace(/ (?:right )?now$/i, '').trim();
  if (/\?|\b(?:not|never|don't|isn't)\b/i.test(t)) return null;
  const m = /\b(?:i'm|i am|im) (?:listening to|playing) (.+)$/i.exec(t) ?? /^(?:the|this|my) song (?:is|is called) (.+)$/i.exec(t) ?? /^(?:it's |it is )?(.+?) is playing(?: now| right now)?[.!]?$/i.exec(t);
  const title = m ? clean(m[1]) : asked && t.split(' ').length <= 6 ? clean(t.replace(/^(?:it's|it is)(?: called)? /i, '')) : '';
  return !title || title.length > 40 || NO_TITLE.test(title) ? null : title;
}
export const songReply = (title: string) => `${title}? Great taste! Let us save the best part for your last reps.`;
export const musicAsked = (text: string) => { const t = tidy(text).toLowerCase(); return !/\b(?:don't|do not|not|no|stop)\b/.test(t) && /\b(?:suggest|recommend|need|want|play|give me|put on)\b.*\b(?:songs?|music|playlist|track)\b/.test(t); };

// Follows whether music is on during a workout, and says when that is worth a word. Two quiet looks in a row: the gap between two songs is not the end.
export class MusicWatch {
  private first = true; private on = false; private gone = 0; private told = false;
  saw(playing: boolean): 'heard' | 'quiet' | 'stopped' | null {
    const start = this.first; this.first = false;
    if (playing) { this.gone = 0; if (this.on) return null; this.on = true; if (this.told) return null; this.told = true; return 'heard'; }
    if (start) return 'quiet';
    if (!this.on || ++this.gone < 2) return null;
    this.on = false; this.gone = 0;
    return 'stopped';
  }
}

const SIZE = 1024, RATE = 16_000;
// The strength of each pitch in one short piece of sound.
function pitches(sound: Float32Array): Float32Array {
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE);
  for (let i = 0, j = 0; i < SIZE; i++) {
    re[j] = sound[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
    let bit = SIZE >> 1; while (j & bit) { j ^= bit; bit >>= 1; } j ^= bit;
  }
  for (let len = 2; len <= SIZE; len <<= 1) for (let k = 0; k < len / 2; k++) {
    const a = (-2 * Math.PI * k) / len, c = Math.cos(a), s = Math.sin(a);
    for (let i = k; i < SIZE; i += len) { const j = i + len / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
  }
  const out = new Float32Array(SIZE / 2);
  for (let i = 0; i < out.length; i++) out[i] = re[i] * re[i] + im[i] * im[i];
  return out;
}
export type SoundLook = { loud: number; gaps: number; noisy: number; change: number; beat: number };
// gaps: how much of it is nearly silent, as between words. noisy: 1 is a hiss, 0 is pure tones. change: how much the pitches move, which a steady hum does not. beat: how much the loudness moves, which a fan does not.
export function lookAtSound(sound: Int16Array): SoundLook {
  const levels: number[] = [], flat: number[] = [], moves: number[] = [], from = Math.round((100 * SIZE) / RATE), to = Math.round((5000 * SIZE) / RATE);
  let before: Float32Array | null = null;
  for (let at = 0; at + SIZE <= sound.length; at += SIZE) {
    const part = new Float32Array(SIZE); let sum = 0;
    for (let i = 0; i < SIZE; i++) { part[i] = sound[at + i] / 32768; sum += part[i] * part[i]; }
    levels.push(Math.sqrt(sum / SIZE));
    const p = pitches(part).slice(from, to); let logs = 0, all = 0;
    for (const v of p) { logs += Math.log(v + 1e-12); all += v + 1e-12; }
    flat.push(Math.exp(logs / p.length) / (all / p.length));
    if (before) { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < p.length; i++) { const x = Math.sqrt(p[i]), y = Math.sqrt(before[i]); ab += x * y; aa += x * x; bb += y * y; } moves.push(1 - ab / (Math.sqrt(aa * bb) + 1e-12)); }
    before = p;
  }
  const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0), loud = mean(levels);
  return { loud, gaps: levels.length ? levels.filter((v) => v < loud * 0.4).length / levels.length : 1, noisy: mean(flat), change: mean(moves), beat: loud ? Math.sqrt(mean(levels.map((v) => (v - loud) ** 2))) / loud : 0 };
}
// Talking jumps between sounds far more than music does. Measured with ringtones, computer speech, a hum and a fan. Not yet checked in a real gym.
export const isMusic = (l: SoundLook) => l.loud > 0.003 && l.noisy < 0.5 && l.change > 0.02 && l.change < 0.48 && l.beat > 0.2;
