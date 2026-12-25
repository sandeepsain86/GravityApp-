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

  it('allows the partner to edit and save business and bank names', async () => {
    jest.spyOn(apiService, 'getProfile').mockResolvedValueOnce({
      data: {
        role: 'service_partner',
        fullName: 'Profile Partner',
        businessName: 'Old Electrical Works',
        bankDetails: {
          accountHolderName: 'Profile Partner',
          accountNumberMasked: '•••• 1234',
          bankName: 'Old Bank',
          ifscCode: 'ABCD0123456',
        },
        specializations: {},
      },
    });
    const updateProfile = jest.spyOn(apiService, 'updatePartnerProfile')
      .mockResolvedValueOnce({ data: { businessName: 'New Electrical Works' } })
      .mockResolvedValueOnce({ data: { bankDetails: { bankName: 'New Bank' } } });

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    await screen.findByText('Profile Partner');
    fireEvent.press(screen.getByLabelText('Business details'));
    fireEvent.press(screen.getByText('Edit business name'));
    fireEvent.changeText(screen.getByLabelText('Business name'), 'New Electrical Works');
    fireEvent.press(screen.getByText('Save business name'));
    await waitFor(() => expect(updateProfile).toHaveBeenNthCalledWith(1, { businessName: 'New Electrical Works' }));

    fireEvent.press(screen.getByLabelText('Bank and payout details'));
    fireEvent.press(screen.getByText('Edit bank name'));
    fireEvent.changeText(screen.getByLabelText('Bank name'), 'New Bank');
    fireEvent.press(screen.getByText('Save bank name'));
    await waitFor(() => expect(updateProfile).toHaveBeenNthCalledWith(2, { bankName: 'New Bank' }));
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
    jest.useFakeTimers();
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

    const serviceAreaTitle = await screen.findByText('Service Areas');
    fireEvent.press(serviceAreaTitle);
    fireEvent.press(screen.getByText('+ Add PIN-code area'));
    fireEvent.changeText(screen.getAllByLabelText('6-digit PIN code')[0], '302001');
    await act(async () => {
      jest.advanceTimersByTime(350);
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getAllByLabelText('Area / City')[0].props.value).toBe('Jaipur'));
    fireEvent.press(screen.getByText('Save service areas'));

    await waitFor(() => expect(update).toHaveBeenCalledWith({
      serviceAreaDetails: expect.arrayContaining([
        expect.objectContaining({ name: 'Jaipur', pincode: '302001' }),
      ]),
    }));
    expect(await screen.findByText(/PIN-code areas/)).toBeTruthy();
    jest.useRealTimers();
  }, 15000);
});
