import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RootNavigator } from '../RootNavigator';

jest.mock('@react-native-firebase/messaging', () => ({
  __esModule: true,
  default: () => ({
    onNotificationOpenedApp: jest.fn(() => jest.fn()),
    getInitialNotification: jest.fn(() => Promise.resolve(null)),
  }),
}));

jest.mock('../../services/push', () => ({
  initializePush: jest.fn(() => Promise.resolve(jest.fn())),
}));
jest.mock('../../services/chat', () => ({
  chatSystem: {
    connect: jest.fn(),
    setAppState: jest.fn(),
  },
}));
import { UserPreferencesProvider } from '../../providers/UserPreferencesProvider';
import { apiService } from '../../services/api';

const mockSetAvatarUri = jest.fn((_uri: string | null): Promise<unknown> => Promise.resolve());
jest.mock('../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({
    appearance: 'light',
    colors: require('../../components/theme').createThemeColors('light', 'ocean'),
    setAvatarUri: mockSetAvatarUri,
  }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const mockAuthState = {
  isLoading: true,
  isAuthenticated: false,
  user: null as any,
  previewRole: null as any,
  postLoginRoute: null as any,
  setPreviewRole: jest.fn(),
  clearPostLoginRoute: jest.fn(() => {
    mockAuthState.postLoginRoute = null;
  }),
  logout: jest.fn(),
};
const mockRegistrationState = { draft: null as any };

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('../../services/api', () => ({
  apiService: {
    initialize: jest.fn(),
    getDashboardData: () => Promise.resolve({ data: { stats: {}, activeJobs: [], profile: {} } }),
    listOpenJobs: () => Promise.resolve({ data: [] }),
    listNotifications: () => Promise.resolve({ data: [
      { id: 'notice-1', title: 'New matched request', body: 'A new service request is ready.', isRead: false },
      { id: 'notice-2', title: 'Old update', body: 'This update has been read.', isRead: true },
    ] }),
    markNotificationRead: () => Promise.resolve({ data: { success: true } }),
    listProducts: () => Promise.resolve({ data: [] }),
    listMyProducts: () => Promise.resolve({ data: [] }),
    listAdminSchedule: () => Promise.resolve({ data: [
      {
        id: 31,
        referenceId: 'DEMO-ADMIN-001',
        title: 'VFD inspection',
        jobType: 'service',
        status: 'accepted',
        siteArea: 'Jaipur',
        assignedPartnerBusinessName: 'Test Services',
        scheduledAt: null,
      },
    ] }),
    setJobSchedule: jest.fn(() => Promise.resolve({ data: { scheduledAt: '2026-10-28T04:30:00.000Z' } })),
    listExpertiseReviews: () => Promise.resolve({ data: [] }),
    listMyJobs: () => Promise.resolve({ data: [
      {
        id: 21,
        referenceId: 'DEMO-SVC-2026-001',
        title: 'VFD Wiring — Compressor Room',
        equipment: 'VFD Drive',
        customerName: 'Anita Sharma',
        customerCompany: 'Rajasthan Motors',
        siteArea: 'Vishwakarma Industrial Area',
        status: 'in_progress',
        stage: 'checked_in',
        basePay: 1400,
        startedAt: '2026-10-27T10:30:00+05:30',
        estimatedDurationHours: 3,
        repairCenterRecommended: true,
      },
      { id: 22, status: 'completed' },
      { id: 23, status: 'completed' },
      { id: 24, status: 'completed' },
    ] }),
    listEarnings: () => Promise.resolve({ data: [{
      id: 51,
      jobId: 5,
      source: 'service',
      status: 'pending',
      netAmount: 1850,
      createdAt: new Date().toISOString(),
    }] }),
    getEarningsSummary: () => Promise.resolve({
      data: { totalNet: 1850, pendingAmount: 1850, counts: { total: 1 } },
    }),
    getProfile: jest.fn(() => Promise.resolve({
      data: {
        role: 'service_partner',
        fullName: 'Test Partner',
        isOnline: false,
        isBusy: false,
        jobsCompleted: 3,
        rating: 4.8,
        roleAccounts: [{ role: 'service_partner', status: 'approved', userId: 1 }],
      },
    })),
    getDocumentChecklist: () => Promise.resolve({ data: [] }),
    getRegistration: () => Promise.resolve({ data: {} }),
    setOnlineStatus: () => Promise.resolve({ data: { isOnline: true, isBusy: false } }),
    updatePartnerMatchingLocation: () => Promise.resolve({ data: {} }),
  },
}));

