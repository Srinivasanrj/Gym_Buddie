import { LIMITS } from '@coachmate/config';
import { shiftTime } from '@coachmate/rules';
import { View } from 'react-native';
import { canRemind } from '../platform/notify';
import { Button, Chips, T } from '../ui/components';

const USUAL = [{ value: '07:00', label: 'Morning' }, { value: '12:30', label: 'Midday' }, { value: '18:30', label: 'Evening' }] as const;

export function GymTime({ time, onChange }: { time: string; onChange: (time: string) => void }) {
  return (
    <View style={{ gap: 10 }}>
      <Chips label="Gym time" options={USUAL} selected={USUAL.filter((u) => u.value === time).map((u) => u.value)} onPress={onChange} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="Earlier" label="Gym time: earlier" onPress={() => onChange(shiftTime(time, -15))} /></View>
        <T size="title" live>{time}</T>
        <View style={{ flex: 1 }}><Button title="Later" label="Gym time: later" onPress={() => onChange(shiftTime(time, 15))} /></View>
      </View>
    </View>
  );
}
const ON_OFF = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] as const;
export const REFUSED = 'Notifications are turned off for this app. You can allow them in your phone settings.';
export function RemindMe({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  if (!canRemind) return <T dim>Reminders work in the phone app. A browser cannot send them once this page is closed.</T>;
  return (
    <View style={{ gap: 10 }}>
      <T>If you have not started {LIMITS.routine.lateMinutes} minutes after your usual time, I ask if you are coming. At most {LIMITS.reminders.maxPerDay} a day. This needs permission to send notifications.</T>
      <Chips columns={2} label="Reminders" options={ON_OFF} selected={[on ? 'on' : 'off']} onPress={(v) => onChange(v === 'on')} />
    </View>
  );
}
