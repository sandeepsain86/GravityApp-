import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';
import { FieldWorkflowScreen } from '../FieldWorkflowScreen';

jest.mock('../../../components/AppHeader', () => ({
  AppHeader: ({ title }: { title: string }) => {
    const ReactModule = require('react');
    const { Text } = require('react-native');
    return ReactModule.createElement(Text, null, title);
  },
  goBackOrHome: jest.fn(),
}));

jest.mock('../../../components/SignaturePad', () => ({
  SignaturePad: () => {
    const ReactModule = require('react');
    const { View } = require('react-native');
    return ReactModule.createElement(View);
  },
}));

jest.mock('../../../services/jobLocation', () => ({
  captureJobLocation: jest.fn(),
  watchActiveJobLocation: jest.fn(),
}));

jest.mock('../../../config/demoBuild', () => ({ DEMO_MODE_ENABLED: true }));

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({ colors: {} }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const partsUsedJob = {
  id: 31,
  status: 'in_progress',
  stage: 'parts_used',
  jobType: 'service',
  referenceId: 'QS-2026-001234',
  quote: { status: 'approved', totalAmount: 1234 },
  workflow: [],
};

function renderScreen() {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true };
  return render(
    <UserPreferencesProvider>
      <FieldWorkflowScreen
        route={{
          params: {
            jobId: 31,
            job: partsUsedJob,
            locationTrackingAllowed: false,
          },
        }}
        navigation={navigation}
      />
    </UserPreferencesProvider>,
  );
}

describe('FieldWorkflowScreen demo photo step', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('continues to sign-off with placeholder photo references when no upload is configured', async () => {
    jest.spyOn(apiService, 'getJob')
      .mockResolvedValueOnce({ data: partsUsedJob })
      .mockResolvedValue({ data: { ...partsUsedJob, stage: 'photos_done' } });
    const savePhotos = jest.spyOn(apiService, 'savePhotos')
      .mockResolvedValue({ success: true, data: { photoCount: 2 } });
    jest.spyOn(apiService, 'getCustomerPaymentStatus')
      .mockResolvedValue({ data: { status: 'due', amount: 1234 } });

    const screen = renderScreen();
    const continueButton = await screen.findByText('Continue to sign-off (demo)');
    await act(async () => {
      fireEvent.press(continueButton);
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(savePhotos).toHaveBeenCalled();
    });
    expect(savePhotos).toHaveBeenCalledWith(31, [
      {
        type: 'before',
        fileName: 'demo-before-photo-not-uploaded.jpg',
        fileRef: 'demo://not-uploaded/before',
      },
      {
        type: 'after',
        fileName: 'demo-after-photo-not-uploaded.jpg',
        fileRef: 'demo://not-uploaded/after',
      },
    ]);
    expect(await screen.findByText('Send customer sign-off OTP')).toBeTruthy();
    expect(await screen.findByText(/Customer payment: due/)).toBeTruthy();
  });

  it('lets the assigned partner simulate the customer payment in demo mode', async () => {
    const photosDoneJob = { ...partsUsedJob, status: 'in_progress', stage: 'photos_done' };
    jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: photosDoneJob });
    jest.spyOn(apiService, 'getCustomerPaymentStatus')
      .mockResolvedValue({ data: { status: 'due', amount: 1234 } });
    const simulatePayment = jest.spyOn(apiService, 'completeDemoCustomerPayment')
      .mockResolvedValue({
        success: true,
        data: { payment: { status: 'paid', amount: 1234, demo: true } },
      });

    const screen = renderScreen();
    fireEvent.press(await screen.findByText('Simulate customer payment (demo)'));

    await waitFor(() => {
      expect(simulatePayment).toHaveBeenCalledWith(31);
      expect(screen.getByText(/Customer payment: paid/)).toBeTruthy();
    });
    expect(screen.getByText(/Demo payment recorded. No money was charged/)).toBeTruthy();
    expect(screen.queryByText('Simulate customer payment (demo)')).toBeNull();
  });
});