jest.mock('../../providers/AuthProvider', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('../../providers/RegistrationProvider', () => ({
  getRegistrationSection: (step: number, partnerRole?: string) => {
    if (step <= 1) return 'personal';
    if (step === 2) return 'professional';
    if (step === 3) return 'documents';
    if (step === 4 && (partnerRole === 'service_partner' || partnerRole === 'repairing_partner')) return 'serviceArea';
    return 'review';
  },
  RegistrationProvider: ({ children }: { children: React.ReactNode }) => children,
  useRegistration: () => ({
    draft: mockRegistrationState.draft,
    isReady: true,
    saveDraft: () => Promise.resolve(),
    loadDraft: () => Promise.resolve(null),
    clearDraft: () => Promise.resolve(),
  }),
}));

describe('RootNavigator', () => {
  beforeEach(() => {
    mockRegistrationState.draft = null;
    mockSetAvatarUri.mockReset();
    mockSetAvatarUri.mockResolvedValue(undefined);
    jest.mocked(apiService.getProfile).mockReset();
    jest.mocked(apiService.getProfile).mockResolvedValue({
      data: {
        role: 'service_partner',
        fullName: 'Test Partner',
        isOnline: false,
        isBusy: false,
        jobsCompleted: 3,
        rating: 4.8,
        roleAccounts: [{ role: 'service_partner', status: 'approved', userId: 1 }],
      },
    });
  });

  const renderNavigator = () => render(
    <UserPreferencesProvider>
      <RootNavigator />
    </UserPreferencesProvider>
  );

  it('renders the splash route while restoring a session', () => {
    mockAuthState.isLoading = true;
    mockAuthState.isAuthenticated = false;
    mockAuthState.user = null;
    const screen = renderNavigator();
    expect(screen.getByLabelText('Loading EnergyHub')).toBeTruthy();
    expect(screen.getByLabelText('Gravity Hub logo')).toBeTruthy();
    expect(screen.queryByText('EH')).toBeNull();
  });

  it('shows the real logo instead of the EH placeholder on the welcome screen', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = false;
    mockAuthState.user = null;
    const screen = renderNavigator();

    expect(await screen.findByLabelText('Gravity Hub logo')).toBeTruthy();
    expect(screen.queryByText('EH')).toBeNull();
  });

  it('mounts authenticated marketplace routes for a restored session', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    mockAuthState.postLoginRoute = null;
    const screen = renderNavigator();
    await waitFor(() => expect(screen.getByLabelText('Home')).toBeTruthy());
    expect(screen.getByText('Good day,')).toBeTruthy();
    expect(screen.getByLabelText('New Jobs')).toBeTruthy();
    expect(screen.getByLabelText('Active')).toBeTruthy();
    expect(screen.getByLabelText('Earnings')).toBeTruthy();
    expect(screen.queryByLabelText('Schedule')).toBeNull();
    expect(screen.getByLabelText('Profile')).toBeTruthy();
    expect(screen.getByText('Service work overview')).toBeTruthy();
  });

  it('opens the pending post-login route after authentication changes the screen set', async () => {
    mockAuthState.isLoading = true;
    mockAuthState.isAuthenticated = false;
    mockAuthState.user = null;
    mockAuthState.postLoginRoute = null;
    mockAuthState.clearPostLoginRoute.mockClear();
    const screen = renderNavigator();

    await act(async () => {
      mockAuthState.isLoading = false;
      mockAuthState.isAuthenticated = true;
      mockAuthState.user = { id: '12', mobile: '6377595936', role: 'service_partner', status: 'pending' };
      mockAuthState.postLoginRoute = {
        name: 'UserProfileSetup',
        params: {
          registrationId: '6',
          mobile: '6377595936',
          email: 'partner@example.com',
          partnerRole: 'service_partner',
        },
      };
      screen.rerender(
        <UserPreferencesProvider>
          <RootNavigator />
        </UserPreferencesProvider>
      );
    });

    expect(await screen.findByText('Your profile')).toBeTruthy();
    expect(screen.queryByLabelText('New Jobs')).toBeNull();
    expect(mockAuthState.clearPostLoginRoute).toHaveBeenCalledTimes(1);
    expect(mockAuthState.postLoginRoute).toBeNull();
  });

  it('opens the dashboard with a locked pending-approval popup for submitted applications', async () => {
    jest.useFakeTimers();
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = {
      id: '12',
      mobile: '6377595936',
      role: 'service_partner',
      status: 'under_review',
      token: 'partner-token',
      refreshToken: 'partner-refresh-token',
    };
    mockAuthState.postLoginRoute = null;
    const completeProfile = {
      role: 'service_partner',
      status: 'under_review',
      registrationStatus: 'under_review',
      registrationId: 'reg-12',
      fullName: 'Test Partner',
      dateOfBirth: '01/01/1990',
      address: 'Jaipur',
      emergencyContactName: 'Emergency Contact',
      emergencyContact: '9876543201',
      profilePhoto: 'https://example.com/photo.jpg',
      businessName: 'Test Services',
      yearsExperience: '1-3 years',
      qualification: 'ITI',
      serviceAreaDetails: [{ name: 'Jaipur', pincode: '302001' }],
      bankDetails: {
        accountHolderName: 'Test Partner',
        accountNumberMasked: '•••• 1234',
        ifscCode: 'TEST0001234',
      },
      specializationStatus: 'pending',
      documents: [
        { type: 'id_proof', status: 'pending' },
        { type: 'address_proof', status: 'pending' },
        { type: 'educational_certificate', status: 'pending' },
        { type: 'certification', status: 'pending' },
        { type: 'cancelled_cheque', status: 'pending' },
      ],
      roleAccounts: [],
    };
    jest.mocked(apiService.getProfile)
      .mockResolvedValueOnce({
        data: completeProfile,
      })
      .mockResolvedValueOnce({
        data: completeProfile,
      })
      .mockResolvedValueOnce({
        data: {
          ...completeProfile,
          status: 'approved',
          registrationStatus: 'approved',
          specializationStatus: 'approved',
        },
      });

    const screen = renderNavigator();

    expect((await screen.findAllByText('Application under review')).length).toBeGreaterThan(0);
    expect(screen.getByText('Please wait for approval')).toBeTruthy();
    expect(screen.getByText(/40 to 48 hours/)).toBeTruthy();
    expect(screen.queryByLabelText('Close profile completion')).toBeNull();
    expect(screen.queryByLabelText('New Jobs')).toBeNull();
    expect(screen.getByLabelText('Refresh approval status')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Refresh approval status'));
    await waitFor(() => expect(apiService.getProfile).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Please wait for approval')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(30_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.queryByText('Please wait for approval')).toBeNull());
    expect(await screen.findByLabelText('New Jobs')).toBeTruthy();
    screen.unmount();
    jest.useRealTimers();
  });

  it('opens the dashboard completion flow for a pending persisted registration', async () => {
    mockAuthState.isLoading = true;
    mockAuthState.isAuthenticated = false;
    mockAuthState.user = null;
    mockAuthState.postLoginRoute = null;
    mockRegistrationState.draft = {
      registrationId: 'reg-6',
      mobile: '6377595936',
      email: 'partner@example.com',
      partnerRole: 'service_partner',
      currentStep: 5,
      personalDetails: {
        fullName: 'Test Partner',
        dateOfBirth: '01/01/1990',
        address: 'Jaipur, Rajasthan',
        emergencyContactName: 'Emergency Contact',
        emergencyContact: '9876543210',
      },
    };
    jest.mocked(apiService.getProfile).mockResolvedValue({
      data: {
        role: 'service_partner',
        status: 'pending',
        registrationStatus: 'draft',
        registrationId: 'reg-6',
        fullName: 'Test Partner',
        roleAccounts: [],
        documents: [],
      },
    });

    const screen = renderNavigator();

    await act(async () => {
      mockAuthState.isLoading = false;
      mockAuthState.isAuthenticated = true;
      mockAuthState.user = { id: '12', mobile: '6377595936', email: 'partner@example.com', role: 'service_partner', status: 'pending' };
      screen.rerender(
        <UserPreferencesProvider>
          <RootNavigator />
        </UserPreferencesProvider>
      );
    });

    expect(await screen.findByText('Good day,')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText('Complete your profile').length).toBeGreaterThan(0));
    expect(screen.queryByText('Years of Experience')).toBeNull();
  });

  it('routes a pre-provisioned admin to the dispatcher schedule module', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '9', mobile: '9000000015', role: 'admin', status: 'approved' };
    const screen = renderNavigator();

    expect(await screen.findByText('Dispatcher schedule')).toBeTruthy();
    expect(screen.getByText('VFD inspection')).toBeTruthy();
    expect(screen.getByText(/DEMO-ADMIN-001 · Test Services · Jaipur/)).toBeTruthy();
    expect(screen.getByLabelText('Schedule')).toBeTruthy();
    expect(screen.queryByText('Good day,')).toBeNull();

    fireEvent.changeText(screen.getByLabelText('Appointment date for DEMO-ADMIN-001'), '2026-10-28');
    fireEvent.changeText(screen.getByLabelText('Appointment time for DEMO-ADMIN-001'), '10:00');
    fireEvent.press(screen.getByText('Save appointment'));
    await waitFor(() => expect(screen.getByText(/Appointment saved/)).toBeTruthy());
  });

  it('opens the partner profile from the home header', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Open partner profile'));
    expect(await screen.findByText('My Profile')).toBeTruthy();
    const gauge = await screen.findByLabelText(/Profile \d+% complete\. Tap to see the remaining items\./);
    fireEvent.press(gauge);
    expect(await screen.findByText('Profile completeness')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Close'));
    fireEvent.press(screen.getByLabelText('Go back'));
    expect(await screen.findByText('Good day,')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Profile'));
    expect(await screen.findByText('My Profile')).toBeTruthy();
  });

  it('keeps the profile screen available when profile collections are malformed', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    jest.mocked(apiService.getProfile).mockResolvedValue(JSON.parse(
      '{"data":{"role":"service_partner","fullName":"Test Partner","documents":{},"roleAccounts":"invalid","serviceAreaDetails":[null]}}',
    ));
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Open partner profile'));

    expect(await screen.findByText('My Profile')).toBeTruthy();
    expect(await screen.findByText(
      'Some profile details could not be displayed because the server returned invalid data.',
    )).toBeTruthy();
  });

  it('surfaces local profile-photo persistence failures without rejecting the screen load', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    mockSetAvatarUri.mockRejectedValue(new Error('Storage write failed'));
    jest.mocked(apiService.getProfile).mockResolvedValue(JSON.parse(
      '{"data":{"role":"service_partner","fullName":"Test Partner","profilePhoto":"https://example.test/avatar.jpg"}}',
    ));
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Open partner profile'));

    expect(await screen.findByText('My Profile')).toBeTruthy();
    expect(await screen.findByText(
      'Profile loaded, but the profile photo could not be saved on this device.',
    )).toBeTruthy();
  });

  it('returns to Home when the profile has no previous route', async () => {
    mockAuthState.isLoading = true;
    mockAuthState.isAuthenticated = false;
    mockAuthState.user = null;
    mockAuthState.postLoginRoute = null;
    const screen = renderNavigator();

    await act(async () => {
      mockAuthState.isLoading = false;
      mockAuthState.isAuthenticated = true;
      mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
      mockAuthState.postLoginRoute = { name: 'PartnerProfile' };
      screen.rerender(
        <UserPreferencesProvider>
          <RootNavigator />
        </UserPreferencesProvider>
      );
    });

    expect(await screen.findByText('My Profile')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Go back'));
    expect(await screen.findByText('Good day,')).toBeTruthy();
  });

  it('opens schedule as a tab inside the active service-partner destination', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    const screen = renderNavigator();

    expect(screen.queryByLabelText('Schedule')).toBeNull();
    fireEvent.press(screen.getByLabelText('Active'));
    expect(await screen.findByLabelText('Active jobs tab')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Schedule tab'));
    await waitFor(() => expect(screen.getByText('TIME TO BE CONFIRMED')).toBeTruthy());
  });

  it('provides logout from the partner profile screen', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    mockAuthState.logout.mockClear();
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Open partner profile'));
    expect(await screen.findByText('My Profile')).toBeTruthy();
    fireEvent.press(screen.getByText('Logout'));

    await waitFor(() => expect(mockAuthState.logout).toHaveBeenCalledTimes(1));
  });

  it('shows live earnings periods and filters service versus delivery', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Earnings'));

    expect(await screen.findByText('Today')).toBeTruthy();
    expect(screen.getByText('This week')).toBeTruthy();
    expect(screen.getByText('This month')).toBeTruthy();
    expect(screen.getAllByText('₹1,850').length).toBeGreaterThan(0);
    expect(screen.getByText('Service payout')).toBeTruthy();
    expect(screen.getByText(/Job #5/)).toBeTruthy();
    fireEvent.press(screen.getByText('Delivery'));
    expect(await screen.findByText('No delivery earnings yet')).toBeTruthy();
  });

  it('returns to the dashboard using the screen back action', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Active'));
    await waitFor(() => expect(screen.getAllByText('VFD Wiring — Compressor Room').length).toBeGreaterThan(0));
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getByText('Rating')).toBeTruthy();
    expect(screen.getByText(/Started .* · Est\. 3 hrs/)).toBeTruthy();
    expect(screen.getByLabelText('Schedule tab')).toBeTruthy();
    expect(screen.getByText('₹1,850')).toBeTruthy();
    expect(screen.getByText(/Repair recommendation — DEMO-SVC-2026-001/)).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Go back'));

    await waitFor(() => expect(screen.getByText('Good day,')).toBeTruthy());
  });

  it('does not expose repairing partner navigation for inactive roles', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'repairing_partner', status: 'approved' };
    const screen = renderNavigator();
    expect(screen.queryByLabelText('Incoming')).toBeNull();
  });

  it('does not expose supplier navigation for inactive roles', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'supplier', status: 'approved' };
    const screen = renderNavigator();
    expect(screen.queryByLabelText('Catalog')).toBeNull();
  });

  it('does not expose panel-maker navigation for inactive roles', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'panel_maker', status: 'approved' };
    const screen = renderNavigator();
    expect(screen.queryByLabelText('New Requests')).toBeNull();
  });

  it('renders profile tabs and logout from the profile screen', async () => {
    mockAuthState.isLoading = false;
    mockAuthState.isAuthenticated = true;
    mockAuthState.user = { id: '1', mobile: '9876543210', role: 'service_partner', status: 'approved' };
    mockAuthState.previewRole = null;
    const screen = renderNavigator();

    fireEvent.press(screen.getByLabelText('Open partner profile'));
    await waitFor(() => expect(screen.getByLabelText('Personal details')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('Personal details'));
    await waitFor(() => expect(screen.getByText('Edit personal details')).toBeTruthy());
    expect(screen.getByText('Logout')).toBeTruthy();
  });
});