import { LIMITS } from '@coachmate/config';
import { REST_LINES, type SocialApp } from '@coachmate/rules';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { closesItself, openOutside, SocialView } from '../platform/SocialView';
import { Pill, Words } from '../ui/chat';
import { clock } from '../ui/format';
import { Orb } from '../ui/Orb';
import { STAGE, useColors } from '../ui/theme';

export type Break = { app: SocialApp; minutes: number; until: number };
type Props = Break & { onLastMinute: () => void; onEnd: (timeUp: boolean) => void };

// A social app for a few minutes, with the time always on top. It closes by itself.
export function SocialBreak({ app, minutes, until, onLastMinute, onEnd }: Props) {
  const inset = useSafeAreaInsets(), c = useColors(), { name, url } = app;
  const [left, setLeft] = useState(minutes * 60), act = useRef({ onLastMinute, onEnd });
  useEffect(() => { act.current = { onLastMinute, onEnd }; });
  useEffect(() => {
    let warned = false, over = false;
    // The real time counts, also while the phone was locked.
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(seconds);
      if (!seconds) { if (!over) { over = true; act.current.onEnd(true); } return; }
      if (!warned && seconds <= LIMITS.rest.warnSeconds) { warned = true; act.current.onLastMinute(); }
    }, 250);
    return () => clearInterval(timer);
  }, [until]);
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      <View style={[s.bar, { paddingTop: inset.top + 10 }]}>
        <Orb id="social" size={34} does="rest" />
        <View style={s.time}>
          <Words kind="title" color={STAGE.ink} style={{ fontVariant: ['tabular-nums'] }}>{`${clock(left)} left`}</Words>
          <Words kind="note" color={STAGE.soft}>{`${name}, ${minutes} minute break`}</Words>
        </View>
        <Pill title="Back to gym" onPress={() => onEnd(false)} />
      </View>
      {closesItself ? <SocialView url={url} /> : (
        <View style={s.outside}>
          <Words kind="title">{`${name} is open in another tab`}</Words>
          <Words>I will call you when the time is up. A browser does not let me close that tab, so please close it yourself.</Words>
          <Pill title={`Open ${name} again`} onPress={() => openOutside(url)} />
        </View>
      )}
      {left <= LIMITS.rest.warnSeconds && <View style={[s.last, { paddingBottom: inset.bottom + 12 }]}><Words live kind="strong" color={STAGE.ink}>{REST_LINES.lastMinute}</Words></View>}
    </View>
  );
}
const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: STAGE.back }, time: { flex: 1 },
  outside: { flex: 1, padding: 24, gap: 14, alignItems: 'flex-start', justifyContent: 'center', maxWidth: 520, alignSelf: 'center' },
  last: { padding: 12, alignItems: 'center', backgroundColor: STAGE.back },
});
