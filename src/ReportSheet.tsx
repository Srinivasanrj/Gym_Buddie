import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXERCISES } from './engine.ts';
import type { SetRecord } from './coach.ts';
import { reportOptions, type Report } from './feedback.ts';
import { Button, C, s } from './ui.tsx';

type Props = { set: SetRecord; onReport: (report: Report) => void; onClose: () => void };

export function ReportSheet({ set, onReport, onClose }: Props) {
  const inset = useSafeAreaInsets();
  return (
    <View accessibilityViewIsModal style={sheet.back}>
      <ScrollView style={sheet.panel} contentContainerStyle={[sheet.content, { paddingBottom: inset.bottom + 16 }]}>
        <Text accessibilityRole="header" style={s.heading}>What was wrong?</Text>
        <Text style={s.text}>{EXERCISES[set.exercise].name}: {set.reps} {set.reps === 1 ? 'rep' : 'reps'}, {set.clean} clean</Text>
        {reportOptions(set).map((o) => <Button key={o.report} title={o.label} onPress={() => onReport(o.report)} />)}
        <Button title="Cancel" onPress={onClose} />
      </ScrollView>
    </View>
  );
}

const sheet = StyleSheet.create({
  back: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', backgroundColor: '#000a' },
  panel: { flexGrow: 0, maxHeight: '90%', backgroundColor: C.panel },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 20, gap: 10 },
});
