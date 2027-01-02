import messaging from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';
import { Platform } from 'react-native';

export async function initializePush(registerToken: (token: string) => Promise<any>, onForeground?: (remote: any) => void) {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    await messaging().requestPermission();
  }
  await notifee.createChannel({
    id: 'gravityhub-chat',
    name: 'Job chat messages',
    importance: 4,
    sound: 'default',
  });
  const token = await messaging().getToken();
  await registerToken(token);
  const unsubscribeToken = messaging().onTokenRefresh((nextToken) => {
    void registerToken(nextToken);
  });
  const unsubscribeMessage = messaging().onMessage(async (remote) => {
    onForeground?.(remote);
    const data = remote?.data || {};
    const title = remote?.notification?.title
      || (data.type === 'support' ? 'GravityHub support' : data.type === 'job_message' ? 'New job chat message' : 'New job update');
    const body = remote?.notification?.body
      || (typeof data.message === 'string' ? data.message : typeof data.body === 'string' ? data.body : 'Open GravityHub for details');
    await notifee.displayNotification({
      title,
      body,
      data,
      android: { channelId: 'gravityhub-chat', pressAction: { id: 'default' } },
    }).catch(() => undefined);
  });
  return () => {
    unsubscribeToken();
    unsubscribeMessage();
  };
}
