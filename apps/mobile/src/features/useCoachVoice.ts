import { useEffect } from 'react';
import { prepareVoice, setVoiceOwner } from '../platform/voice';
import { useUser } from '../state';

// Uses Sarvam's voice on this screen if the user agreed to it, and gets the fixed phrases ready.
export function useCoachVoice(allowed: boolean | null, workout: string | null, phrases?: readonly string[]) {
  const { repo, user } = useUser();
  useEffect(() => {
    let gone = false;
    (async () => {
      const yes = allowed ?? await repo.aiAllowed(), aloud = await repo.voiceOn();
      if (gone) return;
      setVoiceOwner(yes ? { name: user.name, workout } : null);
      if (yes && aloud && phrases) await prepareVoice(phrases);
    })().catch(console.error);
    return () => { gone = true; };
  }, [allowed, workout, phrases, repo, user.name]);
}
