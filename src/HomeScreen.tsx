import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { advice, week, type SetRecord } from './coach.ts';
import { EXERCISES, type ExerciseId, type Profile } from './engine.ts';
import type { Report } from './feedback.ts';
import { ReportSheet } from './ReportSheet.tsx';
import type { Settings } from './storage.ts';
import { Button, C, s, Section, Stepper } from './ui.tsx';

type Props = { settings: Settings; sets: SetRecord[]; notice: string | null; onChange: (patch: Partial<Settings>) => void; onStart: (kind: 'workout' | 'setup' | 'demo') => void; profile?: Profile; onReport: (set: SetRecord, report: Report) => void };

const when = (at: number) => {
  const d = new Date(at);
  return `${d.getDate()}/${d.getMonth() + 1}, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function HomeScreen({ settings, sets, notice, onChange, onStart, profile, onReport }: Props) {
  const inset = useSafeAreaInsets();
  const [reporting, setReporting] = useState<SetRecord | null>(null);
  const reports = Object.values(profile?.reports ?? {}).reduce((a, b) => a + b, 0);
  const days = week(sets), trained = days.filter((d) => d.done).length;
  const side = { paddingLeft: inset.left + 20, paddingRight: inset.right + 20 };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={[{ paddingTop: inset.top + 20, paddingBottom: 28, gap: 28 }, h.column, side]}>
        <Text accessibilityRole="header" style={h.title}>Gym Coach</Text>
        <Section title="Exercise">
          <View style={h.wrap}>
            {(Object.keys(EXERCISES) as ExerciseId[]).map((id) => (
              <Button key={id} title={EXERCISES[id].name} selected={id === settings.exercise} onPress={() => onChange({ exercise: id })} />
            ))}
          </View>
          <Text style={s.text}>{EXERCISES[settings.exercise].tip}</Text>
        </Section>
        <Section title="Personal setup">
          <Text style={s.text}>
            {!profile ? 'Your first workout starts with 3 slow reps, so I can learn your range.'
              : profile.measuredAt ? `I learned your range on ${when(profile.measuredAt)}.` : 'You are using the standard limits.'}
            {reports > 0 && ` You have corrected me ${reports} ${reports === 1 ? 'time' : 'times'}.`}
          </Text>
          {profile && <Button title={profile.measuredAt ? 'Redo personal setup' : 'Do personal setup'} onPress={() => onStart('setup')} />}
        </Section>
        <Section title="Your coach says">
          <Text style={s.text}>{advice(sets, settings.exercise)}</Text>
        </Section>
        <View>
          <Stepper label="Reps per set" value={settings.goal} step={1} min={1} max={50} onChange={(goal) => onChange({ goal })} />
          <Stepper label="Rest (seconds)" value={settings.rest} step={15} min={0} max={300} onChange={(rest) => onChange({ rest })} />
          <View style={s.setting}>
            <Text style={s.text}>Voice guidance</Text>
            <Switch accessibilityLabel="Voice guidance" value={settings.voice} onValueChange={(voice) => onChange({ voice })} trackColor={{ true: C.go, false: C.line }} thumbColor={C.text} />
          </View>
        </View>
        <Section title="This week">
          <View style={h.week}>
            {days.map((d, i) => (
              <View key={i} accessible accessibilityLabel={`${d.name}: ${d.done ? 'trained' : 'no workout'}`} style={[h.day, d.done && { backgroundColor: C.good, borderColor: C.good }]}>
                <Text style={[s.small, d.done && { color: C.ink, fontWeight: '700' }]}>{d.label}</Text>
              </View>
            ))}
          </View>
          <Text style={s.text}>You trained on {trained} of the last 7 days.</Text>
        </Section>
        <Section title="Recent sets">
          {sets.length === 0 && <Text style={s.text}>Your finished sets will appear here.</Text>}
          {sets.slice(-6).reverse().map((r, i) => (
            <View key={r.at} style={h.row}>
              <Text style={s.text}>{EXERCISES[r.exercise].name}: {r.reps} {r.reps === 1 ? 'rep' : 'reps'}, {r.clean} clean</Text>
              <Text style={s.small}>{when(r.at)}</Text>
              {i === 0 && r.repFaults && <View style={h.report}><Button title="That was wrong" onPress={() => setReporting(r)} /></View>}
            </View>
          ))}
        </Section>
        <Text style={s.small}>Your video stays on this device and is never recorded. Guidance is based on estimated body position and is not medical advice. Stop if you feel pain.</Text>
      </ScrollView>
      <View style={[h.footer, { paddingBottom: inset.bottom + 12 }]}>
        <View style={[h.column, side, { gap: 8 }]}>
          {notice && <Text accessibilityLiveRegion="polite" style={[s.text, { color: C.bad }]}>{notice}</Text>}
          <Button title="Start workout" primary onPress={() => onStart('workout')} />
          <Button title="Try the demo" onPress={() => onStart('demo')} />
        </View>
      </View>
      {reporting && <ReportSheet set={reporting} onClose={() => setReporting(null)} onReport={(what) => { onReport(reporting, what); setReporting(null); }} />}
    </View>
  );
}

const h = StyleSheet.create({
  title: { color: C.text, fontSize: 40, fontWeight: '800', letterSpacing: -0.8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  week: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: C.line },
  report: { alignSelf: 'flex-start', marginTop: 8 },
  row: { paddingVertical: 10, borderTopWidth: 1, borderColor: C.line },
  footer: { backgroundColor: C.panel, paddingTop: 12 },
  column: { width: '100%', maxWidth: 680, alignSelf: 'center' },
});
