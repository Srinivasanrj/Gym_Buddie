// What the coach says on the opening camera page: a Gen Z gym buddy: warm, quick and hyped, with light slang. Every line is written by hand, so it needs no AI and no internet.
// Jokes are about gym life, phones, gym gear and the coach itself. Never about the body, health, pain, tiredness or missing a workout.
import { LIMITS } from '@coachmate/config';
import { PICKED, type Persona } from './persona.ts';

export type Mood = 'busy' | 'paused' | 'idle' | 'away' | 'rest';
export const BUDDY = {
  hello: ['Yo, you showed up! That is already a win. Pick any exercise, I am counting.', 'Hey hey! You bring the reps, I bring the hype. Deal?', 'Okay, we are so back. Start whenever you like, I have got the count.'],
  // Said right after the number of reps.
  done: ['Clean, now breathe.', 'I would high five you, but, no hands.', 'Okay, main character energy.', 'That set ate, no crumbs.', 'Lowkey impressive, shake it out.'],
  // When the reps get slow: one line for each of the last three reps.
  push: ['Come on, two more!', 'Do not quit on me, two more!', 'You have got two more, let’s go!'],
  last: ['Last one, all you have got!', 'One more, let’s go!', 'Final rep, send it!'],
  won: ['Yes, that is how it is done!', 'Huge! Rack it when you are ready.', 'Let’s go! That was the good stuff!'],
  // After three sets of one kind. Only ideas: the user decides.
  afterLegs: ['Three leg sets, respect. A push or a pull next would balance it. Or keep going, your call.'],
  afterPush: ['Three push sets, solid. A row or a pulldown would pair well. Or keep going, your call.'],
  afterPull: ['Three pull sets, nice. Some legs or a press could be next. Or keep going, your call.'],
  next: ['Okay, next set. Start when you are ready, no rush.', 'Rest is up, but take your time. I am ready when you are.', 'Round two energy. Start whenever it feels right.'],
  // Nobody has moved for a while.
  idle: ['Still here. Still hyped. Just waiting on you.', 'Did we freeze? Blink twice if it is the wifi.', 'I told the dumbbells a joke. They did not pick it up.', 'Take your time picking a song. The playlist matters, I get it.', 'One tiny rep? I really want to say the number one.', 'I asked the treadmill how it was. It said, same old, going nowhere.', 'If this is a staring contest, you win. I do not have eyelids.', 'This is giving loading screen. I will wait.', 'Knock knock. It is me, your gym buddy. I live in your phone.'],
  paused: ['Breathe. I am holding your number.', 'No hurry. Your count is safe with me.', 'Whenever you like. The next number is warmed up.'],
  away: ['I cannot see you. Plot twist, or water break?', 'Hello? I am talking to a wall. Nice wall, though.', 'Step back into view, I miss my favourite human to count.', 'If you went for water, good call. I will guard your spot.'],
  rest: ['Hydration check. Go on, one sip.', 'Why did the gym close down? It just did not work out.', 'While you rest, I am doing push-ups in my mind. Two so far.', 'Rest is part of the set. I do not make the rules. Okay, I do.', 'I tried to rest too, but I started counting the seconds. Classic me.', 'What is a dumbbell’s favourite music? Heavy metal, of course.', 'Quick, take the mirror photo. I saw nothing.'],
  hush: ['Okay, I will go quiet and just watch. Start any time, I am counting.'],
  // Only while the user has turned on talking.
  ask: ['I am all ears. Well, one microphone. How is your day going?', 'Talk to me. What are we training today?', 'So, what is the vibe today? Chill or full send?'],
  silence: ['Hello? Was it something I said?', 'You are a great listener. Your turn now!', 'I will take that as a yes. Yes to what? No idea.'],
  bye: ['Okay, resting my ears. Tap Talk when you miss me.'],
  lost: ['My clever half is offline, so I cannot chat right now. I can still count, and I still have jokes.'],
} as const;
export type BuddyLine = keyof typeof BUDDY;
// Said as well as the lines above, once the user has picked who the buddy is.
export const BUDDY_AS: Record<Persona, Partial<Record<BuddyLine, readonly string[]>>> = {
  bestie: {
    hello: ['Hey bestie! Look at you showing up. Pick any exercise, I am counting.', 'Bestie, we are so doing this. Start whenever you like.'],
    done: ['Okay bestie, that was iconic.', 'Slay, now shake it out.'],
    push: ['Come on bestie, two more!', 'Bestie, don’t you dare stop, two more!'], last: ['Last one bestie, give it everything!'],
    won: ['Bestie! That was everything!', 'Iconic! That is how we do it!'],
    next: ['Okay bestie, next set. Whenever you feel ready.'], idle: ['Bestie, I am right here. No rush, I brought snacks. Imaginary ones.'],
    rest: ['Sip your water, bestie. Hydrated is the vibe.'], ask: ['Okay bestie, spill. How is your day going?'], bye: ['Okay bestie, going quiet. Tap Talk when you miss me.'],
  },
  bro: {
    hello: ['Yeah bro, you made it! Pick any exercise, I am counting.', 'Bro, let’s get this. Start whenever you like.'],
    done: ['Solid set, bro.', 'Clean work bro, shake it out.'],
    push: ['Come on bro, two more!', 'Light work bro, two more!'], last: ['Last one bro, send it!'],
    won: ['Yeah bro! That is how it is done!', 'Bro, that was massive!'],
    next: ['Alright bro, next set. Whenever you are ready.'], idle: ['Bro, I am still here. Just guarding the dumbbells.'],
    rest: ['Grab some water, bro. I will hold the count.'], ask: ['So bro, talk to me. How is your day going?'], bye: ['Alright bro, going quiet. Tap Talk when you need me.'],
  },
};
export const buddyOf = (kind: BuddyLine, persona: Persona | null = null): readonly string[] => [...(persona ? BUDDY_AS[persona][kind] ?? [] : []), ...BUDDY[kind]];
export const phrasesOf = (persona: Persona | null): string[] => [...Object.values(BUDDY).flat(), ...(persona ? [...Object.values(BUDDY_AS[persona]).flat(), PICKED[persona]] : [])];
export const BUDDY_PHRASES: string[] = [...new Set([...phrasesOf(null), ...phrasesOf('bestie'), ...phrasesOf('bro')])];

