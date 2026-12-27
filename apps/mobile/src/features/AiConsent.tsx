import { useCallback, useState } from 'react';
import { today, useApp } from '../state';
import { Button, T } from '../ui/components';
import { useLoad } from './useLoad';

// Shows exactly what would be sent, and sends nothing until the user agrees.
export function AiConsent({ onDone }: { onDone: (yes: boolean) => void }) {
  const { repo, user } = useApp();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState(false);
  const { data } = useLoad(useCallback(async () => (user ? repo.getMaking(today()) : { facts: ['What the camera counted, for example: Squats, 6 reps.'] }), [repo, user]));
  const answer = async (yes: boolean) => { try { await repo.allowAi(yes); onDone(yes); } catch (e) { console.error(e); setProblem(true); } };
  return (
    <>
      <T size="title">Use the AI coach?</T>
      <T>To answer you, your messages, your first name and a short list about you and your training go through our server to Sarvam AI, an Indian company that makes the AI. If you tap Speak or Talk, your voice goes there too. When the coach talks or reads the chat aloud, its words are turned into sound there. The buddy also makes your workouts there. The list includes why you train, areas you want to protect, reasons you gave for hard days and your latest workout notes.</T>
      <T>Not sent: your age, height, body weight, measurements, progress photos, camera pictures or health answers. If you write about your health in the chat, that message is sent like any other. We take out email addresses and phone numbers from what you write, but not from what you say aloud.</T>
      <T>If you speak a workout note or choose a photo of a written plan, that sound or photo goes to Sarvam AI too. If you ask for a voice or a caption for a reel, its exercise names and numbers go there, never the video.</T>
      <T>Our server does not keep your messages, your voice or your photo. How long Sarvam keeps them depends on how our Sarvam account is set up.</T>
      <T>If you talk to me at the camera, the name of your exercise and your count go along. The picture never does.</T>
      <T>It is never used for advertising. You can turn this off in Settings.</T>
      {open && data?.facts.map((f) => <T key={f} size="small">• {f}</T>)}
      <Button title={open ? 'Hide the list' : 'See the exact list'} onPress={() => setOpen(!open)} />
      {problem && <T live bold>That was not saved. Try again.</T>}
      <Button big kind="primary" title="Allow" onPress={() => answer(true)} />
      <Button kind="text" title="Not now" onPress={() => answer(false)} />
    </>
  );
}
