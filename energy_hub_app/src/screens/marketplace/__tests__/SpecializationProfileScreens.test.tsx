import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { categorySignature, categorySkills, readSpecializationState } from '../specializationProfile';
import { apiService } from '../../../services/api';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { PartnerProfileScreen } from '../PartnerProfileScreen';
import { SpecializationsScreen } from '../SpecializationsScreen';

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ user: { role: 'service_partner' }, previewRole: null }),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => callback(),
}));

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { role: 'service_partner' },
    logout: jest.fn(),
    login: jest.fn(),
  }),
}));

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({
    avatarUri: null,
    setAvatarUri: jest.fn(),
    colors: { background: '#ffffff', primary: '#155eef' },
  }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../../../components/AppHeader', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    AppHeader: ({ title }: { title: string }) => React.createElement(Text, null, title),
    goBackOrHome: jest.fn(),
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useRoute: () => ({ name: 'Specializations' }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const { useEffect } = require('react');
    useEffect(effect, []);
  },
}));

describe('specialization profile screens', () => {
  it('prefers the submitted registration status over a stale account pending status', async () => {
    jest.useFakeTimers();
    jest.spyOn(apiService, 'getProfile').mockResolvedValueOnce({
      data: {
        role: 'service_partner',
        status: 'pending',
        registrationStatus: 'under_review',
        fullName: 'Real Partner',
        mobile: '7689860247',
        emergencyContactName: 'Ravi Contact',
        specializations: {},
      },
    });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await screen.findByText(/under review/i);
    expect(screen.queryByText(/pending/i)).toBeNull();
    expect(screen.getByText('Real Partner')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Personal details'));
    expect(screen.getByText('Ravi Contact')).toBeTruthy();
    jest.useRealTimers();
  });

  it('shows a real API load error instead of inventing a partner name', async () => {
    jest.useFakeTimers();
    jest.spyOn(apiService, 'getProfile').mockRejectedValueOnce({
      response: { data: { message: 'Profile service unavailable' } },
    });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await screen.findByText('Profile service unavailable');
    expect(screen.queryByText(/Partner 0247/i)).toBeNull();
    jest.useRealTimers();
  });

  it('shows the profile photo saved during registration without another upload', async () => {
    jest.useFakeTimers();
    const registrationPhoto = 'data:image/jpeg;base64,cGhvdG8=';
    jest.spyOn(apiService, 'getProfile').mockResolvedValueOnce({
      data: {
        role: 'service_partner',
        status: 'under_review',
        profilePhoto: registrationPhoto,
        specializations: {},
      },
    });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await screen.findByLabelText('Profile photo');
    const profileImage = screen.UNSAFE_root.findAll(
      (instance) => instance.props.accessibilityLabel === 'Profile photo',
    )[0];
    expect(profileImage).toBeDefined();
    expect(profileImage.props.source.uri).toBe(registrationPhoto);
    jest.useRealTimers();
  });

  it('shows the default expertise and approved specializations in compact rows', async () => {
    jest.spyOn(apiService, 'getProfile').mockResolvedValueOnce({
      data: {
        role: 'service_partner',
        fullName: 'Expert Partner',
        specializationStatus: 'approved',
        specializations: {
          approvalStatus: 'approved',
          categories: {
            electrician: { enabled: true, skills: ['General Wiring & Repair'] },
            plcScada: { enabled: true, skills: ['Siemens'] },
            vfdDrives: { enabled: true, skills: ['ABB Drive'] },
          },
          approvedCategories: {
            plcScada: { enabled: true, skills: ['Siemens'] },
            vfdDrives: { enabled: true, skills: ['ABB Drive'] },
          },
        },
      },
    });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByLabelText(/Your expertise\. Default specialization: Electrician\./)).toBeTruthy();
    expect(screen.getByLabelText(/Approved specializations: PLC \/ SCADA and 1 more/)).toBeTruthy();
    expect(screen.getAllByText('Service Partner')).toHaveLength(1);
    expect(screen.getByText('Default specialization')).toBeTruthy();
    expect(screen.getByText('Electrician')).toBeTruthy();
    expect(screen.getByText('Approved specializations')).toBeTruthy();
    expect(screen.getByText('PLC / SCADA')).toBeTruthy();
    expect(screen.getByText('+1 more')).toBeTruthy();
  });

  it('edits personal, business and bank names from the single personal-details editor', async () => {
    const profileData = {
      role: 'service_partner',
      fullName: 'Profile Partner',
      dateOfBirth: '1990-01-01',
      address: '12 Main Road, Jaipur',
      emergencyContact: '9876543210',
      emergencyContactName: 'Ravi Contact',
      businessName: 'Old Electrical Works',
      qualificationDetails: 'Electrical diploma',
      bankDetails: {
        accountHolderName: 'Profile Partner',
        accountNumberMasked: '•••• 1234',
        bankName: 'Old Bank',
        ifscCode: 'ABCD0123456',
      },
      specializations: {},
    };
    jest.spyOn(apiService, 'getProfile')
      .mockResolvedValueOnce({ data: profileData })
      .mockResolvedValueOnce({
        data: {
          ...profileData,
          businessName: 'New Electrical Works',
          bankDetails: { ...profileData.bankDetails, bankName: 'New Bank' },
        },
      });
    const updateProfile = jest.spyOn(apiService, 'updatePartnerProfile')
      .mockResolvedValueOnce({
        data: {
          businessName: 'New Electrical Works',
          bankDetails: { bankName: 'New Bank' },
        },
      });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await screen.findByText('Profile Partner');
    fireEvent.press(screen.getByLabelText('Personal details'));
    fireEvent.press(screen.getAllByText('Edit personal details')[0]);
    fireEvent.changeText(screen.getByLabelText('Business name'), 'New Electrical Works');
    fireEvent.changeText(screen.getByLabelText('Bank name'), 'New Bank');
    await act(async () => {
      fireEvent.press(screen.getByText('Save personal details'));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      businessName: 'New Electrical Works',
      bankName: 'New Bank',
    }));
    expect(screen.queryByText('Edit business name')).toBeNull();
    expect(screen.queryByText('Edit bank name')).toBeNull();
  });

  it('builds complete stable specialization signatures and category payloads', () => {
    const selections = ['Electrical work::MCB / MCCB / RCCB', 'Electrical work::Earthing & Lightning'];
    const first = categorySignature(true, selections);
    const reordered = categorySignature(true, [...selections].reverse());
    expect(first).toBe(reordered);

    const state = readSpecializationState({
      categories: {
        electrician: { enabled: true, skills: ['General Wiring & Repair'] },
        plcScada: { enabled: true, skills: ['Siemens', 'Omron'] },
      },
      approvedCategories: {
        plcScada: { enabled: true, skills: ['Siemens'] },
      },
    });
    expect(categorySkills(state.categories.electrician)).toContain('General Wiring & Repair');
    expect(categorySkills(state.approvedCategories.plcScada)).toEqual(['Siemens']);
  });

  it('separates approved expertise from pending additions', () => {
    const state = readSpecializationState({
      approvalStatus: 'pending',
      approvedCategories: {
        plcScada: { enabled: true, skills: ['Siemens'] },
      },
      categories: {
        plcScada: { enabled: true, skills: ['Siemens', 'Omron'] },
      },
    });
    expect(state.status).toBe('pending');
    expect(categorySkills(state.approvedCategories.plcScada)).toEqual(['Siemens']);
    expect(categorySkills(state.categories.plcScada)).toEqual(['Siemens', 'Omron']);
  });

  it('keeps only one specialization active and saves only its selected skills', async () => {
    jest.spyOn(apiService, 'getProfile').mockResolvedValueOnce({
      data: {
        role: 'technician',
        status: 'approved',
        registrationId: 'registration-1',
        specializations: {
          categories: {
            electrician: { enabled: true, skills: ['General Wiring & Repair'] },
            plcScada: { enabled: true, skills: ['Siemens'] },
          },
        },
      },
    });
    const save = jest.spyOn(apiService, 'saveSpecializations').mockResolvedValueOnce({
      data: { specializationStatus: 'pending' },
    });
    const screen = render(
      <UserPreferencesProvider>
        <SpecializationsScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await screen.findByText('Electrical work');
    expect(screen.queryByText('PLC Programming')).toBeNull();
    fireEvent.press(screen.getByLabelText('Enable PLC / SCADA'));
    expect(screen.queryByText('Electrical work')).toBeNull();
    expect(screen.getByText('PLC Programming')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Save Electrician'));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const payload = save.mock.calls[0][1] as {
      categories: Record<string, { enabled: boolean; skills: string[]; groups: Record<string, string[]> }>;
    };
    expect(Object.entries(payload.categories).filter(([, value]) => value.enabled).map(([key]) => key)).toEqual(['plcScada']);
    expect(payload.categories.plcScada.skills).toEqual(['Siemens']);
    expect(payload.categories.plcScada.groups['PLC Programming']).toEqual(['Siemens']);
  });

  it('saves Jaipur service-area details without crashing or losing the profile', async () => {
    jest.spyOn(apiService, 'getProfile')
      .mockResolvedValueOnce({
        data: {
          role: 'service_partner',
          status: 'approved',
          address: 'Jaipur',
          serviceAreaDetails: [],
          serviceAreas: [],
          specializations: {},
        },
      })
      .mockResolvedValueOnce({
        data: {
          role: 'service_partner',
          status: 'approved',
          address: 'Jaipur',
          city: 'Jaipur',
          serviceAreaDetails: [{ name: 'Jaipur', pincode: '302001' }],
          serviceAreas: ['Jaipur (302001)'],
          specializations: {},
        },
      });
    const update = jest.spyOn(apiService, 'updatePartnerProfile').mockResolvedValueOnce({
      data: { serviceAreas: [{ name: 'Jaipur', pincode: '302001' }] },
    });
    jest.spyOn(apiService, 'lookupPincode').mockResolvedValueOnce({
      data: {
        locations: [{ name: 'Jaipur', district: 'Jaipur', state: 'Rajasthan', pincode: '302001' }],
      },
    });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    fireEvent.press(screen.getByLabelText('Service areas'));
    expect(screen.getByLabelText('Service areas').props.accessibilityState.expanded).toBe(true);
    expect(screen.getByText('+ Add PIN-code area')).toBeTruthy();
    fireEvent.press(screen.getByText('+ Add PIN-code area'));
    fireEvent.changeText(screen.getAllByLabelText('6-digit PIN code')[0], '302001');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(screen.getAllByLabelText('Area / City')[0].props.value).toBe('Jaipur');
    await act(async () => {
      fireEvent.press(screen.getByText('Save service areas'));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(update).toHaveBeenCalledWith({
      serviceAreaDetails: expect.arrayContaining([
        expect.objectContaining({ name: 'Jaipur', pincode: '302001' }),
      ]),
    });
    expect(screen.getByText(/PIN-code areas/)).toBeTruthy();
  }, 15000);
});
