import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

try {
  if (Platform.OS !== 'web') {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }
} catch {
  // gracefully skip on unsupported web/expo runtimes
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export async function sendTestReminder(title: string, body: string, route = 'home'): Promise<boolean> {
  if (Platform.OS === 'web') {
    return true;
  }
  try {
    const ok = await requestNotificationPermission();
    if (!ok) return false;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { route } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 2 },
    });
    return true;
  } catch {
    return false;
  }
}
