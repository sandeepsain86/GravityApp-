import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { ChatScreen } from '../ChatScreen';
import { apiService } from '../../../services/api';
import { chatSystem } from '../../../services/chat';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const { useEffect } = require('react');
    useEffect(callback, [callback]);
  },
}));

jest.mock('../../../services/api', () => ({
  apiService: {
    openJobChat: jest.fn(),
    listChat: jest.fn(),
    getToken: jest.fn(),
  },
}));

jest.mock('../../../services/chat', () => ({
  chatSystem: {
    setActiveChat: jest.fn(),
    connect: jest.fn(),
    listen: jest.fn(() => jest.fn()),
  },
}));

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({
    colors: { background: '#ffffff', secondaryText: '#667085', error: '#d92d20' },
  }),
}));

jest.mock('../../../components/AppHeader', () => ({
  AppHeader: () => null,
  goBackOrHome: jest.fn(),
}));

jest.mock('../../../components/AppButton', () => ({
  AppButton: () => null,
}));

describe('ChatScreen message status indicators', () => {
  it('renders real delivery and read ticks, with the read tick in blue', async () => {
    jest.mocked(apiService.openJobChat).mockResolvedValue({
      data: { chatId: 'chat-1', status: 'open' },
    } as never);
    jest.mocked(apiService.listChat).mockResolvedValue({
      data: {
        messages: [
          { clientMsgId: 'sent-1', body: 'Sent', status: 'sent', mine: true },
          { clientMsgId: 'delivered-1', body: 'Delivered', status: 'delivered', mine: true },
          { clientMsgId: 'read-1', body: 'Read', status: 'read', mine: true },
          { clientMsgId: 'incoming-1', body: 'Incoming', status: 'sent', mine: false },
        ],
      },
    } as never);
    jest.mocked(apiService.getToken).mockResolvedValue('token');
    jest.mocked(chatSystem.connect).mockResolvedValue(undefined as never);

    const screen = render(
      <ChatScreen
        route={{ params: { type: 'job', jobId: 'job-1' } }}
        navigation={{ goBack: jest.fn(), navigate: jest.fn() }}
      />,
    );

    const readStatus = await screen.findByLabelText('Message status: read');
    const deliveredStatus = await screen.findByLabelText('Message status: delivered');
    const sentStatus = await screen.findByLabelText('Message status: sent');
    await waitFor(() => expect(screen.getByText('Incoming')).toBeTruthy());

    expect(readStatus.findByType(Ionicons).props).toMatchObject({
      name: 'checkmark-done',
      color: '#1976D2',
    });
    expect(deliveredStatus.findByType(Ionicons).props.name).toBe('checkmark-done');
    expect(sentStatus.findByType(Ionicons).props.name).toBe('checkmark');
    expect(screen.queryByLabelText('Message status: not sent')).toBeNull();
  });
});
