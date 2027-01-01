import AsyncStorage from '@react-native-async-storage/async-storage';
import { io } from 'socket.io-client';
import { createChatSystem } from '../../../shared/chat/chatSystem';
import { chatApi } from '../api/resources';
import notifee from '@notifee/react-native';

const system = createChatSystem({
  storage: AsyncStorage,
  socketFactory: (token) => io(chatApi.baseUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
  }),
  api: {
    send: (type, chatId, body, clientMsgId) =>
      chatApi.send(type, chatId, body, clientMsgId),
  },
});

export const chatSystem = system;
chatSystem.onGlobal(() => {
  notifee.incrementBadgeCount(1).catch(() => {});
});
