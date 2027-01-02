import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';
import * as jobLocation from '../../../services/jobLocation';
import { FieldWorkflowScreen } from '../FieldWorkflowScreen';

jest.setTimeout(15000);

jest.mock('../../../components/AppHeader', () => ({
  AppHeader: ({ title }: { title: string }) => {
    const ReactModule = require('react');
    const { Text } = require('react-native');
    return ReactModule.createElement(Text, null, title);
  },
  goBackOrHome: jest.fn(),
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
    const simulatePaymentButton = await screen.findByText('Simulate customer payment (demo)');
    await act(async () => {
      fireEvent.press(simulatePaymentButton);
    });

    await waitFor(() => {
      expect(simulatePayment).toHaveBeenCalledWith(31);
      expect(screen.getByText(/Customer payment: paid/)).toBeTruthy();
    });
    expect(screen.getByText(/Demo payment recorded. No money was charged/)).toBeTruthy();
    expect(screen.queryByText('Simulate customer payment (demo)')).toBeNull();
  });

  it('completes sign-off with the customer OTP without a signature', async () => {
    const photosDoneJob = { ...partsUsedJob, status: 'in_progress', stage: 'photos_done' };
    jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: photosDoneJob });
    jest.spyOn(apiService, 'getCustomerPaymentStatus')
      .mockResolvedValue({ data: { status: 'paid', amount: 1234 } });
    const completeJob = jest.spyOn(apiService, 'completeJob')
      .mockResolvedValue({ success: true, data: { status: 'completed' } });

    const screen = renderScreen();
    const otpInput = await screen.findByPlaceholderText('6-digit OTP');
    const workCompleted = await screen.findByText('Work completed as agreed');
    const customerSatisfied = await screen.findByText('Customer satisfied with the work');
    const siteCleaned = await screen.findByText('Work area cleaned');
    await act(async () => {
      fireEvent.changeText(otpInput, '482193');
    });
    await act(async () => {
      fireEvent.press(workCompleted);
    });
    await act(async () => {
      fireEvent.press(customerSatisfied);
    });
    await act(async () => {
      fireEvent.press(siteCleaned);
    });
    const completeButton = await screen.findByText('Complete job');
    await act(async () => {
      fireEvent.press(completeButton);
    });

    await waitFor(() => expect(completeJob).toHaveBeenCalledWith(31, {
      customerOtp: '482193',
      checklist: [
        { id: 'work_completed', checked: true },
        { id: 'customer_satisfied', checked: true },
        { id: 'site_cleaned', checked: true },
      ],
    }));
    expect(screen.queryByText('Customer signature')).toBeNull();
  });

  it('locks a settled cancellation and collects provider settlement feedback', async () => {
    const settledJob = {
      ...partsUsedJob,
      status: 'cancelled',
      stage: 'cancelled',
      cancellationCase: {
        id: 8,
        status: 'settled',
        paymentStatus: 'successful',
        workCompletionPercent: 50,
        providerSatisfactionRating: null,
        settlement: { components: { total: 675 } },
      },
    };
    jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: settledJob });
    const submitFeedback = jest.spyOn(apiService, 'submitCancellationFeedback')
      .mockResolvedValue({ success: true, data: { cancellationCase: { providerSatisfactionRating: 5 } } });

    const screen = renderScreen();
    expect(await screen.findByText('Cancellation settled')).toBeTruthy();
    expect(screen.getByText('Settlement total')).toBeTruthy();
    expect(screen.getByText('₹675')).toBeTruthy();
    expect(screen.queryByText('Complete job')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Settlement satisfaction 5 out of 5'));
    });
    fireEvent.changeText(screen.getByLabelText('Optional settlement feedback'), 'Clear breakdown.');
    await act(async () => {
      fireEvent.press(screen.getByText('Submit settlement feedback'));
    });

    await waitFor(() => {
      expect(submitFeedback).toHaveBeenCalledWith(31, {
        rating: 5,
        feedback: 'Clear breakdown.',
      });
    });
  });

  it('requires a fresh server-verified arrival before check-in', async () => {
      const acceptedJob = {
        ...partsUsedJob,
        status: 'accepted',
        stage: 'accepted',
      };
      jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: acceptedJob });
      jest.spyOn(jobLocation, 'captureJobLocation').mockResolvedValue({
        status: 'granted',
        location: { latitude: 12.9716, longitude: 77.5946, accuracyM: 10, capturedAt: Date.now() },
      });
      jest.spyOn(jobLocation, 'watchActiveJobLocation').mockResolvedValue({ status: 'watching', stop: jest.fn() });
      const checkArrival = jest.spyOn(apiService, 'checkArrival').mockResolvedValue({
        success: true,
        data: { canCheckIn: true, distanceMeters: 45, radiusMeters: 100 },
      });
      const checkIn = jest.spyOn(apiService, 'checkIn').mockResolvedValue({
        success: true,
        data: { stage: 'checked_in' },
      });

      const screen = renderScreen();
      const checkInButton = await screen.findByText('Check in at site');
      await act(async () => {
        fireEvent.press(checkInButton);
      });
      expect(checkIn).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.press(screen.getByText('Check my arrival'));
      });
      await waitFor(() => {
        expect(checkArrival).toHaveBeenCalledWith(31, expect.objectContaining({
          latitude: 12.9716,
          longitude: 77.5946,
        }));
        expect(screen.getByText(/Arrival verified · 45m from the site/)).toBeTruthy();
      });
      await act(async () => {
        fireEvent.press(checkInButton);
      });
      await waitFor(() => expect(checkIn).toHaveBeenCalledWith(31, expect.objectContaining({
        latitude: 12.9716,
        longitude: 77.5946,
      })));
  });
});
