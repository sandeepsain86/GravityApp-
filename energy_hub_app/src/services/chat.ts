import AsyncStorage from '@react-native-async-storage/async-storage';
import { io } from 'socket.io-client';
import { createChatSystem } from '../../../shared/chat/chatSystem';
import notifee from '@notifee/react-native';
import { apiService } from './api';

const system = createChatSystem({
  storage: AsyncStorage,
  socketFactory: (token: string) => io(apiService.baseUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
  }),
  api: {
    send: (type: string, chatId: string, body: string, clientMsgId: string) =>
      apiService.sendChatMessage(type, chatId, body, clientMsgId),
  },
});

export const chatSystem = system;
chatSystem.onGlobal(() => {
  notifee.incrementBadgeCount(1).catch(() => undefined);
});
