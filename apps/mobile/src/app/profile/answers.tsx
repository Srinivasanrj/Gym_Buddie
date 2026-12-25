import { CAUSES } from '@coachmate/rules';
import { useCallback } from 'react';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { useUser } from '../../state';
import { Card, Row, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';

export default function Answers() {
  const { repo } = useUser();
  const { data, error } = useLoad(useCallback(() => repo.getAnswers(), [repo]));
  return (
    <Screen footer={<Back />}>
      <T size="title">Food and sleep answers</T>
      <T dim>What you told me on harder days.</T>
      {error && <T bold>{error}</T>}
      {data?.length === 0 && <T>Nothing yet. I only ask when a workout is much harder than your usual.</T>}
      {data && data.length > 0 && <Card>{data.map((a) => <Row key={a.id} name={showDay(a.day)} amount={CAUSES.find((c) => c.id === a.answer)!.label} />)}</Card>}
    </Screen>
  );
}
