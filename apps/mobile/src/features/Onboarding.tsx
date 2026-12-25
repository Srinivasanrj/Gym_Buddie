import app from '@coachmate/config/src/app.json';
import type { BodyArea, Equipment, Place } from '@coachmate/exercises';
import { DISCLAIMER, oldEnough, screen, SCREENING, WEEKDAYS, type CoachStyle, type Experience, type FreeDay, type Goal, showWeight, toKg, type ScreeningAnswers } from '@coachmate/rules';
import { useState } from 'react';
import { View } from 'react-native';
import type { Units, User } from '../db/types';
import { askPermission } from '../platform/notify';
import { today, useApp } from '../state';
import { Button, Card, Chips, Field, parseNumber, Screen, T } from '../ui/components';
import { GymTime, REFUSED, RemindMe } from './GymTime';

const GOALS: { value: Goal; label: string }[] = [{ value: 'health', label: 'Feel healthier' }, { value: 'strength', label: 'Get stronger' }, { value: 'muscle', label: 'Build muscle' }, { value: 'lose_weight', label: 'Lose weight' }];
const LEVELS: { value: Experience; label: string }[] = [{ value: 'beginner', label: 'New, or coming back' }, { value: 'intermediate', label: 'Training for 6+ months' }];
const AREAS: { value: BodyArea; label: string }[] = [{ value: 'neck', label: 'Neck' }, { value: 'shoulder', label: 'Shoulder' }, { value: 'wrist_elbow', label: 'Wrist or elbow' }, { value: 'lower_back', label: 'Lower back' }, { value: 'hip', label: 'Hip' }, { value: 'knee', label: 'Knee' }, { value: 'ankle', label: 'Ankle' }];
const KIT: { value: Equipment; label: string }[] = [{ value: 'dumbbells', label: 'Dumbbells' }, { value: 'bench', label: 'Bench' }, { value: 'band', label: 'Resistance band' }];
const AWAY: { value: Place; label: string }[] = [{ value: 'home', label: 'Home' }, { value: 'office', label: 'Office' }];
const MINUTES: Record<Place, number[]> = { gym: [30, 45, 60], home: [10, 20, 30, 45], office: [5, 10, 15] };
const STYLES: { value: CoachStyle; label: string }[] = [{ value: 'friendly', label: 'Friendly' }, { value: 'strict', label: 'Strict' }, { value: 'funny', label: 'Funny' }];
const YES_NO = [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }] as const;
const STEPS = ['start', 'you', 'goal', 'health', 'body', 'days', 'time', 'coach'] as const;

