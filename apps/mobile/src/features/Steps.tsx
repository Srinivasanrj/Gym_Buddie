import { exercise } from '@coachmate/exercises';
import { useState } from 'react';
import { Button, T } from '../ui/components';

export function Steps({ exerciseId }: { exerciseId: string }) {
  const [open, setOpen] = useState(false), e = exercise(exerciseId);
  return (
    <>
      {open && e.steps.map((text, i) => <T key={text}>{i + 1}. {text}</T>)}
      {open && <T dim>Works: {e.muscles.toLowerCase()}</T>}
      <Button title={open ? 'Hide steps' : 'How to do it'} onPress={() => setOpen(!open)} />
    </>
  );
}
