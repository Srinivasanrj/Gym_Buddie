import { LANGUAGES, reelLine, replyProblem, type Language } from '@coachmate/rules';
import { useEffect, useRef, useState } from 'react';
import { askServer, COACH_URL, getDub, speakLine } from '../ai';
import type { ReelProps } from '../platform/reel';
import { useUser } from '../state';
import { Button, T } from '../ui/components';
import { AiConsent } from './AiConsent';

export type ReelVoice = { key: string; src: string; seconds: number };
const lengthOf = (src: string) => new Promise<number>((done, fail) => { const a = new Audio(); a.onloadedmetadata = () => done(a.duration); a.onerror = () => fail(new Error('The sound could not be opened.')); a.src = src; });

// The coach's voice over a reel, and words to post with it. Both are optional, and only numbers from the workout are used.
export function ReelExtras({ id, reel, reelKey, language, voice, onVoice, onSheet }: { id: string; reel: ReelProps; reelKey: string; language: Language; voice: boolean; onVoice: (v: ReelVoice | null) => void; onSheet: (sheet: React.ReactNode) => void }) {
  const { repo } = useUser(), name = LANGUAGES.find(([l]) => l === language)![1];
  const [busy, setBusy] = useState<'voice' | 'words' | null>(null), [note, setNote] = useState<string | null>(null), [words, setWords] = useState<{ key: string; text: string } | null>(null), gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  if (!COACH_URL) return null;
  const run = async (what: 'voice' | 'words', work: () => Promise<void>, sorry: string) => {
    const go = async () => { setBusy(what); setNote(null); try { await work(); } catch (e) { console.error(e); if (!gone.current) setNote(sorry); } finally { if (!gone.current) setBusy(null); } };
    if (await repo.aiAllowed()) return go();
    onSheet(<AiConsent onDone={(yes) => { onSheet(null); if (yes) void go(); }} />);
  };
  const addVoice = () => run('voice', async () => {
    const line = reelLine(reel), sound = language === 'en-IN' ? await speakLine(line, id) : await getDub(line, language, id, () => gone.current);
    if (gone.current) return;
    const src = URL.createObjectURL(sound);
    try { onVoice({ key: reelKey, src, seconds: await lengthOf(src) }); } catch (e) { URL.revokeObjectURL(src); throw e; }
  }, 'The voice could not be made right now. Your reel works without it.');
  const write = () => run('words', async () => {
    const facts = [reel.title, ...reel.scenes.map((s) => `${s.name}: ${s.line}${s.note === 'New record' ? ', new record' : ''}`), ...reel.stats.map((s) => `${s.small}: ${s.big}`)];
    const { caption } = await askServer<{ caption: string }>('/caption', { facts, language }, { workout: id, seconds: 50 });
    if (replyProblem(caption, facts)) throw new Error('The caption was not usable.');
    if (!gone.current) setWords({ key: reelKey, text: `${caption}\n#GymBuddie` });
  }, 'I could not write a caption right now. Try again later.');
  const text = words?.key === reelKey ? words.text : null;
  return (
    <>
      {voice ? <Button small title="Remove the voice" onPress={() => onVoice(null)} /> : <Button small title={busy === 'voice' ? (language === 'en-IN' ? 'Making the voice…' : 'Dubbing. This can take 1 to 3 minutes…') : `Add the coach’s voice (${name})`} disabled={busy !== null} onPress={() => { void addVoice(); }} />}
      <Button small title={busy === 'words' ? 'Writing…' : text ? 'Write another caption' : 'Write a caption'} disabled={busy !== null} onPress={() => { void write(); }} />
      {text && <><T live>{text}</T><T size="small" dim>Written by AI</T><Button small title="Copy caption" onPress={() => { navigator.clipboard.writeText(text).then(() => setNote('Copied.'), () => setNote('It could not be copied. Select the words instead.')); }} /></>}
      {note && <T live bold>{note}</T>}
      <T size="small" dim>For the voice and the caption, the exercise names and numbers in this reel go to Sarvam AI. Your video never does. Change the language in Settings.</T>
    </>
  );
}
