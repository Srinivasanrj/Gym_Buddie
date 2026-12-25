import { METRICS, metricToSave, metricUnit, showMetric, type MetricId } from '@coachmate/rules';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Back } from '../../features/Back';
import { useLoad } from '../../features/useLoad';
import { today, useUser } from '../../state';
import { Button, Card, Chips, Field, parseNumber, Screen, T } from '../../ui/components';
import { showDay } from '../../ui/format';
import { LILAC } from '../../ui/theme';

export default function Measure() {
  const { repo, user } = useUser();
  const [type, setType] = useState<MetricId>('weight');
  const [value, setValue] = useState('');
  const [version, setVersion] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const { data } = useLoad(useCallback(async () => ({ version, type, list: await repo.getMetrics(type) }), [repo, type, version]));
  const unit = metricUnit(type, user.units), list = data?.type === type ? data.list : [], n = parseNumber(value), label = METRICS.find((m) => m.id === type)!.label;
  const act = async (work: () => Promise<unknown>) => { try { await work(); setProblem(null); setVersion((v) => v + 1); } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); } };
  const values = list.map((m) => m.value), low = Math.min(...values), range = Math.max(...values) - low || 1;
  const points = values.slice(-12).map((v, i, all) => [10 + (i * 300) / Math.max(1, all.length - 1), 80 - ((v - low) / range) * 65] as const);
  return (
    <Screen footer={<Back />}>
      <T size="title">Measurements</T>
      <T dim>Numbers move up and down from day to day. They stay on this device.</T>
      <Chips label="Measurement" options={METRICS.map((m) => ({ value: m.id, label: m.label }))} selected={[type]} onPress={(t) => { setType(t); setValue(''); setProblem(null); }} />
      <Card>
        <Field label={`${label} today (${unit})`} value={value} onChange={setValue} numeric maxLength={6} />
        {problem && <T live bold>{problem}</T>}
        <Button kind="primary" title="Save" disabled={n === null} onPress={() => act(async () => { await repo.saveMetric(type, metricToSave(type, n!, user.units), today()); setValue(''); })} />
      </Card>
      {list.length > 1 && (
        <Card tone="lilac">
          <T size="heading">{label} over time</T>
          <Svg width="100%" height={90} viewBox="0 0 320 90" aria-hidden>
            <Polyline points={points.map((p) => p.join(',')).join(' ')} fill="none" stroke="#161618" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
            {points.map(([x, y]) => <Circle key={x} cx={x} cy={y} r={6} fill="#161618" stroke={LILAC} strokeWidth={2} />)}
          </Svg>
        </Card>
      )}
      {list.length > 0 && (
        <Card>
          {[...list].reverse().map((m) => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <T style={{ flex: 1 }}>{showDay(m.date)}</T>
              <T size="heading">{showMetric(type, m.value, user.units)} {unit}</T>
              <Button kind="text" title="Delete" label={`Delete ${showDay(m.date)}`} onPress={() => act(() => repo.deleteMetric(m.id))} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
