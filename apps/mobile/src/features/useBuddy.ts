import { LIMITS } from '@coachmate/config';
import { answerToOffer, buddyLines, buddyTurn, homeCommand, isOwnVoice, learnedReply, learnFrom, moodInText, quickLine, replyProblem, urgentInText, wantsQuiet, withoutContacts, type BuddyLine, type DayMode, type HomeCommand, type Mood, type SymptomId } from '@coachmate/rules';
import { useCallback, useEffect, useRef, useState } from 'react';
import { askFriend, COACH_URL, type FriendTurn } from '../ai';
import { hush, mayTalk, overMusic, say, setVoiceOwner } from '../platform/voice';
import { today, useApp } from '../state';
import { useEar } from './useEar';

// asked: what the user said, when this is the answer to it. offer: the short workout that goes with it.
export type Said = { text: string; by: 'app' | 'ai'; asked?: string; offer?: DayMode };

// The friend on the opening camera page. It counts, jokes when nothing happens and, only after the user turned it on, listens and answers.
// Counting comes first: a rep always ends whatever is being said.
// The microphone stays on until the user turns it off or leaves the page, so an answer to a question is never missed.
export function useBuddy(onUrgent: (symptom: SymptomId | null) => void, onStart: (mode: DayMode) => void, onAsk?: (text: string) => string | null) {
  const { repo, user } = useApp();
  const [on, setOn] = useState(true), [said, setSaid] = useState<Said | null>(null), [talking, setTalking] = useState(false), [thinking, setThinking] = useState<string | null>(null);
  const [pick] = useState(() => buddyLines()), persona = user?.persona ?? null, line = useCallback((kind: BuddyLine) => pick(kind, persona), [pick, persona]);
  const [waiting, setWaiting] = useState(false); // the user is talking, or gets an answer: a guided workout waits
  const now = useRef({ own: null as ((text: string) => string | null) | null, work: null as ((command: HomeCommand) => string | null) | null, lines: [] as { text: string; at: number }[], shown: 0, on: true, mood: 'away' as Mood, doing: '', at: 0, unanswered: 0, talking: false, thinking: false, speaking: false, offer: null as DayMode | null, lost: false, muted: false, met: false, turn: 0, turns: [] as FriendTurn[] });

  // On every time the app opens, unless the user turned the voice off in Settings.
  useEffect(() => { repo.voiceOn().then((yes) => { if (yes) return; const s = now.current; s.on = s.speaking = false; s.turn++; setOn(false); hush(); }, () => {}); }, [repo]);

  useEffect(overMusic, []);
  const song = useRef<string | null>(null); // what is known about the music that is on

  const [words, setWords] = useState(''); // what is being said right now
  const act = useRef({ heard: (_: string) => {}, trouble: () => {} });
  const own = (text: string) => isOwnVoice(text, now.current.lines.filter((l) => Date.now() - l.at < 12_000).map((l) => l.text));
  const ear = useEar((text) => { setWords(''); act.current.heard(text); }, (part) => { if (own(part)) return; setWords(part); setWaiting(true); if (!now.current.thinking) hush(); }, () => now.current.speaking, () => act.current.trouble());
  const { start: hearAll, stop: hearNothing, isOn: hearing } = ear;

  const tell = useCallback((text: string, { by = 'app', asked, offer, show = true, then }: Partial<Omit<Said, 'text'>> & { show?: boolean; then?: () => void } = {}) => {
    const s = now.current, turn = ++s.turn;
    s.at = Date.now(); if (show) s.offer = offer ?? null;
    if (show) { s.shown = s.at; setSaid({ text, by, asked, offer }); } else if (s.at - s.shown > 6000) setSaid(null); // it has been read, and the count needs the room
    const end = () => { if (turn !== s.turn) return; s.speaking = false; s.at = Date.now(); then?.(); };
    if (!s.on || !mayTalk()) return end();
    s.speaking = true; s.lines = [...s.lines.slice(-7), { text, at: Date.now() }];
    say(text, { onEnd: end });
  }, []);
  const tellOne = useCallback((kind: BuddyLine, then?: () => void, before = '') => tell(before + line(kind), { then }), [tell, line]);

  const stopTalking = useCallback((kind?: BuddyLine) => {
    const s = now.current;
    s.muted = true; s.talking = s.thinking = false; setTalking(false); setThinking(null); setWaiting(false); setWords(''); hearNothing();
    if (kind) tellOne(kind); else { s.turn++; s.speaking = false; hush(); }
  }, [tellOne, hearNothing]);

  // Asks the coach. null: danger was found, and the safety page takes over.
  const ask = async (text: string) => {
    const s = now.current, facts = [...(user ? (await repo.getFacts(today())).facts : []), `Right now, in front of the camera: ${s.doing}. Your answer is spoken aloud, so keep it under 25 words.`, ...(song.current ? [song.current] : [])];
    const mine: FriendTurn = { role: 'user', text: withoutContacts(text, user?.name).slice(0, LIMITS.chat.messageMaxChars) };
    s.turns = [...s.turns, mine].slice(-LIMITS.chat.history + 1);
    while (s.turns[0].role !== 'user') s.turns.shift();
    try {
      const got = await askFriend(s.turns, facts, user?.persona ?? null);
      if (got.danger) return got;
      if (replyProblem(got.text, facts)) throw new Error('The answer broke a rule.');
      s.turns = [...s.turns, { role: 'assistant', text: got.text }];
      return got;
    } catch (e) { s.turns = s.turns.filter((t) => t !== mine); throw e; } // only this question is dropped, not the whole conversation
  };

  // With an offer on the screen there are no jokes, so there is time to decide. The answer may be spoken or tapped.
  const offering = (reply: string, by: Said['by'], offer: DayMode, asked: string) => { now.current.unanswered = Infinity; tell(reply, { by, asked, offer, then: () => setWaiting(false) }); };

  useEffect(() => {
    act.current = {
      // A guided workout waits until this is settled.
      heard: async (text) => {
        const s = now.current, go = () => setWaiting(false), working = s.work !== null, offer = s.offer;
        if ((!working && !s.talking) || s.thinking) return;
        // Fixed safety rules come first: before the internet and before any AI.
        const danger = urgentInText(text);
        if (danger) { stopTalking(); return onUrgent(danger); }
        if (own(text)) return go();
        s.unanswered = 0; s.at = Date.now();
        if (wantsQuiet(text)) { if (!working) return stopTalking('bye'); hearNothing(); return tell('Okay, my ears are off. I will keep counting.', { asked: text, then: go }); }
        // Water, social apps and music between two sets.
        const between = onAsk?.(text) ?? null;
        if (between !== null) return between ? tell(between, { asked: text, then: go }) : go(); // empty: it was done, and needs no words
        if (s.work) {
          const command = homeCommand(text), special = command === 'hurt' ? null : s.own?.(text) ?? null;
          if (special !== null) return special ? tell(special, { asked: text, then: go }) : go();
          const reply = command && s.work(command);
          if (command) return reply ? tell(reply, { asked: text, then: go }) : go();
        } else {
          const answer = offer && answerToOffer(text);
          if (answer === 'yes') { s.offer = null; go(); return onStart(offer!); }
          if (answer === 'no') return tell('No problem at all. I am still here if you want to chat.', { asked: text, then: go });
          const mood = moodInText(text);
          if (mood) {
            // The saved answer comes at once and needs no AI. With a profile, the coach also remembers it.
            try { offering(user ? (await repo.giveMood(mood, text))[1].text : quickLine(mood, 'friendly'), 'app', mood, text); } catch (e) { tell(e instanceof Error ? e.message : 'That did not work. Try again.', { asked: text, then: go }); }
            return;
          }
        }
        // What the user says about themselves is remembered here too.
        const learned = user && learnFrom(text);
        if (learned) {
          try { await repo.learn(learned, today()); } catch (e) { console.warn('That was not remembered', e); }
          if (learned.minor || learned.health || learned.sore || learned.days) return tell(learnedReply(learned, false).text, { asked: text, then: go });
        }
        s.thinking = true; setThinking(text);
        const turn = ++s.turn, still = () => (now.current.work !== null) === working && (working || now.current.talking);
        try {
          const got = await ask(text);
          if (!still()) return go();
          s.thinking = false; setThinking(null);
          if (got.danger) { stopTalking(); return onUrgent(got.symptom); }
          if (turn !== s.turn) return go(); // a rep that was counted meanwhile goes first
          if (!working && (got.action === 'lazy' || got.action === 'busy' || got.action === 'tired')) return offering(got.text, 'ai', got.action, text);
          tell(got.text, { by: 'ai', asked: text, then: go });
        } catch (e) {
          console.warn('No answer from the coach', e);
          if (!still()) return go();
          s.thinking = false; setThinking(null);
          tell(working ? 'I cannot chat right now, but the workout goes on.' : line('lost'), { asked: text, then: go });
        }
      },
      // The listening service cannot be reached. Said once, and it keeps trying.
      trouble: () => { const s = now.current; setWaiting(false); if (s.lost || (!s.talking && !s.work)) return; s.lost = true; if (s.talking) tellOne('lost'); },
    };
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const s = now.current;
      if (!s.on || s.work || s.speaking || s.thinking || !mayTalk()) return;
      const kind = buddyTurn(s.mood, (Date.now() - s.at) / 1000, s.unanswered);
      if (!kind) return;
      s.unanswered++;
      tellOne(kind === 'hush' && s.talking ? 'silence' : kind);
    }, 1000);
    const s = now.current;
    return () => { clearInterval(timer); s.turn++; s.talking = false; s.work = null; hush(); };
  }, [tellOne]);

  return {
    // Nobody is talking right now, the buddy included.
    calm: useCallback(() => { const s = now.current; return !s.speaking && !s.thinking && Date.now() - s.at > 1200; }, []),
    own, clip: ear.clip, playing: useCallback((fact: string | null) => { song.current = fact; }, []),
    on, said, talking, thinking, words, canTalk: COACH_URL !== null, tell, tellOne,
    // What is going on in front of the camera.
    see: useCallback((mood: Mood, doing: string) => {
      const s = now.current;
      if (mood !== s.mood) { if (mood === 'busy' || mood === 'rest') s.unanswered = 0; s.at = Math.max(s.at, Date.now() - 4000); }
      s.mood = mood; s.doing = doing;
    }, []),
    hello: useCallback(() => tellOne('hello'), [tellOne]),
    turn: useCallback((next: boolean) => { const s = now.current; s.on = next; setOn(next); if (next) { if (!s.work) tellOne('hello'); } else { s.turn++; s.speaking = false; hush(); setWaiting(false); } }, [tellOne]),
    talk: useCallback(async () => {
      const s = now.current;
      s.talking = true; s.lost = s.muted = false; s.unanswered = 0; setTalking(true); // the conversation goes on where it was when the microphone went off
      // From now on it is Sarvam's voice, already for the first question.
      try { setVoiceOwner({ workout: null, language: await repo.coachLanguage() }); } catch (e) { console.warn('The language is not known', e); }
      const allowed = await hearAll(null);
      if (!s.talking) return;
      if (allowed) { if (s.met) tell('I am listening again. Let us carry on.'); else { s.met = true; tellOne('ask'); } } else { stopTalking(); setSaid({ text: 'The microphone is turned off for this app. You can allow it in your settings.', by: 'app' }); }
    }, [tell, tellOne, hearAll, stopTalking, repo]),
    stopTalking,
    // A guided workout: the microphone stays on until it ends. onCommand gives back what to say.
    // own: words with a meaning in this workout only. listen: the user has agreed to the microphone.
    waiting, hears: ear.on,
    guideOn: useCallback(async (id: string | null, onCommand: (command: HomeCommand) => string | null, own: (text: string) => string | null, listen: boolean) => {
      const s = now.current;
      const mic = !s.muted && (listen || s.talking);
      s.work = onCommand; s.own = own; s.talking = false; s.turns = []; setTalking(false); setSaid(null); setWaiting(false);
      if (mic && !await hearAll(id) && now.current.work !== null) setSaid({ text: 'I cannot use the microphone, so please use the buttons.', by: 'app' });
    }, [hearAll]),
    // Afterwards the user can simply go on talking, if the microphone was still on.
    guideOff: useCallback(() => { const s = now.current; s.work = s.own = null; s.thinking = false; setThinking(null); setWaiting(false); s.unanswered = 0; s.talking = hearing(); setTalking(s.talking); }, [hearing]),
    hear: useCallback((yes: boolean, id: string | null) => { now.current.muted = !yes; if (yes) void hearAll(id); else { hearNothing(); setWaiting(false); } }, [hearAll, hearNothing]),
  };
}
