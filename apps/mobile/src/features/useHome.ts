import { exercise } from '@coachmate/exercises';
import { guide, ledAmount, nextStep, outcome, quickWorkout, summaryLine, type DayMode, type PlannedExercise } from '@coachmate/rules';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Item, Session } from '../db/types';
import { today, useApp } from '../state';

// The workout that runs on the camera page. id: null without a profile, and then nothing is saved. plan: the gym workout, or null for a short one led by voice.
export type Home = { id: string | null; items: Item[]; plan: Session | null };
export const homeStep = (h: Home) => nextStep(h.items.map((i) => ({ ...i, logged: i.logs.length })));

export function useHome() {
  const { repo, user } = useApp(), [home, setHome] = useState<Home | null>(null), [last, setLast] = useState<string | null>(null), busy = useRef(false);
  const read = useCallback(async (id: string) => { const s = await repo.getSession(id); return s && s.endedAt === null ? { id, items: s.items, plan: s.kind === 'plan' ? s : null } : null; }, [repo]);

  const open = useCallback(async (id: string) => { setLast(null); setHome(await read(id)); }, [read]);
  // If another workout is still open, it goes on with that one.
  const start = async (mode: DayMode): Promise<void> => {
    if (user) return open(await repo.startQuick(mode, today()));
    // Nobody has answered the health questions, so it is only easy movement.
    const { exercises } = quickWorkout(mode, today(), { goal: 'health', experience: 'beginner', injuries: [], equipment: [], freeDays: [], training: 'gentle' });
    setHome({ id: null, plan: null, items: exercises.map((e, i) => ({ ...e, id: String(i), status: 'pending', targetKg: null, reason: null, logs: [] })) });
  };
  // One that the buddy made, for somebody without a profile. Nothing is saved.
  const startMade = (exercises: PlannedExercise[]) => { setLast(null); setHome({ id: null, plan: null, items: exercises.map((e, i) => ({ ...e, id: String(i), status: 'pending', targetKg: null, reason: null, logs: [] })) }); };
  // Shows what is left, or closes the workout and gives back the closing line.
  const settle = async (next: Home, ended: boolean): Promise<string | null> => {
    if (!ended && homeStep(next)) { setHome(next); return null; }
    if (next.id) await repo.endSession(next.id, ended ? 'ended_early' : 'finished');
    const sets = next.items.reduce((n, i) => n + i.logs.length, 0);
    setHome(null); setLast(sets ? next.id : null);
    return summaryLine({ sets, exercises: next.items.filter((i) => i.logs.length).length, outcome: outcome(next.items.map((i) => ({ ...i, logged: i.logs.length }))), stoppedForSafety: next.items.some((i) => i.status === 'pain' || i.status === 'unsafe') }, 'friendly');
  };
  // Saves something in the workout, then shows what was really saved.
  const act = async (work: () => Promise<unknown>): Promise<string | null> => {
    if (!home?.id || busy.current) return null;
    busy.current = true;
    try { await work(); const next = await read(home.id); if (next) return await settle(next, false); setHome(null); return null; } finally { busy.current = false; }
  };
  // Does one thing to the exercise that is on now. Gives back the closing line when that was the last one.
  const change = async (what: 'log' | 'skipped' | 'pain' | 'unsafe' | 'end'): Promise<string | null> => {
    const step = home && homeStep(home);
    if (!home || !step || busy.current) return null;
    busy.current = true;
    try {
      const item = home.items[step.index], log = { setNo: step.setNumber, weightKg: null, reps: ledAmount(exercise(item.exerciseId), item), repsLeft: null };
      let next: Home | null = { ...home, items: home.items.map((i) => (i !== item || what === 'end' ? i : what === 'log' ? { ...i, logs: [...i.logs, log] } : { ...i, status: what })) };
      if (home.id) {
        if (what === 'log') await repo.logSet(home.id, item, log, null);
        else if (what === 'skipped') await repo.skipExercise(home.id, item.id);
        else if (what === 'pain' || what === 'unsafe') await repo.reportSafety(what, home.id, item.id);
        next = await read(home.id) ?? next;
      }
      return await settle(next, what === 'end');
    } finally { busy.current = false; }
  };
  return { home, last, open, start, startMade, act, change, drop: () => setHome(null) };
}

