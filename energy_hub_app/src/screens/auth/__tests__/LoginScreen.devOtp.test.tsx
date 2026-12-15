import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { LoginScreen } from '../LoginScreen';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({ colors: {} }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const mockLoginRequestOtp = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ login: jest.fn() }),
}));

jest.mock('../../../services/api', () => ({
  apiService: {
    loginRequestOtp: (...args: unknown[]) => mockLoginRequestOtp(...args),
  },
}));

jest.mock('../../../config/demoBuild', () => ({ DEMO_MODE_ENABLED: false }));

describe('LoginScreen development OTP', () => {
  it('passes the server-provided OTP to verification on a non-demo build', async () => {
    mockLoginRequestOtp.mockResolvedValue({
      success: true,
      data: { devOtp: '482910' },
    });
    const navigation = { navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <LoginScreen navigation={navigation} />
      </UserPreferencesProvider>
    );

    fireEvent.changeText(screen.getByLabelText('Mobile Number'), '9000000015');
    fireEvent.press(screen.getByText('Send OTP'));

    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(navigation.navigate).toHaveBeenCalledWith('Otp', {
      mobile: '9000000015',
      purpose: 'login',
      devOtp: '482910',
    });
  });
});
