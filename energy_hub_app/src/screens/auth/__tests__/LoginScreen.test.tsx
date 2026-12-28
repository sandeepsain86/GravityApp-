import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { LoginScreen } from '../LoginScreen';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ login: jest.fn() }),
}));

jest.mock('../../../services/api', () => ({
  apiService: { loginRequestOtp: jest.fn() },
}));

jest.mock('../../../config/demoBuild', () => ({ DEMO_MODE_ENABLED: true }));

describe('LoginScreen', () => {
  const renderLogin = (navigation: {
    navigate: jest.Mock;
    canGoBack?: jest.Mock;
    goBack?: jest.Mock;
    replace?: jest.Mock;
  }) => render(
    <UserPreferencesProvider>
      <LoginScreen navigation={navigation} />
    </UserPreferencesProvider>
  );

  it('renders the sign-in form and auth hero', () => {
    const navigation = { navigate: jest.fn() };
    const screen = renderLogin(navigation);
    expect(screen.getByText('Make every field visit count')).toBeTruthy();
    expect(screen.getByText('Send OTP')).toBeTruthy();
    expect(screen.getByText('Secure OTP login · one mobile account')).toBeTruthy();
    expect(screen.getByLabelText('Service Partner, 9000000099')).toBeTruthy();
  });

  it('fills the selected demo mobile number into the sign-in form', () => {
    const navigation = { navigate: jest.fn() };
    const screen = renderLogin(navigation);

    fireEvent.press(screen.getByLabelText('Service Partner, 9000000099'));

    expect(screen.getByDisplayValue('9000000099')).toBeTruthy();
  });

  it('shows register-first when a login number is unregistered', async () => {
    jest.mocked(apiService.loginRequestOtp).mockRejectedValue({
      response: {
        data: {
          message: 'No partner account is registered with this mobile number. Please register first.',
        },
      },
    });
    const navigation = { navigate: jest.fn() };
    const screen = renderLogin(navigation);

    fireEvent.changeText(screen.getByLabelText('Mobile Number'), '9000000099');
    fireEvent.press(screen.getByText('Send OTP'));

    expect(await screen.findByText(/Please register first/)).toBeTruthy();
    expect(navigation.navigate).not.toHaveBeenCalledWith('Otp', expect.anything());
  });

  it('backs to the previous auth screen instead of opening the dashboard', () => {
    const navigation = {
      navigate: jest.fn(),
      canGoBack: jest.fn(() => true),
      goBack: jest.fn(),
      replace: jest.fn(),
    };
    const screen = renderLogin(navigation);

    fireEvent.press(screen.getByLabelText('Go back'));

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});