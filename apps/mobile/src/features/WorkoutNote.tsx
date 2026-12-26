import { SYMPTOMS, urgentInText, urgentReply, type SymptomId } from '@coachmate/rules';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { sendFile, COACH_URL } from '../ai';
import { TextInput } from 'react-native';
import { usePcm } from '../platform/pcm';
import { hush } from '../platform/voice';
import { toWav } from '../platform/wav';
import { useUser } from '../state';
import { Button, Card, FONT, T } from '../ui/components';
import { useColors } from '../ui/theme';
import { AiConsent } from './AiConsent';
import { useLoad } from './useLoad';

const LONGEST = 28; // seconds. The server takes up to 30
const NOTE_MAX = 300;

// A note about a finished workout, spoken or typed. Sarvam Dictate writes down what the person meant, without the "um"s. Nothing is saved before a tap.
export function WorkoutNote({ sessionId, onSheet }: { sessionId: string; onSheet: (sheet: ReactNode) => void }) {
  const { repo, user, reload } = useUser(), c = useColors();
  const { data } = useLoad(useCallback(async () => ({ note: await repo.getNote(sessionId) }), [repo, sessionId]));
  const [saved, setSaved] = useState<string | null>(null), note = saved ?? data?.note ?? '';
  const [draft, setDraft] = useState<string | null>(null), [state, setState] = useState<'ready' | 'recording' | 'writing'>('ready');
  const [problem, setProblem] = useState<string | null>(null), [symptom, setSymptom] = useState<SymptomId | null>(null);
  const parts = useRef<ArrayBuffer[]>([]), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), gone = useRef(false);
  const pcm = usePcm(useCallback((sound: ArrayBuffer) => { parts.current.push(sound); }, [])), { stop: silence } = pcm;
  useEffect(() => { gone.current = false; return () => { gone.current = true; clearTimeout(timer.current); silence(); }; }, [silence]);

  const finish = async () => {
    clearTimeout(timer.current); silence();
    const sound = parts.current; parts.current = [];
    if (sound.reduce((n, p) => n + p.byteLength, 0) < 16_000) { setState('ready'); return setProblem('I did not hear anything. Try again, or type your note.'); }
    setState('writing');
    try {
      const { text } = await sendFile<{ text: string }>('/note', toWav(sound), 'audio/wav', { workout: sessionId, seconds: 70 });
      if (gone.current) return;
      if (!text) setProblem('I did not hear anything. Try again, or type your note.');
      else { setDraft((d) => `${d ?? note} ${text}`.trim().slice(0, NOTE_MAX)); setSymptom(urgentInText(text)); }
    } catch (e) { console.warn('The note was not written', e); if (!gone.current) setProblem('Your note could not be written down right now. Try again, or type it.'); }
    if (!gone.current) setState('ready');
  };
  const record = async () => {
    setProblem(null); hush(); parts.current = [];
    try {
      if (!await pcm.start()) return setProblem('The microphone is turned off for this app. You can allow it in your settings, or type instead.');
      setState('recording'); timer.current = setTimeout(() => { void finish(); }, LONGEST * 1000);
    } catch (e) { console.error(e); setProblem('The microphone is busy. Try again in a moment.'); }
  };
  const speak = async () => {
    if (await repo.aiAllowed()) return record();
    onSheet(<AiConsent onDone={(yes) => { onSheet(null); if (yes) void record(); }} />);
  };
  const save = async () => {
    const text = (draft ?? '').trim(), urgent = urgentInText(text);
    try { await repo.saveNote(sessionId, text); setSaved(text); setDraft(null); setProblem(null); setSymptom(urgent); } catch (e) { console.error(e); setProblem('That was not saved. Try again.'); }
  };
  const report = async () => { try { await repo.reportSafety(symptom!, null); await reload(); setSymptom(null); } catch (e) { console.error(e); setProblem('That was not saved. Try again.'); } };

  if (!data) return null;
  return (
    <Card>
      <T size="heading">Workout note</T>
      {draft === null ? <T dim={!note}>{note || 'How did it feel? Say it, and your coach will remember it next time.'}</T>
        : (
          <>
          <T bold>Check your note</T>
          <TextInput accessibilityLabel="Check your note" value={draft} onChangeText={setDraft} maxLength={NOTE_MAX} multiline placeholder="How did it feel?" placeholderTextColor={c.dim}
            style={{ minHeight: 120, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, lineHeight: 22, fontFamily: FONT.regular, color: c.text, backgroundColor: c.chip, textAlignVertical: 'top' }} />
          </>
        )}
      {state !== 'ready' && <T live>{state === 'recording' ? `Listening. I stop by myself after ${LONGEST} seconds.` : 'Writing your note…'}</T>}
      {symptom && user.urgent === null && (
        <Card tone="pink">
          <T bold live>{urgentReply(symptom)}</T>
          <Button kind="danger" title={`I have this now: ${SYMPTOMS.find((s) => s.id === symptom)!.label.toLowerCase()}`} onPress={() => { void report(); }} />
          <Button title="No, this is not happening now" onPress={() => setSymptom(null)} />
        </Card>
      )}
      {problem && <T live bold>{problem}</T>}
      {COACH_URL && (state === 'recording' ? <Button kind="danger" title="Stop" onPress={() => { void finish(); }} />
        : <Button kind={draft === null ? 'primary' : 'plain'} title={note || draft ? 'Say more' : 'Speak a note'} disabled={state === 'writing'} onPress={() => { void speak(); }} />)}
      {draft === null ? <Button title={note ? 'Change note' : 'Type a note'} disabled={state !== 'ready'} onPress={() => setDraft(note)} />
        : <><Button kind="primary" title="Save note" disabled={state !== 'ready'} onPress={() => { void save(); }} /><Button kind="text" title="Cancel" disabled={state !== 'ready'} onPress={() => { setDraft(null); setProblem(null); }} /></>}
    </Card>
  );
}