const toggle = <V,>(list: V[], value: V) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
const moveTime = (time: string, minutes: number) => {
  const [h, m] = time.split(':').map(Number), t = (h * 60 + m + minutes + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

type Props = { initial?: User; onSaved: () => Promise<void>; onCancel?: () => void };

export function Onboarding({ initial, onSaved, onCancel }: Props) {
  const { repo } = useApp();
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [adult, setAdult] = useState(!!initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [year, setYear] = useState(initial ? String(initial.birthYear) : '');
  const [height, setHeight] = useState(initial ? String(initial.heightCm) : '');
  const [units, setUnits] = useState<Units>(initial?.units ?? 'kg');
  const [weight, setWeight] = useState(initial ? String(showWeight(initial.weightKg, initial.units)) : '');
  const [goal, setGoal] = useState<Goal | null>(initial?.goal ?? null);
  const [experience, setExperience] = useState<Experience | null>(initial?.experience ?? null);
  const [screening, setScreening] = useState<ScreeningAnswers>({}); // always asked again: health changes
  const [injuries, setInjuries] = useState<BodyArea[]>(initial?.injuries ?? []);
  const [equipment, setEquipment] = useState<Equipment[]>(initial?.equipment ?? []);
  const [freeDays, setFreeDays] = useState<FreeDay[]>(initial?.freeDays ?? []);
  const [work, setWork] = useState<[string, string]>([initial?.workStart ?? '09:00', initial?.workEnd ?? '18:00']);
  const [gymTime, setGymTime] = useState(initial?.gymTime ?? '18:30');
  const [remind, setRemind] = useState(false);
  const [coachStyle, setCoachStyle] = useState<CoachStyle>(initial?.coachStyle ?? 'friendly');

  const step = STEPS[at], thisYear = new Date().getFullYear();
  const h = parseNumber(height), w = parseNumber(weight), kg = w === null ? null : toKg(w, units), birthYear = parseNumber(year);

  const check = (): string | null => {
    if (step === 'start' && !adult) return 'You need to be 18 or older to use this app.';
    if (step === 'you') {
      if (!name.trim()) return 'Please add your name.';
      if (birthYear === null || !oldEnough(birthYear, thisYear, adult)) return 'Please check your birth year. You need to be 18 or older.';
      if (h === null || h < 100 || h > 250) return 'Please enter your height in centimetres, for example 172.';
      if (kg === null || kg < 30 || kg > 350) return `Please check your weight in ${units}.`;
    }
    if (step === 'goal' && (!goal || !experience)) return 'Please choose a goal and your experience.';
    if (step === 'health' && SCREENING.some((q) => screening[q.id] === undefined)) return 'Please answer every question, so your plan is safe.';
    if (step === 'days' && !freeDays.length) return 'Choose at least one day. Even 5 minutes at your desk counts.';
    return null;
  };

  const next = async () => {
    const wrong = check();
    setProblem(wrong);
    if (wrong || saving) return;
    if (at < STEPS.length - 1) return setAt(at + 1);
    setSaving(true);
    try {
      await repo.saveAnswers({ name: name.trim(), birthYear: birthYear!, heightCm: h!, weightKg: kg!, units, goal: goal!, experience: experience!, coachStyle, workStart: work[0], workEnd: work[1], gymTime, screening, injuries, equipment, freeDays }, today());
      if (remind) await repo.setReminders(true);
      await onSaved();
    } catch (e) {
      setProblem(`Your answers could not be saved. ${e instanceof Error ? e.message : ''}`);
      setSaving(false);
    }
  };
  const back = () => { setProblem(null); if (at > 0) setAt(at - 1); else onCancel?.(); };
  const shiftWork = (i: number, by: number) => setWork(([start, end]) => (i ? [start, moveTime(end, by)] : [moveTime(start, by), end]));
  const setDay = (weekday: number, change: Partial<FreeDay> | null) => setFreeDays((days) => {
    const rest = days.filter((d) => d.weekday !== weekday), old = days.find((d) => d.weekday === weekday);
    return change ? [...rest, { weekday, place: 'gym' as const, minutes: 45, ...old, ...change }] : rest;
  });

  return (
    <Screen key={step} footer={(
      <>
        {problem && <T live bold>{problem}</T>}
        <Button big kind="primary" disabled={saving} title={saving ? 'Making your plan…' : at < STEPS.length - 1 ? 'Next' : initial ? 'Save and update my plan' : 'Make my plan'} onPress={next} />
        {(at > 0 || onCancel) && <Button title={at > 0 ? 'Back' : 'Cancel'} onPress={back} />}
      </>
    )}>
      {at > 0 && <T size="small" dim>Step {at} of {STEPS.length - 1}</T>}

      {step === 'start' && (
        <>
          <Card tone="lime" rings={{ right: 60, top: 90 }}>
          <T size="display">{initial ? 'Update your answers' : `Meet ${app.name}`}</T>
          <T>{initial ? 'I will rebuild the rest of your plan. Workouts you have already done stay as they are.' : 'Your coach for busy work weeks. Answer a few questions and get a weekly gym plan. On days you cannot go, I have short workouts for home and the office.'}</T>
          </Card>
          <Card>
            <T bold>Before you start</T>
            <T>{DISCLAIMER} Stop if you feel pain or unwell.</T>
            <T>Your answers and workouts are stored on this device. Nothing is sent anywhere, unless you later allow AI replies from the coach.</T>
          </Card>
          <Chips label="Age" options={[{ value: 'adult', label: 'I am 18 or older' }]} selected={adult ? ['adult'] : []} onPress={() => setAdult(!adult)} />
        </>
      )}

      {step === 'you' && (
        <>
          <T size="title">About you</T>
          <Field label="First name" value={name} onChange={setName} />
          <Field label="Birth year" value={year} onChange={setYear} numeric maxLength={4} placeholder="1992" />
          <Field label="Height (cm)" value={height} onChange={setHeight} numeric maxLength={5} placeholder="172" />
          <Field label={`Weight (${units})`} value={weight} onChange={setWeight} numeric maxLength={6} />
          <Chips label="Units" options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} selected={[units]} onPress={(u) => { if (kg !== null && u !== units) setWeight(String(Math.round(showWeight(kg, u) * 10) / 10)); setUnits(u); }} />
        </>
      )}

      {step === 'goal' && (
        <>
          <T size="title">What do you want most?</T>
          <Chips label="Goal" options={GOALS} selected={goal ? [goal] : []} onPress={setGoal} />
          <T size="heading">Your experience</T>
          <Chips label="Experience" options={LEVELS} selected={experience ? [experience] : []} onPress={setExperience} />
        </>
      )}

      {step === 'health' && (
        <>
          <T size="title">Quick health check</T>
          <T>Please answer honestly. This decides how hard your plan may be.</T>
          {SCREENING.map((q) => (
            <View key={q.id} style={{ gap: 8 }}>
              <T>{q.text}</T>
              <Chips label={q.text} options={YES_NO} selected={screening[q.id] === undefined ? [] : [screening[q.id] ? 'yes' : 'no']} onPress={(v) => setScreening((all) => ({ ...all, [q.id]: v === 'yes' }))} />
            </View>
          ))}
          {screen(screening) === 'see_doctor' && (
            <Card tone="pink">
              <T bold>Please speak with a doctor before you start training</T>
              <T>Until a doctor clears you, your plan will have only easy mobility. If you have chest pain or trouble breathing now, call your local emergency number.</T>
            </Card>
          )}
        </>
      )}

      {step === 'body' && (
        <>
          <T size="title">Injuries</T>
          <T bold>Any sore or injured areas? I will leave out exercises that load them.</T>
          <Chips label="Injury" options={AREAS} selected={injuries} onPress={(v) => setInjuries((all) => toggle(all, v))} />
          <T dim>Leave this empty if there is nothing to add.</T>
        </>
      )}

      {step === 'days' && (
        <>
          <T size="title">When can you go to the gym?</T>
          <T>Pick the days that really work for you.</T>
          {WEEKDAYS.map((label, weekday) => {
            const day = freeDays.find((d) => d.weekday === weekday), away = !!day && day.place !== 'gym';
            const move = (place: Place) => setDay(weekday, { place, minutes: day && MINUTES[place].includes(day.minutes) ? day.minutes : MINUTES[place][1] });
            return (
              <View key={label} style={{ gap: 8 }}>
                <Chips label="Free day" options={[{ value: weekday, label }]} selected={day ? [weekday] : []} onPress={() => setDay(weekday, day ? null : {})} />
                {day && <Chips label={`${label} time`} options={MINUTES[day.place].map((m) => ({ value: m, label: `${m} min` }))} selected={[day.minutes]} onPress={(minutes) => setDay(weekday, { minutes })} />}
                {day && <Chips label={label} options={[{ value: 'away', label: 'Not at the gym this day' }]} selected={away ? ['away'] : []} onPress={() => move(away ? 'gym' : 'home')} />}
                {away && <Chips label={`${label} place`} options={AWAY} selected={[day.place]} onPress={move} />}
              </View>
            );
          })}
          {freeDays.some((d) => d.place !== 'gym') && (
            <>
              <T bold>What do you have at home or at work?</T>
              <Chips label="Equipment" options={KIT} selected={equipment} onPress={(v) => setEquipment((all) => toggle(all, v))} />
            </>
          )}
        </>
      )}

      {step === 'time' && (
        <>
          <T size="title">When do you usually go to the gym?</T>
          <GymTime time={gymTime} onChange={setGymTime} />
          <T dim>I ask only once. After 3 workouts on the same weekday, I use the time you really start.</T>
          {!initial && <T size="heading">Remind me</T>}
          {!initial && <RemindMe on={remind} onChange={async (on) => { setProblem(null); const ok = !on || await askPermission(); setRemind(on && ok); if (!ok) setProblem(REFUSED); }} />}
        </>
      )}

      {step === 'coach' && (
        <>
          <T size="title">Work and coach style</T>
          {(['Work starts', 'Work ends'] as const).map((label, i) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flex: 1 }}><T bold>{label}</T><T size="heading">{work[i]}</T></View>
              <Button title="Earlier" onPress={() => shiftWork(i, -30)} />
              <Button title="Later" onPress={() => shiftWork(i, 30)} />
            </View>
          ))}
          <T bold>How should I talk to you?</T>
          <Chips label="Coach style" options={STYLES} selected={[coachStyle]} onPress={setCoachStyle} />
        </>
      )}
    </Screen>
  );
}
