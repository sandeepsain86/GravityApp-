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
  });
  return () => {
    unsubscribeToken();
    unsubscribeMessage();
  };
}
