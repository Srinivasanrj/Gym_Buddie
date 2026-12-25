import { WeightReader, type Unit } from '@coachmate/pose';
import { showWeight } from '@coachmate/rules';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Facing } from '../platform/PoseView';
import { say } from '../platform/voice';
import { WeightCamera } from '../platform/WeightCamera';
import { useUser } from '../state';
import { Button, Sheet, T } from '../ui/components';
import { PlayerBar, type BarProps } from './PlayerBar';

export type ReadWeight = { kg: number; by: 'camera' | 'confirmed'; confidence: number };
type Props = { title: string; units: Unit; knownKg: number | null; bar: BarProps; sheet: ReactNode; onWeight: (w: ReadWeight) => void; onType: (why?: string) => void };

// Before the first set: reads the number on the dumbbell. Clear numbers are used at once. Doubtful ones are asked about, once.
export function WeightScan({ title, units, knownKg, bar, sheet, onWeight, onType }: Props) {
  const { repo } = useUser(), inset = useSafeAreaInsets();
  const [reader] = useState(() => new WeightReader(units, knownKg));
  const [seen, setSeen] = useState(reader.seen), [end, setEnd] = useState(reader.end), [ready, setReady] = useState(false);
  const [facing, setFacing] = useState<Facing>('front'), [front, setFront] = useState(AppState.currentState !== 'background');
  const show = (kg: number) => `${showWeight(kg, units)} ${units}`, active = front && !sheet && !end;
  useEffect(() => { const sub = AppState.addEventListener('change', (s) => setFront(s === 'active')); return () => sub.remove(); }, []);

  const read = (texts: Parameters<WeightReader['picture']>[0], t: number) => {
    if (reader.end) return;
    reader.picture(texts, t);
    setSeen(reader.seen);
    const now = reader.end as WeightReader['end'];
    if (!now) return;
    if (now.kg === null) onType('I could not read the number. Please set the weight.');
    else if (now.sure) { repo.voiceOn().then((on) => { if (on) say(show(now.kg!)); }, () => {}); onWeight({ kg: now.kg, by: 'camera', confidence: now.confidence }); }
    else setEnd(now);
  };
  const ask = end && end.kg !== null && (
    <>
      <T size="title" live>Is this {show(end.kg)}?</T>
      <T>{end.from === 'read' ? 'I want to be sure I read it right.' : 'I could not read the number. This is the weight I expected.'}</T>
      <Button big kind="primary" title="Yes" onPress={() => onWeight({ kg: end.kg!, by: 'confirmed', confidence: end.confidence })} />
      <Button big title="Change" onPress={() => onType()} />
    </>
  );
  const over = sheet || ask;
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <View style={{ flex: 1 }} aria-hidden={!!over} importantForAccessibility={over ? 'no-hide-descendants' : 'auto'}>
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <WeightCamera active={active} facing={facing} onReady={() => setReady(true)} onRead={read} onProblem={(why) => onType(why)} />
          <View pointerEvents="none" style={{ position: 'absolute', top: inset.top + 84, left: 16, right: 16, alignItems: 'center', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#000B', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: active ? '#FF453A' : '#8E8E93' }} />
              <T size="small" color="#FFFFFF">{active ? 'Camera on. Not recording' : 'Camera off'}</T>
            </View>
            <View style={{ backgroundColor: '#000B', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 28, alignItems: 'center' }}>
              {seen && <T size="title" color="#DDF35B">{seen.value} {seen.unit ?? units}</T>}
              <T bold color="#FFFFFF" live style={{ textAlign: 'center' }}>{!ready ? 'Getting the camera ready…' : seen ? 'Hold it still' : 'Hold the number on your dumbbell inside the box'}</T>
            </View>
          </View>
        </View>
        <PlayerBar {...bar} onDark />
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 640, padding: 16, paddingBottom: inset.bottom + 14, gap: 8 }}>
            <T bold color="#FFFFFF">{title}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {knownKg !== null && <Button small title={`It is ${show(knownKg)}`} onPress={() => onWeight({ kg: knownKg, by: 'confirmed', confidence: 0 })} />}
              <Button small title="Type the weight" onPress={() => onType()} />
              <Button small title="Turn camera" onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} />
            </View>
          </View>
        </View>
      </View>
      {over && <Sheet>{over}</Sheet>}
    </View>
  );
}
