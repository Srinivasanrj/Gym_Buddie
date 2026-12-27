import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { Button, Sheet, T } from '../ui/components';
import { AiConsent } from './AiConsent';

// Asks once for the AI and once for the microphone. Nothing is heard or sent before both are answered with yes.
export function TalkConsent({ onDone }: { onDone: (yes: boolean) => void }) {
  const { repo } = useApp(), [step, setStep] = useState<'ai' | 'mic' | null>(null);
  useEffect(() => {
    Promise.all([repo.aiAllowed(), repo.micExplained()]).then(([ai, mic]) => { if (ai && mic) onDone(true); else setStep(ai ? 'mic' : 'ai'); }, (e) => { console.error(e); onDone(false); });
  }, [repo, onDone]);
  if (!step) return null;
  return (
    <Sheet>
      {step === 'ai' ? <AiConsent onDone={(yes) => { if (yes) setStep('mic'); else onDone(false); }} /> : (
        <>
          <T size="title">Turn on the microphone?</T>
          <T>It stays on while this page is open, until you tap Mic off. Sound leaves your device only while somebody is talking. Gym Buddie never saves it.</T>
          <T>Your voice goes through our server to Sarvam AI, which turns it into text. Please do not say names or phone numbers.</T>
          <Button big kind="primary" title="Let’s talk" onPress={() => { void repo.setMicExplained().catch(console.error); onDone(true); }} />
          <Button kind="text" title="Not now" onPress={() => onDone(false)} />
        </>
      )}
    </Sheet>
  );
}
