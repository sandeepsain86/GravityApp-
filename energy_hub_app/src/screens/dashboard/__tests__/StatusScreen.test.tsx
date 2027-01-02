import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { StatusScreen } from '../StatusScreen';

const mockGetApplicationStatus = jest.fn<
  (...args: unknown[]) => Promise<{ data: { status?: string; message?: string; reason?: string } }>
>();
const mockGetRegistration = jest.fn<
  (...args: unknown[]) => Promise<{ data: Record<string, unknown> }>
>();
const mockLogout = jest.fn<() => Promise<void>>();

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({}),
}));

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ user: null, logout: mockLogout }),
}));

jest.mock('../../../providers/RegistrationProvider', () => ({
  useRegistration: () => ({
    clearDraft: jest.fn(() => Promise.resolve()),
  }),
}));

jest.mock('../../../services/api', () => ({
  apiService: {
    getApplicationStatus: (...args: unknown[]) => mockGetApplicationStatus(...args),
    getRegistration: (...args: unknown[]) => mockGetRegistration(...args),
  },
}));

jest.mock('../../../components/AppHeader', () => {
  const ReactModule = require('react');
  const { Text: NativeText } = require('react-native');
  return {
    AppHeader: ({ title }: { title: string }) => ReactModule.createElement(NativeText, null, title),
  };
});

jest.mock('../../../components/ApplicationStatusCard', () => {
  const ReactModule = require('react');
  const { Text: NativeText } = require('react-native');
  return {
    ApplicationStatusCard: ({ status }: { status: string }) => (
      ReactModule.createElement(NativeText, null, status)
    ),
  };
});

jest.mock('../../../components/AppButton', () => {
  const ReactModule = require('react');
  const { Text: NativeText, TouchableOpacity: Touchable } = require('react-native');
  return {
    AppButton: ({ title, onPress }: { title: string; onPress: () => void }) => (
      ReactModule.createElement(
        Touchable,
        { accessibilityRole: 'button', onPress },
        ReactModule.createElement(NativeText, null, title),
      )
    ),
  };
});

jest.mock('../../../components/LoadingOverlay', () => ({
  LoadingOverlay: () => null,
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactModule = require('react');
  const { View: NativeView } = require('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) => (
      ReactModule.createElement(NativeView, null, children)
    ),
  };
});

describe('StatusScreen approval polling', () => {
  let screen: ReturnType<typeof render> | null = null;
  const navigation = { navigate: jest.fn(), replace: jest.fn() };
  const route = {
    params: {
      registrationId: 'registration-1',
      status: 'under_review',
      message: 'Your application is being reviewed.',
      partnerName: 'Test Partner',
    },
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockGetApplicationStatus.mockResolvedValue({
      data: { status: 'under_review', message: 'Your application is being reviewed.' },
    });
    mockGetRegistration.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    if (screen) screen.unmount();
    screen = null;
    jest.useRealTimers();
  });

  it('polls every 30 seconds and opens Home automatically when approved', async () => {
    mockGetApplicationStatus
      .mockResolvedValueOnce({
        data: { status: 'under_review', message: 'Your application is being reviewed.' },
      })
      .mockResolvedValueOnce({
        data: { status: 'approved', message: 'Your application is approved.' },
      });

    screen = render(<StatusScreen route={route} navigation={navigation} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(1);
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(screen?.getByText(/40 to 48 hours/)).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(29_999);
    });
    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(2);
    expect(navigation.replace).toHaveBeenCalledWith('Home');
    expect(screen?.getByText('approved')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(2);
  });

  it('runs a manual refresh after an in-flight status request finishes', async () => {
    let finishInitialRequest: ((value: { data: { status: string } }) => void) | undefined;
    mockGetApplicationStatus.mockImplementationOnce(() => new Promise((resolve) => {
      finishInitialRequest = resolve;
    }));

    screen = render(<StatusScreen route={route} navigation={navigation} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.press(screen!.getByText('Refreshing status…'));
    });
    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishInitialRequest?.({ data: { status: 'under_review' } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockGetApplicationStatus).toHaveBeenCalledTimes(2);
  });

  it('shows a refresh error and clears it after a successful manual retry', async () => {
    mockGetApplicationStatus
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({ data: { status: 'under_review' } });

    screen = render(<StatusScreen route={route} navigation={navigation} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen?.getByText('Network unavailable')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen!.getByText('Refresh status'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen?.queryByText('Network unavailable')).toBeNull();
  });
});
