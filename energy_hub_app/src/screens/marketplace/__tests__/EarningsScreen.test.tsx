import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';
import { EarningsScreen } from '../EarningsScreen';

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ user: { role: 'service_partner' }, previewRole: null }),
}));

jest.mock('../../../components/AppHeader', () => ({
  AppHeader: () => null,
}));

describe('EarningsScreen', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps earnings visible and reports a dispute-list error independently', async () => {
    jest.spyOn(apiService, 'getEarningsSummary').mockResolvedValue({
      data: { totalNet: 1000, pendingAmount: 300 },
    } as never);
    jest.spyOn(apiService, 'listEarnings').mockResolvedValue({ data: [] } as never);
    jest.spyOn(apiService, 'listDisputes').mockRejectedValue({
      response: { data: { message: 'Dispute service unavailable.' } },
    });

    render(
      <UserPreferencesProvider>
        <EarningsScreen navigation={{}} />
      </UserPreferencesProvider>,
    );

    expect(await screen.findByText('All-time net earnings: ₹1,000')).toBeTruthy();
    expect(await screen.findByText('Dispute service unavailable.')).toBeTruthy();
  });

  it('shows a completed service job payout in recent earnings', async () => {
    jest.spyOn(apiService, 'getEarningsSummary').mockResolvedValue({
      data: { totalNet: 1080, pendingAmount: 1080 },
    } as never);
    jest.spyOn(apiService, 'listEarnings').mockResolvedValue({
      data: [{
        id: 'earning-504',
        jobId: 504,
        source: 'service',
        netAmount: 1080,
        status: 'pending',
        createdAt: new Date().toISOString(),
      }],
    } as never);
    jest.spyOn(apiService, 'listDisputes').mockResolvedValue({ data: [] } as never);

    render(
      <UserPreferencesProvider>
        <EarningsScreen navigation={{}} />
      </UserPreferencesProvider>,
    );

    expect(await screen.findByText('Service payout')).toBeTruthy();
    expect(screen.getByText(/Job #504/)).toBeTruthy();
    expect(screen.getByText(/\+₹1,080/)).toBeTruthy();
    expect(screen.getByText('All-time net earnings: ₹1,080')).toBeTruthy();
  });
});
