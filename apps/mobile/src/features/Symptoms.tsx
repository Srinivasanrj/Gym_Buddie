import { SYMPTOMS } from '@coachmate/rules';
import { useState } from 'react';
import { useUser } from '../state';
import { Button, T } from '../ui/components';

// Reporting an urgent symptom outside a workout. Training is paused as soon as one is chosen.
export function Symptoms({ onReported, onClose }: { onReported?: () => void; onClose: () => void }) {
  const { repo, reload } = useUser();
  const [problem, setProblem] = useState<string | null>(null);
  const report = async (id: (typeof SYMPTOMS)[number]['id']) => {
    try { await repo.reportSafety(id); await reload(); onClose(); onReported?.(); } catch (e) {
      console.error(e);
      setProblem('That was not saved. Do not wait for the app: call your local emergency number now.');
    }
  };
  return (
    <>
      <T size="title">Do you have any of these?</T>
      {SYMPTOMS.map((x) => <Button key={x.id} big kind="danger" title={x.label} onPress={() => report(x.id)} />)}
      {problem && <T live bold>{problem}</T>}
      <Button kind="text" title="None of these" onPress={onClose} />
    </>
  );
}
