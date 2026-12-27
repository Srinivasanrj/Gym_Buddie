import { exercise } from '@coachmate/exercises';
import { addDays, fromDay, showWeight, toDay, weekday, WEEKDAYS, weekStart, type Day } from '@coachmate/rules';
import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Video } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DoneExercise, DoneSession } from '../../db/types';
import { WorkoutCard } from '../../features/MadeWorkouts';
import { useLoad } from '../../features/useLoad';
import { hasClips } from '../../platform/clips';
import { today, useUser } from '../../state';
import { Pill, Press, Words } from '../../ui/chat';
import { clockTime, monthName, showDay, workoutName } from '../../ui/format';
import { Glow } from '../../ui/Orb';
import { GLASS, useColors } from '../../ui/theme';

const firstOf = (day: Day, months = 0) => { const d = fromDay(day); return toDay(new Date(d.getFullYear(), d.getMonth() + months, 1)); };
const repsIn = (list: DoneSession[]) => list.reduce((n, s) => n + s.exercises.reduce((m, e) => m + (exercise(e.exerciseId).measure === 'reps' ? e.amount : 0), 0), 0);
const setsIn = (list: DoneSession[]) => list.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets, 0), 0);
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

// One calendar: what was done, and what is coming. Camera sessions are in here by themselves.
export default function Progress() {
  const { repo, user } = useUser(), router = useRouter(), c = useColors(), inset = useSafeAreaInsets(), now = today();
  const [version, setVersion] = useState(0);
  const [month, setMonth] = useState(() => firstOf(now)), [picked, setPicked] = useState<Day>(now), last = addDays(firstOf(month, 1), -1);
  const { data, error } = useLoad(useCallback(async () => {
    const weeks = await Promise.all([0, 7].map((n) => repo.getWeek(addDays(weekStart(today()), n))));
    return { month, version, active: await repo.activeSession(), done: await repo.getCalendar(month, last), ahead: weeks.flat().filter((w) => w.status === 'planned' && w.kind === 'plan' && w.date >= today()) };
  }, [repo, month, last, version]));
  const done = data?.month === month ? data.done : [], on = (day: Day) => done.filter((s) => s.day === day), planned = (day: Day) => data?.ahead.filter((w) => w.date === day) ?? [];
  const start = weekStart(month), rows = Array.from({ length: Math.ceil((weekday(month) + fromDay(last).getDate()) / 7) }, (_, r) => Array.from({ length: 7 }, (_, d) => addDays(start, r * 7 + d)));
  const go = (by: number) => { const to = firstOf(month, by); setMonth(to); setPicked(to === firstOf(now) ? now : to); };
  const thatDay = on(picked), next = planned(picked);
  const amount = (e: DoneExercise) => `${exercise(e.exerciseId).measure === 'seconds' ? `${e.amount} s` : count(e.amount, 'rep')}, ${count(e.sets, 'set')}${e.kg === null ? '' : `, up to ${showWeight(e.kg, user.units)} ${user.units}`}`;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Glow calm />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.page, { paddingTop: inset.top + 24, paddingBottom: inset.bottom + 116 }]}>
        <Words kind="hero">Progress</Words>
        {error && <Words live color={c.bad}>{error}</Words>}
        {data?.active && <View style={[s.glass, { gap: 10 }]}><Words kind="title">Your workout is still open</Words><View style={{ flexDirection: 'row' }}><Pill kind="main" title="Continue" onPress={() => router.push('/camera?go=1')} /></View></View>}
        <View style={s.numbers}>
          {([[new Set(done.map((x) => x.day)).size, 'Active days'], [setsIn(done), 'Sets'], [repsIn(done), 'Reps']] as const).map(([n, name]) => (
            <View key={name} accessible style={[s.glass, s.number]}><Words kind="hero">{String(n)}</Words><Words kind="note" color={c.dim}>{name}</Words></View>
          ))}
        </View>
        <View style={[s.glass, { gap: 6 }]}>
          <View style={s.line}>
            <Words kind="title" style={{ flex: 1 }}>{monthName(month)}</Words>
            <Press label="Month before" onPress={() => go(-1)} style={s.arrow}><ChevronLeft size={22} color={GLASS.accent} /></Press>
            <Press label="Next month" disabled={firstOf(month, 1) > addDays(now, 13)} onPress={() => go(1)} style={s.arrow}><ChevronRight size={22} color={GLASS.accent} /></Press>
          </View>
          <View style={s.week} aria-hidden>{WEEKDAYS.map((d) => <View key={d} style={s.cell}><Words kind="note" color={c.dim}>{d.slice(0, 2)}</Words></View>)}</View>
          {rows.map((row) => (
            <View key={row[0]} style={s.week}>
              {row.map((day) => {
                if (day < month || day > last) return <View key={day} style={s.cell} />;
                const list = on(day), did = list.length > 0, soon = !did && planned(day).length > 0, now_ = day === picked;
                return (
                  <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: now_ }} onPress={() => setPicked(day)} style={s.cell}
                    accessibilityLabel={`${showDay(day)}${did ? `, ${count(setsIn(list), 'set')}` : soon ? ', workout planned' : ''}`}>
                    <View style={[s.day, soon && s.soon, did && s.did, now_ && { borderColor: c.text, borderStyle: 'solid', borderWidth: 2 }]}>
                      <Words kind={day === now || did ? 'strong' : 'body'} color={did ? GLASS.white : day === now ? GLASS.accent : c.text}>{String(fromDay(day).getDate())}</Words>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <Words kind="note" color={c.dim}>Filled days are done. Dashed days are planned.</Words>
        </View>

        <Words kind="title" live>{picked === now ? 'Today' : showDay(picked)}</Words>
        {thatDay.map((x) => (
          <View key={x.id} style={[s.glass, { gap: 10 }]}>
            <View>
              <Words kind="title">{workoutName(x)}</Words>
              <View style={[s.line, { gap: 6 }]}>
                {x.byCamera && <Video size={15} color={GLASS.accent} aria-hidden />}
                <Words kind="note" color={c.dim}>{`${clockTime(x.at)}, ${x.minutes} min${x.byCamera ? ', counted by the camera' : ''}`}</Words>
              </View>
            </View>
            {x.stopped && <Words kind="strong" color={c.bad}>Stopped for your safety</Words>}
            <View>
              {x.exercises.map((e, i) => (
                <View key={e.exerciseId} style={[s.row, i > 0 && { borderTopWidth: 1, borderColor: GLASS.line }]}>
                  <Words style={{ flex: 1 }}>{exercise(e.exerciseId).name}</Words><Words kind="note" color={c.dim}>{amount(e)}</Words>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row' }}><Pill title="See the full report" onPress={() => router.push(`/summary/${x.id}`)} /></View>
          </View>
        ))}
        {next.map((w) => <WorkoutCard key={w.id} workout={w} onRemoved={() => setVersion((n) => n + 1)} />)}
        {data && !thatDay.length && !next.length && <Words color={c.dim}>{picked > now ? 'Nothing planned. Ask in the chat for a workout on this day.' : picked === now ? 'Nothing yet today. Tap Train and start, and it shows up here by itself.' : 'No workout on this day.'}</Words>}
        <View style={s.more}>
          <Pill title="Records and trends" onPress={() => router.push('/profile/records')} />
          {hasClips && <Pill title="Reels" onPress={() => router.push('/profile/reels')} />}
          <Pill title="Photos" onPress={() => router.push('/profile/photos')} />
          <Pill title="Measurements" onPress={() => router.push('/profile/measure')} />
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16, gap: 14 },
  glass: { borderRadius: 24, padding: 16, borderWidth: 1, borderColor: GLASS.edge, backgroundColor: GLASS.fill, boxShadow: GLASS.shadow },
  numbers: { flexDirection: 'row', gap: 10 },
  number: { flex: 1, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'center' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: GLASS.clear, alignItems: 'center', justifyContent: 'center' },
  soon: { borderColor: GLASS.accent, borderStyle: 'dashed' },
  did: { backgroundColor: GLASS.accent },
  row: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 12 },
  more: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
