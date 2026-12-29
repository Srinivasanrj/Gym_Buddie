import { exercise } from '@coachmate/exercises';
import { CameraSet, checked, COUNTED, coachFor, FrameClock, KIND_NAMES, LIVE, proven, Recogniser, setDone, tipFor, WeightReader, type Kind, type Landmark } from '@coachmate/pose';
import { answerToOffer, countSaid, itemDone, showWeight, toKg, weightSaid } from '@coachmate/rules';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Item, SetLog } from '../db/types';
import { batteryLeft } from '../platform/battery';
import { hasClips, makeFilm } from '../platform/clips';
import { useApp } from '../state';
import { Button, Stepper, T } from '../ui/components';
import { CheckIn } from './CheckIn';
import { homeStep, type Home } from './useHome';

type Tell = (text: string, more?: { show?: boolean }) => void;
type Weight = { itemId: string; kg: number | null; by: 'camera' | 'confirmed' | null; confidence: number | null };
type Question = { key: string; reps: number | null; by: 'camera' | 'user'; sure: boolean }; // sure: the number is clear, only the weight is missing
type Options = { home: Home | null; act: (work: () => Promise<unknown>) => Promise<void>; held: boolean; tell: Tell; onUnwell: () => void; onJoke: () => void };

export const CUE_AFTER = 500; // milliseconds after the number
const ASK_UNTIL = 4; // a set that is already being counted is not interrupted to ask about the exercise
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

