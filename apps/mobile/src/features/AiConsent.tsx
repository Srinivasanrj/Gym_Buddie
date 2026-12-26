import { useCallback, useState } from 'react';
import { today, useUser } from '../state';
import { Button, T } from '../ui/components';
import { useLoad } from './useLoad';

// Shows exactly what would be sent, and sends nothing until the user agrees.
export function AiConsent({ onDone }: { onDone: (yes: boolean) => void }) {
  const { repo } = useUser();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState(false);
  const { data } = useLoad(useCallback(() => repo.getFacts(today()), [repo]));
  const answer = async (yes: boolean) => { try { await repo.allowAi(yes); onDone(yes); } catch (e) { console.error(e); setProblem(true); } };
  return (
    <>
      <T size="title">Use the AI coach?</T>
      <T>To answer you, your messages and a short list about your training go through our server to Sarvam AI, an Indian company that makes the AI. If you tap Speak or say a note, your voice goes there too, and words the coach says are turned into sound there. The list includes areas you want to protect and reasons you gave for hard days. Only if you ask for them: a photo of a trainer’s plan is read there, and the exercise names and numbers in a reel are sent for its voice and caption.</T>
      <T>Not sent: your name, age, height, body weight, measurements, progress photos, videos, camera pictures or health answers. We also take out email addresses, phone numbers and your name from what you write, but not from what you say aloud.</T>
      <T>Our server does not keep your messages or your voice. How long Sarvam keeps them depends on how our Sarvam account is set up.</T>
      <T>It is never used for advertising. You can turn this off in Settings.</T>
      {open && data?.facts.map((f) => <T key={f} size="small">• {f}</T>)}
      <Button title={open ? 'Hide the list' : 'See the exact list'} onPress={() => setOpen(!open)} />
      {problem && <T live bold>That was not saved. Try again.</T>}
      <Button big kind="primary" title="Allow" onPress={() => answer(true)} />
      <Button kind="text" title="Not now" onPress={() => answer(false)} />
    </>
  );
}
