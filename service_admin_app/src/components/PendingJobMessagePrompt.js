import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { notificationApi } from '../api/resources';
import messaging from '@react-native-firebase/messaging';
import { initializePush } from '../push';

export function PendingJobMessagePrompt() {
  const navigation = useNavigation();
  const initialized = useRef(false);
  const seen = useRef(new Set());
  const alerted = useRef(new Set());
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    let unsubscribePush;
    void initializePush((token) => notificationApi.registerPushToken(token)).then((unsubscribe) => {
      unsubscribePush = unsubscribe;
    }).catch((error) => console.error('Customer push setup failed:', error));
    const openChat = (remote) => {
      const data = remote && remote.data;
      if (data?.type !== 'job_message' || !data.requestId) return;
      navigation.navigate('Jobs', {
        screen: 'JobTracking',
        params: { jobId: `qs:${data.requestId}`, openChat: true },
      });
    };
    const unsubscribeOpened = messaging().onNotificationOpenedApp(openChat);
    void messaging().getInitialNotification().then((remote) => {
      if (remote) openChat(remote);
    });
    return () => {
      unsubscribeOpened();
      unsubscribePush?.();
    };
  }, [navigation]);

  const check = useCallback(async () => {
    try {
      const result = await notificationApi.list();
      setNotifications(result.notifications || []);
    } catch (_error) {
      // The notifications screen has its own retry path.
    }
  }, []);

  useFocusEffect(useCallback(() => {
    check();
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, [check]));

  useEffect(() => {
    const items = notifications.filter((item) => item.action === 'customer.job_message.new');
    if (!initialized.current) {
      items.forEach((item) => seen.current.add(String(item.id)));
      initialized.current = true;
      return;
    }
    const latest = items.find((item) => !seen.current.has(String(item.id)));
    if (!latest || alerted.current.has(String(latest.id))) return;
    seen.current.add(String(latest.id));
    alerted.current.add(String(latest.id));
    const requestId = latest.requestId || latest.entityId;
    Alert.alert(
      'New partner message',
      latest.message || 'Your partner sent a new job message.',
      [
        { text: 'Later', style: 'cancel' },
        {
          text: 'Open chat',
          onPress: () => {
            if (!requestId) return;
            navigation.navigate('Jobs', {
              screen: 'JobTracking',
              params: { jobId: `qs:${requestId}`, openChat: true },
            });
          },
        },
      ],
    );
  }, [navigation, notifications]);

  return null;
}