// A gym workout on the camera page. The camera counts each set and saves it, the rest runs down by itself, and the next set starts.
// A question only comes up when something is not clear.
export function useGym({ home, act, held, tell, onUnwell, onJoke }: Options) {
  const { repo, user } = useApp(), units = user?.units ?? 'kg', s = home?.plan ?? null, sessionId = s?.id ?? null;
  const step = s && home ? homeStep(home) : null, item = step ? s!.items[step.index] : null, e = item && exercise(item.exerciseId), setNumber = step?.setNumber ?? 1;
  const ask = s?.checkIn?.answer === null ? s.checkIn : null, until = s?.restUntil ?? null, since = s?.restStarted ?? null;
  const resting = !!item && !ask && until !== null && since !== null && until > since, on = !!item && !ask && !resting;
  const key = item ? `${item.id}-${setNumber}` : '', counted = item ? COUNTED[item.exerciseId] : undefined, look: Kind | undefined = counted === 'chairSquat' ? 'squat' : counted; // a chair squat looks like a squat
  const sides = e?.perSide ? 2 : 1, goal = (item?.repMax ?? 0) * sides, each = (n: number) => (n ? Math.max(1, Math.floor(n / sides)) : 0); // the camera counts both sides together, the plan each side

  const [front, setFront] = useState(AppState.currentState !== 'background'), [again, setAgain] = useState(0);
  const [clips, setClips] = useState<boolean | null>(false), [film, setFilm] = useState(false); // null: not asked yet. film: explaining it now
  const [question, setQuestion] = useState<Question | null>(null), [problem, setProblem] = useState<string | null>(null);
  const [weight, setWeight] = useState<Weight | null>(null), [left, setLeft] = useState({ until: 0, seconds: 0 });
  const [scanned, setScanned] = useState<string | null>(null), [scan, setScan] = useState<string | null>(null), [doubt, setDoubt] = useState<{ itemId: string; kg: number; read: boolean; confidence: number } | null>(null), [reading, setReading] = useState<string | null>(null);
  const restTaken = useRef<number | null>(null), handled = useRef<object | null>(null), asked = useRef<object | null>(null), busy = useRef(false);
  useEffect(() => { const sub = AppState.addEventListener('change', (x) => setFront(x === 'active')); return () => sub.remove(); }, []);
  useEffect(() => { if (hasClips) repo.clipsOn().then(setClips, () => {}); }, [repo]);
  useEffect(() => { if (sessionId) batteryLeft().then((b) => { if (b !== null && b <= 0.15) tell(`Your battery is at ${Math.round(b * 100)}%. The camera uses a lot of power.`); }, () => {}); }, [sessionId, tell]);

  // The weight: what the user said, set or showed. Otherwise the one from the last set, or the suggested one.
  const known = item ? (s!.lightened ? item.targetKg : null) ?? item.logs.at(-1)?.weightKg ?? item.targetKg : null;
  const mine = weight && weight.itemId === item?.id ? weight : null, kg = !e?.usesWeight ? null : mine ? mine.kg : known, weightOk = !e?.usesWeight || kg !== null;
  const show = (x: number) => `${showWeight(x, units)} ${units}`, takeWeight = (x: number | null, by: Weight['by'] = null, confidence: number | null = null) => { if (item) setWeight({ itemId: item.id, kg: x, by, confidence }); };
  // Only the number on a dumbbell can be read. It is tried once by itself when the weight is not known yet.
  const readable = !!e?.usesWeight && e.needs.includes('dumbbells'), unread = readable && on && setNumber === 1 && kg === null && scanned !== item!.id;
  const scanning = readable && on && !question && !doubt && (scan === item!.id || unread);

  const runKey = on && counted ? `${key}-${again}` : null, doubted = doubt && doubt.itemId === item?.id ? doubt : null, open = question?.key === key && on ? question : null;
  const run = useMemo(() => (runKey && counted ? { cam: new CameraSet(counted, (text) => tell(text, { show: false }), goal), eyes: new Recogniser(undefined, !proven(counted === 'chairSquat' ? 'squat' : counted)), clock: new FrameClock(), form: counted ? coachFor(counted) : null, film: clips ? makeFilm() : null } : null), [runKey, counted, goal, clips, tell]);
  const reader = useMemo(() => (scanning ? new WeightReader(units, known) : null), [scanning, units, known]);
  const [seen, setSeen] = useState<{ run: object; reps: number; message: string; place: boolean; name: string | null } | null>(null), [other, setOther] = useState<{ run: object; item: Item } | null>(null);
  const now = run && seen?.run === run ? seen : { reps: 0, message: 'Getting the camera ready…', place: true, name: null }, change = run && other?.run === run ? other.item : null;
  useEffect(() => () => run?.film?.drop(), [run]); // a clip that was not kept is gone when the set closes

  const once = async (work: () => Promise<void>) => { if (busy.current) return; busy.current = true; try { await work(); setProblem(null); } catch (x) { console.error(x); setProblem(`That was not saved. ${x instanceof Error ? x.message : ''}`); } finally { busy.current = false; } };
  const save = (reps: number, w: number | null, by: 'camera' | 'user', sure: boolean) => once(async () => {
    if (!s || !item) return;
    const log: SetLog = { setNo: setNumber, weightKg: e!.usesWeight ? w : null, reps, repsLeft: null, countedBy: by };
    if (by === 'camera' && run) {
      log.seen = { weightBy: mine?.by ?? null, confidence: mine?.confidence ?? null, countSure: sure, repSeconds: run.cam.repSeconds, faults: run.form?.faults ?? [] };
      run.film?.keep({ sessionId: s.id, itemId: item.id, setNo: setNumber, exerciseId: item.exerciseId }, run.cam.marks).catch((x) => console.warn('No clip for this set', x));
    }
    try {
      // Said first, so the closing line of the workout comes after it.
      if (e!.measure === 'reps') tell(setDone(reps * sides));
      await act(() => repo.logSet(s.id, item, log, restTaken.current));
      restTaken.current = null; setQuestion(null);
    } catch (x) { setQuestion({ key, reps, by, sure }); throw x; }
  });
  const wonder = (q: Omit<Question, 'key'>) => {
    setQuestion({ ...q, key });
    tell(q.reps === null || q.by === 'user' ? 'How many reps was it?' : !q.sure ? `I counted ${q.reps}. Is that right?` : `${q.reps} reps. How heavy was it?`, { show: false });
  };
  const goOn = () => once(async () => { if (!s || since === null) return; restTaken.current = Math.round((Date.now() - since) / 1000); await act(() => repo.endRest(s.id)); });
  const finished = (end: { reps: number; sure: boolean }) => {
    if (end.reps && end.sure && weightOk) void save(each(end.reps), kg, 'camera', true); else wonder({ reps: each(end.reps) || null, by: end.reps ? 'camera' : 'user', sure: end.sure });
  };
  // The set is over because the user says so.
  const done = () => { if (run?.cam.view.reps) run.cam.finish(); else wonder({ reps: item?.repMax ?? null, by: 'user', sure: false }); };
  // The workout is being left in the middle of a set. What the camera counted so far is kept, without a question.
  const keep = async () => { const reps = open ? (open.by === 'camera' ? open.reps ?? 0 : 0) : on && run ? each(run.cam.view.reps) : 0; if (reps >= LIVE.least) await save(reps, kg, 'camera', false); };
  const fix = () => once(async () => {
    const from = s?.items.findLast((i) => i.logs.length > 0), log = from?.logs.at(-1);
    if (!s || !from || !log) return;
    await act(() => repo.removeLastSet(s.id));
    setWeight({ itemId: from.id, kg: log.weightKg, by: null, confidence: null }); setQuestion({ key: `${from.id}-${log.setNo}`, reps: log.reps, by: 'user', sure: false });
  });

  // What is on the screen now stays there while a question is open.
  const stopped = held || !front || !!open || !!change || scanning || !!doubted || film, latest = useRef({ finished, goOn, onJoke });
  useEffect(() => { latest.current = { finished, goOn, onJoke }; });
  const left0 = item && s ? s.items.filter((i) => i.id !== item.id && !itemDone({ ...i, logged: i.logs.length })) : [], others = useRef(left0);
  useEffect(() => { others.current = left0; });
  useEffect(() => {
    if (!run || stopped) { run?.cam.pause(); return; }
    const { cam, eyes, clock: time } = run, began = Date.now() / 1000;
    const timer = setInterval(() => {
      cam.tick(time.now() ?? Date.now() / 1000 - began);
      const name = eyes.kind && eyes.kind !== 'none' ? `${eyes.kind === look ? 'I see' : 'This looks like'}: ${KIND_NAMES[eyes.kind]}` : null;
      const next = { reps: cam.view.reps, message: cam.view.message, place: cam.view.phase === 'place', name };
      setSeen((v) => (v?.run === run && same({ ...next, run: 0 }, { reps: v.reps, message: v.message, place: v.place, name: v.name, run: 0 }) ? v : { ...next, run }));
      if (cam.end) { if (handled.current !== run) { handled.current = run; latest.current.finished(cam.end); } return; }
      if (asked.current === run || !eyes.kind || eyes.kind === look || !proven(eyes.kind) || cam.view.reps > ASK_UNTIL) return;
      const match = others.current.find((i) => COUNTED[i.exerciseId] === eyes.kind);
      if (match) { asked.current = run; eyes.reset(); setOther({ run, item: match }); }
    }, 100);
    return () => clearInterval(timer);
  }, [run, stopped, look]);
  useEffect(() => {
    if (!resting || held || !front) return;
    let told = until! - Date.now() < 10_000, joked = until! - since! < 40_000 || Date.now() - since! > 12_000, over = false;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((until! - Date.now()) / 1000));
      setLeft((v) => (v.until === until && v.seconds === seconds ? v : { until: until!, seconds }));
      if (seconds === 0) { if (!over) { over = true; void latest.current.goOn(); } return; }
      if (!joked && Date.now() - since! > 12_000) { joked = true; latest.current.onJoke(); }
      if (!told && seconds <= 10) { told = true; tell('Ten seconds left.', { show: false }); }
    };
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [resting, until, since, held, front, tell]);

  // Says what comes next.
  const amount = !item || !e ? '' : `${item.repMax} reps${e.perSide ? ' on each side' : ''}`, first = !!s && s.items.every((i) => !i.logs.length && i.status === 'pending');
  const intro = !item || !e ? '' : `${setNumber > 1 ? `Set ${setNumber} of ${item.sets}` : `${first ? 'Let’s start. Stop at any time if something hurts. First' : 'Next'}: ${e.name}`}. ${amount}${kg === null ? '' : ` with ${show(kg)}`}.${unread ? ' Show me the number on your dumbbell.' : ''}`;
  const words = useRef(intro);
  useEffect(() => { words.current = intro; });
  useEffect(() => { if (runKey) tell(words.current, { show: false }); }, [runKey, tell]);

  // Words that only make sense in a gym workout. null: not for me. An empty text: done, nothing to say.
  const own = (text: string): string | null => {
    if (!s || !item || !e) return null;
    const w = e.usesWeight ? weightSaid(text, units) : null, n = open ? countSaid(text) : null;
    if (w !== null) {
      const x = toKg(w, units); takeWeight(x); setScanned(item.id); setScan(null); setDoubt(null);
      if (open?.sure && open.reps !== null) { void save(open.reps, x, open.by, true); return ''; }
      return `Okay, ${show(x)}.${open ? ' How many reps was it?' : ''}`;
    }
    if (doubted && answerToOffer(text)) { if (answerToOffer(text) === 'yes') { takeWeight(doubted.kg, 'confirmed', doubted.confidence); setDoubt(null); return ''; } setDoubt(null); return 'Then tell me the weight.'; }
    if (open && (n !== null || answerToOffer(text) === 'yes')) {
      const reps = n ?? open.reps;
      if (reps === null) return 'How many reps was it?';
      if (weightOk) { void save(reps, kg, open.by, n === null); return ''; }
      setQuestion({ ...open, reps, sure: true }); return 'And how heavy was it?';
    }
    if (open && answerToOffer(text) === 'no') return 'How many reps was it?';
    if (change && answerToOffer(text)) { if (answerToOffer(text) === 'yes') void swap(change); else setOther(null); return ''; }
    if (resting && /\b(?:next set|skip (?:the |my )?rest|ready|start|continue|go)\b/i.test(text) && text.split(' ').length < 6) { void goOn(); return ''; }
    if (on && counted && /^(?:okay |ok )?(?:the )?(?:set (?:is )?)?(?:done|finished|i['’]m done|i am done)[.!]?$/i.test(text.trim())) { done(); return ''; }
    return null;
  };
  const swap = (to: Item) => once(async () => { await act(() => repo.doNow(s!.id, to.id)); setOther(null); });

  const wrong = problem && <T live bold>{problem}</T>, stepBy = !e || !user ? 1 : e.needs.includes('machine') ? user.steps.machine : user.steps.dumbbells;
  const sheet: ReactNode = !s || !item || !e ? null : ask ? <CheckIn key={ask.id} ask={ask} item={s.items.find((i) => i.id === ask.itemId) ?? item} onAnswer={(a) => { void once(() => act(() => repo.answerCheckIn(s.id, a))); }} onUnwell={onUnwell} />
    : film ? (
      <>
        <T size="title">Record short clips for a reel?</T>
        <T>I record each set, keep only the few seconds of your best rep, and delete the rest. After the workout you can make a video from them.</T>
        <T>Clips stay on this device and are deleted after a day. If I see someone else in the picture, I keep nothing. You can change this in Settings.</T>
        {[true, false].map((yes) => <Button key={String(yes)} big kind={yes ? 'primary' : undefined} title={yes ? 'Yes, record clips' : 'No, only count'} onPress={() => { void once(async () => { await repo.setClips(yes); setClips(yes); setFilm(false); }); }} />)}
        {wrong}
      </>
    ) : doubted ? (
      <>
        <T size="title" live>Is this {show(doubted.kg)}?</T>
        <T>{doubted.read ? 'I want to be sure I read it right.' : 'I could not read the number. This is the weight I expected.'}</T>
        <Button big kind="primary" title="Yes" onPress={() => { takeWeight(doubted.kg, 'confirmed', doubted.confidence); setDoubt(null); }} />
        <Button big title="No" onPress={() => { takeWeight(null); setDoubt(null); }} />
      </>
    ) : change ? (
      <>
        <T size="title" live>This looks like: {exercise(change.exerciseId).name}. Do that now?</T>
        <T>It is also in today’s workout. The count starts again from 1.</T>
        <Button big kind="primary" title="Yes, switch" onPress={() => { void swap(change); }} />
        <Button big title={`No, ${e.name}`} onPress={() => setOther(null)} />
      </>
    ) : open ? (
      <>
        <T size="title" live>{open.by === 'user' || open.reps === null ? 'How many reps was it?' : open.sure ? `${open.reps} reps. How heavy was it?` : `I counted ${open.reps}. Is that right?`}</T>
        {open.by === 'camera' && !open.sure && <T>{counted && checked(counted) ? 'I may have missed part of the set.' : 'Counting this exercise is new, so please check the number.'}</T>}
        {!open.sure && <Stepper small label="Reps" caption={e.perSide ? 'reps each side' : 'reps'} value={open.reps} step={1} max={999} whole onChange={(reps) => setQuestion({ ...open, reps })} />}
        {e.usesWeight && <Stepper small label={`Weight (${units})`} caption={units} value={kg === null ? null : showWeight(kg, units)} step={stepBy} max={units === 'kg' ? 500 : 1100} onChange={(x) => takeWeight(x === null ? null : toKg(x, units))} />}
        {wrong}
        <Button big kind="primary" disabled={open.reps === null || !weightOk} title={open.by === 'camera' && !open.sure ? 'Yes, save' : 'Save set'} onPress={() => { if (open.reps !== null) void save(open.reps, kg, open.by, false); }} />
        {!weightOk && open.reps !== null && <Button title="Save without a weight" onPress={() => { void save(open.reps!, null, open.by, open.sure); }} />}
        {open.by === 'user' && <Button kind="text" title="Back to the camera" onPress={() => { setQuestion(null); setAgain(again + 1); }} />}
      </>
    ) : null;

  const place = item && e ? `${e.name}. Exercise ${step!.index + 1} of ${s!.items.length}, set ${setNumber} of ${item.sets}` : '';
  const seconds = left.until === until ? left.seconds : until !== null && since !== null ? Math.round((until - since) / 1000) : 0;
  return {
    own, sheet, scanning, resting, done, fix, goOn, problem,
    // Held for a time, so the clock leads it: the whole time, without the rest, which has already run.
    timed: useMemo<Home | null>(() => (home && on && !counted && !question ? { ...home, items: home.items.map((i) => ({ ...i, repMin: i.repMax, restSeconds: 0 })) } : null), [home, on, counted, question]),
    keep,
    saveTimed: (reps: number) => { void save(Math.max(0, reps), null, 'user', true); },
    active: !!s && !!item, exerciseId: item?.exerciseId ?? '', reps: now.reps, counts: !!counted && on,
    film: run?.film ?? null, filming: !!run?.film && on && !open, askFilm: hasClips && clips === null && on && !now.reps ? () => setFilm(true) : null,
    view: resting ? { big: String(seconds), unit: 'seconds of rest', small: item && e ? `Next: ${e.name}, set ${setNumber} of ${item.sets}` : '' } : { big: String(now.reps), unit: `of ${goal} reps${sides === 2 ? ', both sides' : ''}`, small: place },
    note: !on || !counted ? null : scanning ? reading ?? 'Hold the number on your dumbbell inside the box' : [now.message, now.name].filter(Boolean).join('. '),
    tip: on && counted && now.place && !now.reps ? [setNumber === 1 || s!.lightened ? item!.reason : null, tipFor(counted)].filter(Boolean).join(' ') : null,
    weight: e?.usesWeight ? { text: kg === null ? `? ${units}` : show(kg), less: () => takeWeight(toKg(Math.max(0, showWeight(kg ?? 0, units) - stepBy), units)), more: () => takeWeight(toKg(showWeight(kg ?? 0, units) + stepBy, units)), read: readable && on && !scanning && !now.reps ? () => { setReading(null); setScan(item!.id); } : null } : null,
    stopScan: () => { setScanned(item!.id); setScan(null); },
    onRead: (texts: Parameters<WeightReader['picture']>[0], t: number) => {
      if (!reader || reader.end || !item) return;
      reader.picture(texts, t);
      setReading(reader.seen ? `${reader.seen.value} ${reader.seen.unit ?? units}. Hold it still` : null);
      const end = reader.end as WeightReader['end'];
      if (!end) return;
      setScanned(item.id); setScan(null);
      if (end.kg === null) tell('I could not read the number. Tell me the weight, or set it with plus and minus.');
      else if (end.sure) { takeWeight(end.kg, 'camera', end.confidence); tell(show(end.kg), { show: false }); }
      else setDoubt({ itemId: item.id, kg: end.kg, read: end.from === 'read', confidence: end.confidence });
    },
    frame: (landmarks: Landmark[], aspect: number, t: number, ms: number, people?: number) => {
      if (!run || stopped) return;
      run.clock.seen(t); run.film?.saw(landmarks, t, people ?? 1, run.cam.view.reps > 0); run.cam.frame(landmarks, aspect, t, people, ms);
      if (run.eyes.frame(landmarks, aspect, t) && run.eyes.kind === look) run.cam.recognised();
      // The number of the rep is said first, then the correction. Nothing is said about a set that is over.
      const cue = (people ?? 1) > 1 ? null : run.form?.frame(landmarks, aspect, t)?.say;
      if (cue) setTimeout(() => { if (!run.cam.end && !run.cam.view.message.startsWith('Not counted')) tell(cue, { show: false }); }, CUE_AFTER);
    },
  };
}