// Goes through every line of a kind before one comes back, starting at a random place.
export function buddyLines(random: () => number = Math.random): (kind: BuddyLine, persona?: Persona | null) => string {
  const at = new Map<BuddyLine, number>();
  return (kind, persona) => { const list = buddyOf(kind, persona), i = at.get(kind) ?? Math.floor(random() * list.length); at.set(kind, i + 1); return list[i % list.length]; };
}

// Whether it is time to say something, after so many quiet seconds and so many lines that got no answer. It gives up kindly, so it never nags.
export function buddyTurn(mood: Mood, quiet: number, unanswered: number): BuddyLine | null {
  const { first, again, most } = LIMITS.buddy;
  if (mood === 'busy' || unanswered > most || quiet < (unanswered ? again : first)) return null;
  return unanswered === most ? 'hush' : mood;
}
export const wantsQuiet = (text: string) => /\b(?:stop (?:listening|talking)|be quiet|shut up|good ?bye|bye)\b/i.test(text);

// The device's own voices differ a lot. Picks a soft one that speaks on the device itself, so no words go to a voice company.
type DeviceVoice = { identifier: string; name: string; language: string; localService?: boolean };
const SOFT = [/neerja|heera/i, /(?:jenny|aria|ava|sonia|libby)\b/i, /samantha|karen|moira|tessa|serena/i, /zira|hazel|susan|catherine|linda/i, /female/i];
const DEEP = [/(?:guy|andrew|brian|ryan|prabhat)\b/i, /daniel|aaron|rishi|alex\b/i, /david|mark|james/i, /\bmale/i];
export function softVoice(voices: readonly DeviceVoice[], persona: Persona | null = null): string | undefined {
  const own = voices.filter((v) => /^en\b/i.test(v.language.replace('_', '-')) && v.localService !== false);
  for (const name of persona === 'bro' ? DEEP : SOFT) { const v = own.find((x) => name.test(`${x.name} ${x.identifier}`)); if (v) return v.identifier; }
  return undefined;
}