export type HomeView = { big: string; unit: string; small: string; exerciseId: string; steps: readonly string[]; getReady: boolean; work: 'reps' | 'seconds' | null; set: string };
// The clock and the voice of the set that is on now. held: it waits, for example while somebody is talking.
export function useGuide(home: Home | null, held: boolean, speak: (text: string) => void, onSet: () => void): HomeView | null {
  const step = home && homeStep(home), item = step ? home.items[step.index] : null, key = item ? `${item.id}-${step!.setNumber}` : null;
  const first = !!home && home.items.every((i) => !i.logs.length && i.status === 'pending'), setNumber = step?.setNumber ?? 1;
  const { exerciseId, sets, restSeconds } = item ?? { exerciseId: null, sets: 0, restSeconds: 0 }, led = item ? ledAmount(exercise(item.exerciseId), item) : 0;
  const plan = useMemo(() => (exerciseId ? guide(exercise(exerciseId), { amount: led, setNumber, sets, restBefore: setNumber > 1 ? restSeconds : 0, first }) : null), [exerciseId, led, sets, restSeconds, setNumber, first]);
  const run = useRef({ key: '', ran: 0, cue: -1 }), act = useRef({ speak, onSet }), [at, setAt] = useState(0), [front, setFront] = useState(true);
  useEffect(() => { act.current = { speak, onSet }; });
  useEffect(() => { const sub = AppState.addEventListener('change', (s) => setFront(s === 'active')); return () => sub.remove(); }, []);
  const stopped = held || !front;
  useEffect(() => {
    if (!plan || !key) return;
    const r = run.current;
    if (r.key !== key) { r.key = key; r.ran = 0; r.cue = -1; }
    if (stopped) return;
    const since = Date.now(), before = r.ran;
    let saved = false;
    const tick = () => {
      r.ran = Math.min(plan.total, before + (Date.now() - since) / 1000); setAt(r.ran);
      const cue = plan.cues.findLastIndex((c) => c.at <= r.ran);
      if (cue > r.cue) { r.cue = cue; act.current.speak(plan.cues[cue].say); }
      if (r.ran >= plan.total && !saved) { saved = true; act.current.onSet(); }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [plan, key, stopped]);

  if (!plan || !item || !step) return null;
  const e = exercise(item.exerciseId), phase = plan.phases.find((p) => at < p.to) ?? plan.phases.at(-1)!, left = Math.max(0, Math.ceil(phase.to - at));
  const counted = Number.parseInt(plan.cues.findLast((c) => c.at <= at && (/^\d/.test(c.say) || c.say === 'Go.'))?.say ?? '0', 10) || 0;
  const amount = `${led} ${e.measure === 'reps' ? 'reps' : 'seconds'}${e.perSide ? ' each side' : ''}`;
  return {
    big: at >= plan.workEnd ? 'Done' : phase.kind === 'work' && e.measure === 'reps' ? String(counted) : String(left),
    unit: { rest: 'Rest', ready: 'Get ready', work: e.measure === 'reps' ? `of ${amount}` : 'seconds left' }[phase.kind],
    small: `${e.name}, ${amount}. Exercise ${step.index + 1} of ${home!.items.length}${item.sets > 1 ? `, set ${step.setNumber} of ${item.sets}` : ''}`,
    exerciseId: item.exerciseId, steps: e.steps, getReady: phase.kind === 'ready', work: phase.kind === 'work' && at < plan.workEnd ? e.measure : null, set: `${item.id}-${step.setNumber}`,
  };
}
