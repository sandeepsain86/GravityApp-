import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { apiService } from '../../../services/api';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';
import { EarningsScreen } from '../EarningsScreen';

const mockGetEarningsSummary = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockListEarnings = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockListDisputes = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../../../services/api', () => ({
  apiService: {
    getEarningsSummary: (...args: unknown[]) => mockGetEarningsSummary(...args),
    listEarnings: (...args: unknown[]) => mockListEarnings(...args),
    listDisputes: (...args: unknown[]) => mockListDisputes(...args),
  },
}));

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({
    colors: {
      background: '#ffffff',
      primary: '#155eef',
    },
  }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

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
    mockGetEarningsSummary.mockResolvedValue({
      data: { totalNet: 1000, pendingAmount: 300 },
    });
    mockListEarnings.mockResolvedValue({ data: [] });
    mockListDisputes.mockRejectedValue({
      response: { data: { message: 'Dispute service unavailable.' } },
    });

    render(
      <UserPreferencesProvider>
        <EarningsScreen navigation={{}} />
      </UserPreferencesProvider>,
    );

    expect(await screen.findByText(/All-time net earnings/)).toBeTruthy();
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
