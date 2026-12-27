// What the coach says on the opening camera page: a soft, funny friend. Every line is written by hand, so it needs no AI and no internet.
// Jokes are about offices, gym gear and the coach itself. Never about the body, health, pain, tiredness or missing a workout.
import { LIMITS } from '@coachmate/config';

export type Mood = 'busy' | 'paused' | 'idle' | 'away' | 'rest';
const TEN = LIMITS.reps.aim;
export const BUDDY = {
  hello: ['Hey, friend! So good to see you. Pick any exercise you like, and I will count for you.', 'Hi there! I am your gym buddy. You do the moving, I do the maths. Deal?', 'Hello, hello! I warmed up my voice for this. Start whenever you like.'],
  done: [`That is ${TEN}! Lovely work. Now take rest, my friend.`, `${TEN} reps! I am clapping, but I have no hands. Take rest.`, `And ${TEN}! Beautiful. Take rest, you earned it.`, `${TEN} already? You made that look easy. Take rest.`],
  next: ['Okay, friend, next set. Start when you are ready. No rush.', 'Rest is over, but take your time. I am ready when you are.', 'Round we go again! Start whenever you feel ready.'],
  // Nobody has moved for a while.
  idle: ['I am still here. I even practised counting to ten. Want to see if I got it right?', 'Did we freeze? Blink twice if it is the internet.', 'I told the dumbbells a joke. They did not pick it up.', 'You know, I have been standing here longer than your last meeting.', 'Just one tiny rep? I would love to say the number one. It is my favourite.',
    'I asked the treadmill how it was. It said, same old, going nowhere.', 'If this is a staring contest, you win. I do not have eyelids.', 'Quiet, isn’t it? I will hum a little song. Hmm, hmm. Okay, I only know the lift music.', 'Knock knock. It is me, your gym buddy. I am not going anywhere, I am a phone app.'],
  paused: ['Take a breath. I am holding your number safely.', 'No hurry. I will not forget where we were. I wrote it on my digital hand.', 'Whenever you like. The next number is all warmed up.'],
  away: ['I cannot see you. Are we playing hide and seek? You are very good at it.', 'Hello? I am talking to a wall. A nice wall, but still.', 'Step into view, friend. I miss my favourite person to count.', 'If you went for water, good idea. I will guard the floor.'],
  rest: ['Fun fact: I have counted to ten all day, and I still get excited at nine.', 'Have a sip of water. I would join you, but I am electronic.', 'Why did the gym close down? It just did not work out.', 'While you rest, I am doing push-ups in my mind. Two so far.', 'Somewhere, an unread email is waiting. Let it wait.', 'I tried to rest too, but then I started counting the seconds. Old habit.', 'What is a dumbbell’s favourite music? Heavy metal, of course.'],
  hush: ['I will be quiet now and just watch. Start any time, and I will count with you.'],
  // Only while the user has turned on talking.
  ask: ['I am all ears. Well, one microphone. How is your day going?', 'Talk to me, friend. What are we training today?', 'So, tell me. Was it a coffee day or a two coffee day?'],
  silence: ['Hello? Did I say something funny? I was hoping so.', 'You are a good listener. But now it is your turn!', 'I will take that silence as a yes. Yes to what? I have no idea.'],
  bye: ['Okay, I will rest my ears. Tap Talk when you miss me.'],
  lost: ['My clever half is offline right now, so I cannot chat. But I can still count, and I still have jokes.'],
} as const;
export type BuddyLine = keyof typeof BUDDY;
export const BUDDY_PHRASES: string[] = Object.values(BUDDY).flat();

// Goes through every line of a kind before one comes back, starting at a random place.
export function buddyLines(random: () => number = Math.random): (kind: BuddyLine) => string {
  const at = new Map<BuddyLine, number>();
  return (kind) => { const list = BUDDY[kind], i = at.get(kind) ?? Math.floor(random() * list.length); at.set(kind, i + 1); return list[i % list.length]; };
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
export function softVoice(voices: readonly DeviceVoice[]): string | undefined {
  const own = voices.filter((v) => /^en\b/i.test(v.language.replace('_', '-')) && v.localService !== false);
  for (const name of SOFT) { const v = own.find((x) => name.test(`${x.name} ${x.identifier}`)); if (v) return v.identifier; }
  return undefined;
}
