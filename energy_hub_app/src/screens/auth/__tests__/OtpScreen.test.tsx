import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { OtpScreen } from '../OtpScreen';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({ colors: {} }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const mockLogin = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockVerifyOtp = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockSaveDraft = jest.fn<(...args: unknown[]) => Promise<void>>();
let mockRegistrationDraft: {
  registrationId: string;
  mobile: string;
  email: string;
  currentStep: number;
  partnerRole: 'service_partner';
} | null = null;

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ login: mockLogin }),
}));

jest.mock('../../../providers/RegistrationProvider', () => ({
  getRegistrationSection: (step: number, partnerRole?: string) => {
    if (step <= 1) return 'personal';
    if (step === 2) return 'professional';
    if (step === 3) return 'documents';
    if (step === 4 && (partnerRole === 'service_partner' || partnerRole === 'repairing_partner')) return 'serviceArea';
    return 'review';
  },
  useRegistration: () => ({
    draft: mockRegistrationDraft,
    saveDraft: mockSaveDraft,
  }),
}));

jest.mock('../../../services/api', () => ({
  apiService: {
    verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args),
    loginRequestOtp: jest.fn(),
  },
}));

jest.mock('../../../config/demoBuild', () => ({ DEMO_MODE_ENABLED: false }));

describe('OtpScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockSaveDraft.mockResolvedValue(undefined);
    mockRegistrationDraft = null;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows and fills a server-provided development OTP with a testing-only label', async () => {
    mockVerifyOtp.mockClear().mockResolvedValue({ success: false, message: 'OTP verification failed' });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login', devOtp: '482910' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    expect(screen.getByText('Development OTP (Testing Only): 482910 · Tap to fill and verify')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Fill development OTP'));
    expect(screen.getByLabelText('One-time password').props.value).toBe('482910');
    await waitFor(() => expect(mockVerifyOtp).toHaveBeenCalledWith(
      '9000000015',
      '482910',
      'login',
    ), { timeout: 1000 });
  });

  it('does not show a development OTP when the server omits it', () => {
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    expect(screen.queryByText(/Development OTP \(Testing Only\)/)).toBeNull();
  });

  it('auto-verifies a filled development OTP and routes an approved partner to Home', async () => {
    mockLogin.mockClear().mockResolvedValue(undefined);
    mockVerifyOtp.mockClear().mockResolvedValue({
      success: true,
      data: {
        token: 'partner-token',
        refreshToken: 'partner-refresh-token',
        user: {
          id: 12,
          mobile: '9000000015',
          email: 'partner@example.com',
          role: 'service_partner',
          status: 'approved',
        },
        requiresRegistration: false,
      },
    });

    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login', devOtp: '482910' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    fireEvent.press(screen.getByLabelText('Fill development OTP'));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(
      'partner-token',
      expect.objectContaining({ id: 12, role: 'service_partner' }),
      { name: 'Home' },
    ));
    expect(mockVerifyOtp).toHaveBeenCalledWith('9000000015', '482910', 'login');
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('returns an existing draft partner to the dashboard completion flow after login', async () => {
    mockRegistrationDraft = {
      registrationId: 'reg-15',
      mobile: '9000000015',
      email: 'partner@example.com',
      currentStep: 5,
      partnerRole: 'service_partner',
    };
    mockLogin.mockClear().mockResolvedValue(undefined);
    mockVerifyOtp.mockClear().mockResolvedValue({
      success: true,
      data: {
        token: 'draft-token',
        refreshToken: 'draft-refresh-token',
        registrationId: 'reg-15',
        requiresRegistration: true,
        user: {
          id: 15,
          mobile: '9000000015',
          email: 'partner@example.com',
          role: 'service_partner',
          status: 'pending',
        },
      },
    });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login', devOtp: '482910' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    fireEvent.press(screen.getByLabelText('Fill development OTP'));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(
      'draft-token',
      expect.objectContaining({ id: 15, role: 'service_partner' }),
      { name: 'Home' },
    ));
    expect(mockSaveDraft).toHaveBeenCalledWith(expect.objectContaining({ currentStep: 5 }));
  });

  it('routes an application under review to the dashboard approval popup', async () => {
    mockLogin.mockClear().mockResolvedValue(undefined);
    mockVerifyOtp.mockClear().mockResolvedValue({
      success: true,
      data: {
        token: 'pending-token',
        refreshToken: 'pending-refresh-token',
        registrationId: 'reg-18',
        requiresRegistration: false,
        user: {
          id: 18,
          mobile: '9000000015',
          email: 'partner@example.com',
          role: 'service_partner',
          status: 'under_review',
        },
      },
    });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login', devOtp: '482910' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    fireEvent.press(screen.getByLabelText('Fill development OTP'));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(
      'pending-token',
      expect.objectContaining({ id: 18, role: 'service_partner' }),
      { name: 'Home', params: { approvalPending: true } },
    ));
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('explains when a stale server response has no approved role to select', async () => {
    mockLogin.mockClear();
    mockVerifyOtp.mockClear().mockResolvedValue({
      success: true,
      data: {
        requiresRoleSelection: true,
        roleSelectionToken: 'role-token',
        availableRoles: [],
      },
    });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login', devOtp: '482910' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    fireEvent.press(screen.getByLabelText('Fill development OTP'));

    await waitFor(() => expect(
      screen.getByText('No approved partner role is available for this number yet. Please check your application status.')
    ).toBeTruthy());
    expect(mockLogin).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('routes a provisioned administrator to dispatcher scheduling', async () => {
    mockLogin.mockResolvedValue(undefined);
    mockVerifyOtp.mockResolvedValue({
      success: true,
      data: {
        token: 'admin-token',
        refreshToken: 'admin-refresh-token',
        user: {
          id: 8,
          mobile: '9000000015',
          email: 'admin@example.com',
          role: 'admin',
          status: 'approved',
        },
        requiresRegistration: false,
      },
    });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    fireEvent.changeText(screen.getByLabelText('One-time password'), '123456');
    fireEvent.press(screen.getByText('Verify & Continue'));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(
      'admin-token',
      expect.objectContaining({ id: 8, role: 'admin' }),
      { name: 'AdminSchedule' },
    ));
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('clears the exhausted OTP and shows the server attempt-limit message', async () => {
    mockVerifyOtp.mockRejectedValue({
      response: { data: { message: 'Too many incorrect attempts. Request a new OTP.' } },
    });
    const navigation = { replace: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <OtpScreen
          route={{ params: { mobile: '9000000015', purpose: 'login', devOtp: '482910' } }}
          navigation={navigation}
        />
      </UserPreferencesProvider>
    );

    fireEvent.press(screen.getByLabelText('Fill development OTP'));
    fireEvent.press(screen.getByText('Verify & Continue'));

    await waitFor(() => {
      expect(screen.getByText('Too many incorrect attempts. Request a new OTP.')).toBeTruthy();
      expect(screen.getByLabelText('One-time password').props.value).toBe('');
    });
  });
});
