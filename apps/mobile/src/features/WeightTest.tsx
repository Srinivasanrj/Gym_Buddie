import { weightIn, WeightReader, weightReport, weightResult, type WeightRun } from '@coachmate/pose';
import { toKg } from '@coachmate/rules';
import { useState } from 'react';
import { Modal, Share, View } from 'react-native';
import { askCamera, cameraAllowed, type Facing } from '../platform/PoseView';
import { WeightCamera } from '../platform/WeightCamera';
import { readPhoto } from '../platform/weightPhoto';
import { useUser } from '../state';
import { Button, Card, Row, Stepper, T } from '../ui/components';

type Found = Omit<WeightRun, 'realKg'>;
// Compares what is read with what is really on the dumbbell. Nothing is saved, and no picture is kept.
export function WeightTest({ device }: { device: string }) {
  const { units } = useUser().user, [live, setLive] = useState(false), [found, setFound] = useState<Found | null>(null), [real, setReal] = useState<number | null>(null);
  const [runs, setRuns] = useState<WeightRun[]>([]), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const start = async () => {
    setNote(null);
    try { if (await cameraAllowed() || await askCamera() === 'granted') setLive(true); else setNote('The camera is not allowed, so there is nothing to test.'); } catch (e) { setNote(e instanceof Error ? e.message : 'The camera could not be opened.'); }
  };
  const photo = async () => {
    setNote(null); setBusy(true);
    try {
      const texts = await readPhoto();
      // One photo cannot agree with itself, so it is scored as a question, never as a sure reading.
      if (texts) { const r = weightIn(texts, units); setFound({ kind: 'photo', readKg: r && toKg(r.value, r.unit ?? units), sure: false }); }
    } catch (e) { console.error(e); setNote('That photo could not be read.'); } finally { setBusy(false); }
  };
  if (live) return <Look units={units} onClose={(f, why) => { setLive(false); setFound(f); setNote(why ?? null); }} />;
  if (found) {
    return (
      <Card>
        <T size="heading">What is really written on it?</T>
        <Stepper label={`Real weight (${units})`} caption={units} value={real} step={0.5} max={300} onChange={setReal} />
        <Button big kind="primary" title="Keep this result" disabled={real === null} onPress={() => { setRuns([...runs, { ...found, realKg: toKg(real!, units) }]); setFound(null); setReal(null); }} />
        <Button title="Throw it away" onPress={() => { setFound(null); setReal(null); }} />
      </Card>
    );
  }
  return (
    <>
      <T bold>How to test</T>
      <T>1. Hold the number on a dumbbell inside the box, about 30 to 50 cm away.</T>
      <T>2. Then tell me what is really written on it.</T>
      <T>3. Repeat with at least 10 different dumbbells, in your gym’s light.</T>
      <T>Pictures stay on this device and are not kept.</T>
      {note && <T live bold>{note}</T>}
      <Button big kind="primary" title="Test with the camera" disabled={busy} onPress={start} />
      <Button big title={busy ? 'Reading the photo…' : 'Test with a photo'} disabled={busy} onPress={photo} />
      {runs.length > 0 && (
        <Card>
          <T size="heading">Results</T>
          {runs.map((r, i) => <Row key={i} name={`${i + 1}. ${r.kind}`} amount={weightResult(r)} />)}
          <Button kind="primary" title="Share the results" onPress={() => { Share.share({ message: weightReport(device, runs) }).catch(console.error); }} />
        </Card>
      )}
    </>
  );
}

function Look({ units, onClose }: { units: 'kg' | 'lb'; onClose: (found: Found | null, why?: string) => void }) {
  const [reader] = useState(() => new WeightReader(units, null)), [seen, setSeen] = useState(reader.seen), [facing, setFacing] = useState<Facing>('front'), [ready, setReady] = useState(false);
  return (
    <Modal visible animationType="none" onRequestClose={() => onClose(null)}>
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <WeightCamera active facing={facing} onReady={() => setReady(true)} onProblem={(why) => onClose(null, why)}
            onRead={(texts, t) => { reader.picture(texts, t); setSeen(reader.seen); const e = reader.end; if (e) onClose({ kind: 'camera', readKg: e.kg, sure: e.sure }); }} />
        </View>
        <View style={{ padding: 20, paddingBottom: 36, gap: 10 }}>
          <T bold color="#FFFFFF" live>{!ready ? 'Getting the camera ready…' : seen ? `${seen.value} ${seen.unit ?? units}. Hold it still` : 'Camera on. Not recording. Hold the number inside the box'}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}><Button small title="Turn camera" onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} /><Button small title="Cancel" onPress={() => onClose(null)} /></View>
        </View>
      </View>
    </Modal>
  );
}
