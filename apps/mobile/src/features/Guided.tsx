import { exercise } from '@coachmate/exercises';
import { guide } from '@coachmate/rules';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item, SetLog } from '../db/types';
import { hush, say } from '../platform/voice';
import { useUser } from '../state';
import { Rings } from '../ui/art';
import { HowTo } from '../ui/HowTo';
import { Button, Screen, T } from '../ui/components';
import { clock } from '../ui/format';
import { useColors } from '../ui/theme';
import { PlayerBar, type BarProps } from './PlayerBar';
import { useNow } from './useNow';

type Props = { item: Item; setNumber: number; first: boolean; position: string; bar: BarProps; sheet: ReactNode; problem: string | null; onSkip: () => void; onLog: (log: SetLog) => void };

// A short workout led by voice. Nothing has to be tapped: each set is saved when its time is up, and the next one starts.
export function Guided({ item, setNumber, first, position, bar, sheet, problem, onSkip, onLog }: Props) {
  const { repo } = useUser(), c = useColors(), inset = useSafeAreaInsets(), e = exercise(item.exerciseId), open = !!sheet;
  const plan = useMemo(() => guide(exercise(item.exerciseId), { amount: item.repMin, setNumber, sets: item.sets, restBefore: setNumber > 1 ? item.restSeconds : 0, first }), [item.exerciseId, item.repMin, item.sets, item.restSeconds, setNumber, first]);
  const [held, setHeld] = useState(false); // paused by the user, or by leaving the app or taking a call
  const [voice, setVoice] = useState<boolean | null>(null);
  const [time, setTime] = useState<{ ran: number; since: number | null }>(() => ({ ran: 0, since: open ? null : Date.now() }));
  const stopped = held || open, now = useNow(!stopped), spoken = useRef(-1), saved = useRef(false);
  const at = Math.min(plan.total, (time.ran + (time.since === null ? 0 : Math.max(0, now - time.since))) / 1000);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock must follow the safety messages, which open outside this screen
  useEffect(() => { setTime((t) => (stopped === (t.since === null) ? t : stopped ? { ran: t.ran + Date.now() - t.since!, since: null } : { ran: t.ran, since: Date.now() })); if (stopped) hush(); }, [stopped]);
  useEffect(() => { const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') setHeld(true); }); return () => sub.remove(); }, []);
  useEffect(() => { repo.voiceOn().then(setVoice, () => setVoice(true)); }, [repo]);
  useEffect(() => hush, []);

  const cue = plan.cues.findLastIndex((x) => x.at <= at);
  useEffect(() => { if (stopped || voice === null || cue <= spoken.current) return; spoken.current = cue; if (voice) say(plan.cues[cue].say, { wait: plan.cues[cue].say.length > 25 }); }, [cue, stopped, voice, plan]);
  const log = () => onLog({ setNo: setNumber, weightKg: null, reps: item.repMin, repsLeft: null });
  const over = at >= plan.total;
  useEffect(() => { if (over && !saved.current) { saved.current = true; log(); } });

  const phase = plan.phases.find((p) => at < p.to) ?? plan.phases.at(-1)!, left = Math.max(0, Math.ceil(phase.to - at));
  const counted = Number.parseInt(plan.cues.slice(0, cue + 1).findLast((x) => /^\d/.test(x.say) || x.say === 'Go.')?.say ?? '0', 10) || 0;
  const big = at >= plan.workEnd ? 'Done' : phase.kind === 'work' && e.measure === 'reps' ? String(counted) : clock(left);
  return (
    <Screen sheet={sheet} hero={(
      <View style={{ minHeight: 460, flexGrow: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <View style={{ position: 'absolute', left: '50%', top: 0, width: 400, height: 460, marginLeft: -200 }}><Rings color={c.rings} right={200} top={240} /></View>
        <PlayerBar {...bar} onDark={c.dark} />
        <View style={{ position: 'absolute', top: inset.top + 84, width: '100%', maxWidth: 640, alignItems: 'flex-end', paddingRight: inset.right + 16 }}><HowTo exerciseId={item.exerciseId} size={100} /></View>
        <T dim style={{ fontSize: 18 }}>{held ? 'Paused' : { rest: 'Rest', ready: 'Get ready', work: e.measure === 'reps' ? 'Follow the count' : 'Hold it' }[phase.kind]}</T>
        <T size="huge">{big}</T>
        <T dim style={{ fontSize: 18 }}>{item.repMin} {e.measure === 'reps' ? 'reps' : 'seconds'}{e.perSide ? ' each side' : ''}</T>
      </View>
    )} footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        {over && problem ? <Button big kind="primary" title="Save and go on" onPress={log} />
          : <Button big kind="primary" title={held ? 'Carry on' : 'Pause'} onPress={() => setHeld(!held)} />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title={voice === false ? 'Voice on' : 'Voice off'} onPress={() => { const next = voice === false; setVoice(next); if (!next) hush(); repo.setVoice(next).catch(console.error); }} /></View>
          <View style={{ flex: 1 }}><Button title="Skip exercise" onPress={onSkip} /></View>
        </View>
      </>
    )}>
      <T size="title">{e.name}</T>
      <T dim>{position}{item.sets > 1 ? `, set ${setNumber} of ${item.sets}` : ''}. I set the pace, but I cannot see you. Go slower if you need to.</T>
      {e.steps.map((text, i) => <T key={text} style={{ fontSize: 17, lineHeight: 24 }}>{i + 1}. {text}</T>)}
    </Screen>
  );
}
