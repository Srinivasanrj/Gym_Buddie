/* eslint import/namespace: off -- the rule cannot read this package's compiled enums; TypeScript checks these names. */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Reminders are made on the phone itself. No push service and no server are involved.
export const canRemind = true;
const CHANNEL = 'reminders';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });

const granted = (p: Notifications.NotificationPermissionsStatus) => p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
export async function askPermission(): Promise<boolean> {
  // Android only shows its question once a channel exists.
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Gym time', importance: Notifications.AndroidImportance.DEFAULT });
  return granted(await Notifications.getPermissionsAsync()) || granted(await Notifications.requestPermissionsAsync());
}
export async function schedule(at: number[], title: string, body: string): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!at.length || !granted(await Notifications.getPermissionsAsync())) return;
  for (const date of at) {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { url: '/coach' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
    });
  }
}
// Calls back when a reminder is tapped, also when that tap started the app.
export function onReminderTap(open: () => void): () => void {
  const go = (n: Notifications.Notification) => {
    if (n.request.content.data?.url === '/coach') open();
    Notifications.clearLastNotificationResponse();
  };
  const first = Notifications.getLastNotificationResponse();
  if (first?.notification) go(first.notification);
  const sub = Notifications.addNotificationResponseReceivedListener((r) => go(r.notification));
  return () => sub.remove();
}
