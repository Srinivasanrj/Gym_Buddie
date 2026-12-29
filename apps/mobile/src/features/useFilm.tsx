import { COUNTED, RepCounter, type Landmark } from '@coachmate/pose';
import type { RepMark } from '@coachmate/rules';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { hasClips, makeFilm, type ClipOf, type Film } from '../platform/clips';
import { useApp } from '../state';
import { Button, T } from '../ui/components';
import type { HomeView } from './useHome';

export type KeepClip = (of: ClipOf) => void;
const EMPTY = 10_000; // milliseconds with nobody in view, after which nothing is recorded any more

// Records the sets of a workout without a plan, and of one led by voice, so their best reps can go into a reel. Only when the user agreed.
// The gym workout does the same for itself.
export function useFilm(on: boolean) {
  const { repo, user } = useApp(), [agreed, setAgreed] = useState<boolean | null>(false), [asking, setAsking] = useState(false); // agreed null: not asked yet
  const [film, setFilm] = useState<Film | null>(null), now = useRef<Film | null>(null), seen = useRef(0), led = useRef<{ set: string; counter: RepCounter | null; marks: RepMark[]; from: number; to: number } | null>(null);
  const may = hasClips && on && user !== null && agreed === true;
  useEffect(() => { if (hasClips) repo.clipsOn().then(setAgreed, () => {}); }, [repo]);
  const load = useCallback((next: Film | null) => { now.current = next; setFilm(next); }, []);
  useEffect(() => {
    if (!may) return;
    const timer = setInterval(() => { if (now.current && Date.now() - seen.current > EMPTY) { now.current.drop(); load(null); } }, 1000);
    return () => { clearInterval(timer); now.current?.drop(); load(null); led.current = null; };
  }, [may, load]);
  // busy: a set is going on, so what was recorded stays. view: the set that the voice leads.
  const saw = (landmarks: readonly Landmark[], aspect: number, t: number, people: number, busy: boolean, view: HomeView | null) => {
    if (!may) return;
    seen.current = Date.now();
    if (!now.current) load(makeFilm());
    now.current?.saw(landmarks, t, people, busy || (view !== null && led.current?.set === view.set && led.current.to > led.current.from)); // the end of a set still belongs to it
    if (!view) { led.current = null; return; }
    if (led.current?.set !== view.set) { const id = COUNTED[view.exerciseId]; led.current = { set: view.set, counter: id ? new RepCounter(id) : null, marks: [], from: t, to: t }; }
    const l = led.current!, events = l.counter?.update(landmarks, aspect, t).events ?? [];
    if (!view.work) { if (!l.marks.length && l.to === l.from) l.from = l.to = t; return; }
    l.to = t;
    for (const e of events) if (e.type === 'rep') l.marks.push({ at: t, seconds: e.seconds, size: e.size ?? 1 });
  };
  // The set is over. Gives back what keeps its best rep, and records the next one.
  const cut = (marks: readonly RepMark[]): KeepClip | undefined => {
    const mine = now.current;
    if (!mine || !marks.length) return undefined;
    mine.stop(); load(makeFilm());
    return (of) => { mine.keep(of, marks).catch((x) => console.warn('No clip for this set', x)); };
  };
  // The voice does not count, so here the camera looks for the best rep. A held exercise shows its middle.
  const cutLed = () => { const l = led.current; led.current = null; if (!l || l.to - l.from < 3) return undefined; return cut(l.marks.length ? l.marks : [{ at: (l.from + l.to) / 2 + 1.5, seconds: 3, size: 1 }]); };
  const choose = (yes: boolean) => { repo.setClips(yes).then(() => { setAgreed(yes); setAsking(false); }, console.error); };
  const sheet: ReactNode = asking ? (
    <>
      <T size="title">Record short clips for a reel?</T>
      <T>I record each set, keep only the few seconds of your best rep, and delete the rest. After the workout you get a reel of your best clips.</T>
      <T>Clips stay on this device and are deleted after a day. If I see someone else in the picture, I keep nothing. You can change this in Settings.</T>
      <Button big kind="primary" title="Yes, record clips" onPress={() => choose(true)} />
      <Button big title="No, only count" onPress={() => choose(false)} />
    </>
  ) : null;
  return { film: may ? film : null, filming: may && film !== null, ask: hasClips && on && user !== null && agreed === null ? () => setAsking(true) : null, asking, sheet, saw, cut, cutLed };
}
