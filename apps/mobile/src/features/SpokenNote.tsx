import { urgentInText, urgentReply } from '@coachmate/rules';
import { useCallback, useEffect, useRef, useState } from 'react';
import { COACH_URL, sendFile } from '../ai';
import { usePcm } from '../platform/pcm';
import { toWav } from '../platform/toSpeech';
import { hush } from '../platform/voice';
import { useUser } from '../state';
import { Button, Card, T } from '../ui/components';
import { AiConsent } from './AiConsent';

const LONGEST = 28_000; // milliseconds: Dictate takes up to 30 seconds
// A note about the workout, said aloud. Sarvam's Dictate turns it into clean text. Only the text is kept, on this device.
export function SpokenNote({ id, saved, onSheet }: { id: string; saved: string | null; onSheet: (sheet: React.ReactNode) => void }) {
  const { repo } = useUser(), [note, setNote] = useState(saved), [state, setState] = useState<'idle' | 'listening' | 'writing'>('idle'), [problem, setProblem] = useState<string | null>(null);
  const parts = useRef<ArrayBuffer[]>([]), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), gone = useRef(false);
  const { start, stop } = usePcm(useCallback((sound: ArrayBuffer) => { parts.current.push(sound); }, []));
  useEffect(() => { gone.current = false; return () => { gone.current = true; clearTimeout(timer.current); stop(); }; }, [stop]);
  if (!COACH_URL) return null;

  const finish = async () => {
    clearTimeout(timer.current); stop();
    const sound = parts.current;
    parts.current = []; setState('writing');
    try {
      const { text } = sound.length ? await sendFile<{ text: string }>('/note', toWav(sound), 'audio/wav', { workout: id, seconds: 35 }) : { text: '' };
      if (gone.current) return;
      if (!text.trim()) return setProblem('I did not hear anything. Try again.');
      await repo.saveUserNote(id, text.trim().slice(0, 1000));
      setNote(text.trim().slice(0, 1000));
    } catch (e) { console.error(e); if (!gone.current) setProblem('That could not be written down right now. Try again later.'); } finally { if (!gone.current) setState('idle'); }
  };
  const listen = async () => {
    setProblem(null); hush(); parts.current = [];
    try {
      if (!await start()) return setProblem('The microphone is turned off for this app. You can allow it in your settings.');
      if (gone.current) return stop();
      setState('listening'); timer.current = setTimeout(() => { void finish(); }, LONGEST);
    } catch (e) { console.error(e); setProblem('The microphone is busy. Try again in a moment.'); }
  };
  const begin = async () => { if (await repo.aiAllowed()) return listen(); onSheet(<AiConsent onDone={(yes) => { onSheet(null); if (yes) void listen(); }} />); };
  const remove = async () => { try { await repo.saveUserNote(id, null); setNote(null); } catch (e) { console.error(e); setProblem('That was not saved. Try again.'); } };
  const urgent = note ? urgentInText(note) : null;
  return (
    <Card tone={urgent ? 'pink' : undefined}>
      <T size="heading">How did it go?</T>
      {urgent && <T bold live>{urgentReply(urgent)}</T>}
      {note ? <><T live>{note}</T><T size="small" dim>Your note, written down by AI</T></> : <T>Say it in your language, in up to 30 seconds. Your voice goes to Sarvam AI to be written down. Only the text is kept, on this device.</T>}
      {problem && <T live bold>{problem}</T>}
      {state === 'listening' ? <Button kind="primary" title="Stop. I’m done" onPress={() => { void finish(); }} /> : <Button small title={state === 'writing' ? 'Writing it down…' : note ? 'Say it again' : 'Speak a note'} disabled={state === 'writing'} onPress={() => { void begin(); }} />}
      {note && state === 'idle' && <Button small kind="text" title="Delete note" onPress={() => { void remove(); }} />}
    </Card>
  );
}
