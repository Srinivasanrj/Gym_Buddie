// Lists every sentence the app itself can say, with how it should be said. Run: node training/voice/lines.mjs bro > lines.json (or bestie)
// The app joins sentences, so "Set 2 of 3. 10 reps." needs only its two halves. See apps/mobile/src/platform/voicePack.ts.
import { CAMERA_PHRASES, FORM_PHRASES } from '../../packages/pose/src/index.ts';
import { EXERCISES } from '../../packages/exercises/src/index.ts';
import { ADULTS_ONLY, BUDDY, BUDDY_AS, GUIDE_PHRASES, HEALTH_NOTE, learnedReply, phrasesOf, quickLine, sentences } from '../../packages/rules/src/index.ts';

const who = process.argv[2] === 'bestie' ? 'bestie' : 'bro', as = BUDDY_AS[who], whole = (how, list = []) => { for (const l of list) if (!all.has(l)) all.set(l, HOW[how]); };
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);
const HOW = {
  calm: 'Warm, relaxed and friendly, like a good friend talking at the gym. Natural pace, clear words.',
  joke: 'Playful and warm with dry humour and a smile in the voice, like a funny friend. Natural, conversational pace.',
  count: 'A personal trainer counting a rep out loud. Short, upbeat and clear.',
  push: 'A personal trainer pushing someone through the last hard reps. Loud, intense and excited. Short.',
  fix: 'A caring personal trainer giving a quick correction in the middle of a set. Firm, warm and clear.',
  win: 'Excited and proud, a trainer celebrating with a friend.',
};
const all = new Map();
const add = (how, ...texts) => { for (const t of texts.flat()) for (const s of sentences(t)) if (!all.has(s)) all.set(s, HOW[how]); };

add('count', upTo(7).map(String)); add('push', ['8', '9', '10']); add('count', upTo(30).map(String));
whole('push', as.push); whole('push', as.last); whole('win', as.won);
add('push', BUDDY.push, BUDDY.last); add('win', BUDDY.won, 'Yes! That is the one.', 'Last set done. Well done.', 'Done.');
add('fix', FORM_PHRASES, CAMERA_PHRASES.filter((p) => p.startsWith('Not counted')));
add('count', GUIDE_PHRASES, 'Swap sides.');
for (const line of phrasesOf(who)) if (!all.has(line)) all.set(line, HOW.joke); // whole, so that a joke keeps its timing
add('calm', CAMERA_PHRASES);
for (const mode of ['lazy', 'busy', 'tired']) for (const style of ['friendly', 'strict', 'funny']) { const l = quickLine(mode, style); if (!all.has(l)) all.set(l, HOW.calm); }
add('calm', 'Let’s start. Stop at any time if something hurts.', 'How many reps was it?', 'Is that right?', 'How heavy was it?', 'It is saved in your history.',
  'Okay, my ears are off. I will keep counting.', 'No problem at all. I am still here if you want to chat.', 'I cannot chat right now, but the workout goes on.', 'That did not work. Try again.',
  'I could not read the number. Tell me the weight, or set it with plus and minus.', 'The camera uses a lot of power.');
for (const n of upTo(30)) add('calm', `${n} ${n === 1 ? 'rep' : 'reps'}.`, `${n} reps on each side.`, `I counted ${n}.`);
for (let n = 10; n <= 90; n += 5) add('calm', `${n} seconds.`);
for (const m of upTo(5)) for (const n of upTo(m)) if (n > 1) add('calm', `Set ${n} of ${m}.`);
for (const l of [...['strength', 'muscle', 'lose_weight', 'health'].map((goal) => ({ goal })), ...['beginner', 'intermediate'].map((experience) => ({ experience })), { weightKg: 70 },
  ...['neck', 'shoulder', 'wrist_elbow', 'lower_back', 'hip', 'knee', 'ankle'].flatMap((x) => [{ sore: [x] }, { healed: [x] }]), { days: [0, 1, 2, 3, 4, 5, 6] }]) add('calm', learnedReply(l, true).text);
add('calm', ADULTS_ONLY, HEALTH_NOTE);
for (const e of EXERCISES) add('calm', `First: ${e.name}.`, `Next: ${e.name}.`, e.steps);
console.log(JSON.stringify([...all].map(([text, how]) => ({ text, how })), null, 1));
