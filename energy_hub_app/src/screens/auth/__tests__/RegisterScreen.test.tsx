import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { RegisterScreen } from '../RegisterScreen';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { isValidIndianMobile, normalizeIndianMobileInput } from '../../../components/PhoneNumberInput';

const mockLogin = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockRegisterStart = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockVerifyOtp = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockSaveDraft = jest.fn<(...args: unknown[]) => Promise<void>>();

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ login: mockLogin }),
}));

jest.mock('../../../providers/RegistrationProvider', () => ({
  useRegistration: () => ({
    draft: null,
    saveDraft: mockSaveDraft,
  }),
}));

jest.mock('../../../services/api', () => ({
  apiService: {
    registerStart: (...args: unknown[]) => mockRegisterStart(...args),
    verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args),
  },
}));

jest.mock('../../../config/demoBuild', () => ({ DEMO_MODE_ENABLED: false }));

describe('RegisterScreen', () => {
  it('accepts valid 10-digit Indian mobile numbers and normalizes common prefixes', () => {
    expect(isValidIndianMobile('6377595936')).toBe(true);
    expect(normalizeIndianMobileInput('+91 63775 95936')).toBe('6377595936');
    expect(normalizeIndianMobileInput('06377595936')).toBe('6377595936');
    expect(isValidIndianMobile('5377595936')).toBe(false);
  });

  it('does not silently truncate overlong or foreign-prefixed input into a valid Indian number', () => {
    expect(normalizeIndianMobileInput('+91 63775 95936 1')).toBe('9163775959361');
    expect(isValidIndianMobile('+91 63775 95936 1')).toBe(false);
    expect(normalizeIndianMobileInput('+1 63775 95936')).toBe('16377595936');
    expect(isValidIndianMobile('+1 63775 95936')).toBe(false);
  });

  it('hands registration navigation to the authenticated root after OTP verification', async () => {
    mockLogin.mockResolvedValue(undefined);
    mockRegisterStart.mockResolvedValue({
      success: true,
      data: { id: 6, devOtp: '123456' },
    });
    mockVerifyOtp.mockResolvedValue({
      success: true,
      data: {
        token: 'partner-token',
        refreshToken: 'partner-refresh-token',
        user: {
          id: '12',
          mobile: '6377595936',
          email: 'partner@example.com',
          role: 'service_partner',
          status: 'pending',
        },
        registrationId: 6,
        requiresRegistration: true,
      },
    });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <RegisterScreen route={{ params: {} }} navigation={navigation} />
      </UserPreferencesProvider>
    );

    expect(screen.getByText('Service Partner')).toBeTruthy();
    expect(screen.queryByText('Repairing Partner')).toBeNull();
    expect(screen.queryByText('Panel Maker')).toBeNull();
    expect(screen.queryByText('Supplier')).toBeNull();
    expect(screen.getByLabelText('Mobile Number').props.placeholder).toBe('e.g. 9876543210');
    expect(screen.queryByLabelText('Email Address')).toBeNull();

    fireEvent.changeText(screen.getByLabelText('Mobile Number'), '+91 63775 95936');
    fireEvent.press(screen.getByText('Verify mobile & continue'));

    await waitFor(() => expect(screen.getByLabelText('Fill development OTP')).toBeTruthy());
    expect(screen.getByText('Development OTP (Testing Only): 123456 · Tap to fill')).toBeTruthy();
    expect(mockRegisterStart).toHaveBeenCalledWith('6377595936', 'service_partner');
    fireEvent.press(screen.getByLabelText('Fill development OTP'));
    expect(screen.getByLabelText('One-time password').props.value).toBe('123456');
    fireEvent.press(screen.getByText('Verify & Continue'));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(
      'partner-token',
      expect.objectContaining({ id: '12', role: 'service_partner' }),
      {
        name: 'PersonalInfo',
        params: {
          registrationId: '6',
          mobile: '6377595936',
          partnerRole: 'service_partner',
          resumeFromProfile: true,
        },
      },
    ));
    expect(navigation.replace).not.toHaveBeenCalled();
  }, 20000);
});
