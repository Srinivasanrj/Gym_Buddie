import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { canRemind, onReminderTap, schedule } from '../platform/notify';
import { useUser } from '../state';

let refresh = () => {};
export const refreshReminders = () => refresh();

// Keeps the phone's reminders in step with the plan: starting a workout clears today's. Draws nothing.
export function Reminders() {
  const { repo, user } = useUser(), router = useRouter(), path = usePathname();
  const last = useRef<string | null>(null), queue = useRef(Promise.resolve());
  useEffect(() => {
    if (!canRemind) return;
    refresh = () => {
      queue.current = queue.current.then(async () => {
        const { at, message } = await repo.planReminders(), key = JSON.stringify(at);
        if (key === last.current) return;
        await schedule(at, message?.title ?? '', message?.text ?? '');
        last.current = key;
      }).catch((e) => console.error('Reminders could not be updated', e));
    };
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' || s === 'background') { last.current = null; refresh(); } });
    return () => { sub.remove(); refresh = () => {}; };
  }, [repo, user, path]);
  useEffect(() => onReminderTap(() => {
    void repo.openReminder().catch(console.error).then(() => router.navigate({ pathname: '/coach', params: { opened: String(Date.now()) } }));
  }), [repo, router]);
  return null;
}
