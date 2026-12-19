import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { categorySignature, categorySkills, readSpecializationState } from '../specializationProfile';
import { apiService } from '../../../services/api';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { PartnerProfileScreen } from '../PartnerProfileScreen';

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

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const { useEffect } = require('react');
    useEffect(effect, []);
  },
}));

describe('specialization profile screens', () => {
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

    await screen.findByText('Service Areas');
    const profileImage = screen.UNSAFE_root.findAll(
      (instance) => instance.props.accessibilityLabel === 'Profile photo',
    )[0];
    expect(profileImage).toBeDefined();
    expect(profileImage.props.source.uri).toBe(registrationPhoto);
    jest.useRealTimers();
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

    const screen = render(
      <UserPreferencesProvider>
        <PartnerProfileScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />
      </UserPreferencesProvider>,
    );

    const serviceAreaTitle = await screen.findByText('Service Areas');
    fireEvent.press(serviceAreaTitle);
    fireEvent.press(screen.getByText('+ Add PIN-code area'));
    fireEvent.changeText(screen.getAllByLabelText('Area / City')[0], 'Jaipur');
    fireEvent.changeText(screen.getAllByLabelText('6-digit PIN code')[0], '302001');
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
