import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { Modal } from 'react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { RoleBasedDashboard } from '../RoleBasedDashboard';

const mockGetDashboardData = jest.fn<(...args: unknown[]) => Promise<{ data: Record<string, unknown> }>>();
const mockListOpenJobs = jest.fn<(...args: unknown[]) => Promise<{ data: unknown[] }>>();
const mockGetProfile = jest.fn<(...args: unknown[]) => Promise<{ data: Record<string, unknown> }>>();
const mockListNotifications = jest.fn<(...args: unknown[]) => Promise<{ data: unknown[] }>>();

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const ReactRuntime = require('react');
    ReactRuntime.useEffect(callback, [callback]);
  },
}));

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 1, role: 'service_partner', mobile: '9876543210' },
    login: jest.fn(),
    previewRole: null,
  }),
}));

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({
    avatarUri: null,
    appearance: 'light',
    colors: {},
    setAppearance: jest.fn(),
  }),
}));

jest.mock('../../../services/api', () => ({
  apiService: {
    getDashboardData: (...args: unknown[]) => mockGetDashboardData(...args),
    listOpenJobs: (...args: unknown[]) => mockListOpenJobs(...args),
    getProfile: (...args: unknown[]) => mockGetProfile(...args),
    listNotifications: (...args: unknown[]) => mockListNotifications(...args),
  },
}));

jest.mock('../../../components/AppHeader', () => ({
  ProfileAvatarButton: () => null,
}));

jest.mock('../../../navigation/PartnerNavigationBar', () => ({
  PartnerHeaderIcon: () => null,
}));

jest.mock('../SectionHeader', () => ({
  SectionHeader: () => null,
}));

jest.mock('../AvailabilityPopup', () => ({
  AvailabilityPopup: () => null,
}));

jest.mock('../../registration/RegistrationFlowScreen', () => ({
  RegistrationFlowScreen: () => null,
}));

jest.mock('../../marketplace/SpecializationsScreen', () => ({
  SpecializationsScreen: () => null,
}));

jest.mock('../../../services/jobLocation', () => ({
  captureJobLocation: jest.fn(),
  watchPartnerAvailabilityLocation: jest.fn(),
}));

jest.mock('../availabilityPreference', () => ({
  saveManualAvailabilityPreference: jest.fn(),
  shouldAutoEnableAvailability: jest.fn(),
}));

jest.mock('../../../utils/profileCompletion', () => ({
  calculateProfileCompletion: () => ({
    percentage: 0,
    items: [{ id: 'personal', title: 'Personal details', complete: false }],
  }),
  ProfileCompletionItem: () => null,
}));

jest.mock('react-native-vector-icons/Ionicons', () => () => null);

describe('RoleBasedDashboard', () => {
  jest.setTimeout(15000);

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('still loads profile approval state and its reminder when dashboard data fails', async () => {
    mockGetDashboardData.mockRejectedValueOnce({
      response: {
        data: {
          success: false,
          error: {
            code: 'PARTNER_NOT_APPROVED',
            message: 'Your partner application is pending approval.',
          },
        },
      },
    });
    mockListOpenJobs.mockResolvedValueOnce({ data: [] });
    mockGetProfile.mockResolvedValueOnce({
      data: {
        registrationId: 'reg-1',
        registrationStatus: 'draft',
        status: 'pending',
        role: 'service_partner',
        specializationStatus: 'unsubmitted',
      },
    });
    mockListNotifications.mockResolvedValueOnce({ data: [] });

    const screen = render(
      <RoleBasedDashboard
        navigation={{
          navigate: jest.fn(),
          replace: jest.fn(),
          setParams: jest.fn(),
        }}
      />,
    );

    expect(await screen.findByText(/Finish the required sections to unlock partner jobs/)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('Dashboard could not be refreshed')).toBeTruthy();
      expect(screen.getByText('Your partner application is pending approval. Tap to try again.')).toBeTruthy();
      expect(screen.UNSAFE_root.findAllByType(Modal).some((modal) => modal.props.visible)).toBe(true);
    });
  });
});
