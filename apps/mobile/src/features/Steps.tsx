import { exercise } from '@coachmate/exercises';
import { STEP_LANGUAGES } from '@coachmate/rules';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { askServer, COACH_URL } from '../ai';
import { useUser } from '../state';
import { Button, T } from '../ui/components';
import { LIME } from '../ui/theme';

const ENGLISH = 'en-IN', known = new Map<string, string[]>(); // already translated since the app was opened

// The steps are in English in the app. Sarvam translates them when the user picks another language. Only the exercise and the language are sent.
export function Steps({ exerciseId }: { exerciseId: string }) {
  const { repo } = useUser(), e = exercise(exerciseId);
  const [open, setOpen] = useState(false), [language, setLanguage] = useState(ENGLISH);
  const [got, setGot] = useState<{ place: string; steps: string[] | null } | null>(null); // steps: null when it did not work
  const place = `${exerciseId} ${language}`, english = language === ENGLISH;
  const steps = known.get(place) ?? (got?.place === place ? got.steps : undefined);

  useEffect(() => { if (open) repo.stepLanguage().then((l) => setLanguage(l ?? ENGLISH), console.error); }, [open, repo]);
  useEffect(() => {
    if (!open || english || !COACH_URL || known.has(place)) return;
    let gone = false;
    askServer<{ steps: string[] }>('/steps', { exercise: exerciseId, language }, { seconds: 60 }).then(({ steps: list }) => {
      if (list.length !== exercise(exerciseId).steps.length) throw new Error('Some steps are missing.');
      known.set(place, list);
      if (!gone) setGot({ place, steps: list });
    }).catch((err) => { console.warn('The steps were not translated', err); if (!gone) setGot({ place, steps: null }); });
    return () => { gone = true; };
  }, [open, english, place, exerciseId, language]);
  const pick = (code: string) => { setLanguage(code); setGot(null); void repo.setStepLanguage(code === ENGLISH ? null : code).catch(console.error); };

  return (
    <>
      {open && COACH_URL && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
          {[{ code: ENGLISH, name: 'English', english: 'English' }, ...STEP_LANGUAGES].map((l) => <Button key={l.code} small title={l.name} label={`Steps in ${l.english}${l.code === language ? ', chosen' : ''}`} color={l.code === language ? LIME : undefined} onPress={() => pick(l.code)} />)}
        </ScrollView>
      )}
      {/* The English line stays under each translated one, so a wrong word in a translation cannot mislead anyone. */}
      {open && e.steps.map((text, i) => <View key={text} style={{ gap: 2 }}><T>{i + 1}. {english ? text : steps?.[i] ?? text}</T>{!english && steps && <T size="small" dim>{text}</T>}</View>)}
      {open && !english && <T size="small" dim live>{steps ? 'Translated by Sarvam AI. If the two differ, follow the English.' : steps === null ? 'This could not be translated right now, so it is in English.' : 'Translating…'}</T>}
      {open && <T dim>Works: {e.muscles.toLowerCase()}</T>}
      <Button title={open ? 'Hide steps' : 'How to do it'} onPress={() => setOpen(!open)} />
    </>
  );
}
