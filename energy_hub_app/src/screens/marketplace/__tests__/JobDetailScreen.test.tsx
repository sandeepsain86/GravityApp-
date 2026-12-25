import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';
import { JobDetailScreen } from '../JobDetailScreen';
import { FieldWorkflowScreen } from '../FieldWorkflowScreen';

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({
    colors: {
      background: '#ffffff',
      primary: '#155eef',
      surface: '#ffffff',
      text: '#102a43',
      secondaryText: '#486581',
    },
  }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../../../components/AppHeader', () => ({
  AppHeader: ({ title }: { title: string }) => {
    const ReactModule = require('react');
    const { Text } = require('react-native');
    return ReactModule.createElement(Text, null, title);
  },
  goBackOrHome: jest.fn(),
}));

jest.mock('../FieldWorkflowScreen', () => ({
  FieldWorkflowScreen: jest.fn(() => null),
}));

describe('JobDetailScreen', () => {
  it('shows an open service request to eligible partners without a turn timer', async () => {
    const openJob = {
      id: 9,
      jobType: 'service',
      status: 'open',
      offerState: 'available' as const,
      referenceId: 'JOB-9',
      customerName: 'Hidden',
      siteAddress: '',
    };
    const getJob = jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: openJob });
    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 9, job: openJob } }}
        />
      </UserPreferencesProvider>
    );

    expect(await screen.findByText('Open service request')).toBeTruthy();
    expect(await screen.findByText('Accept request')).toBeTruthy();
    expect(screen.queryByText(/Offer expires in/)).toBeNull();
    expect(screen.queryByText('Waiting for your turn')).toBeNull();
    expect(screen.queryByText('Navigate')).toBeNull();

    getJob.mockRestore();
  });

  it('shows acceptance when an open service payload omits the compatibility offerState field', async () => {
    const openJob = {
      id: 11,
      jobType: 'service',
      status: 'open',
      referenceId: 'JOB-11',
      customerName: 'Hidden',
      siteAddress: '',
    };
    const getJob = jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: openJob });
    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 11, job: openJob } }}
        />
      </UserPreferencesProvider>
    );

    expect(await screen.findByText('Accept request')).toBeTruthy();

    getJob.mockRestore();
  });

  it('does not expose acceptance when the server says a service request is unavailable', async () => {
    const unavailableJob = {
      id: 10,
      jobType: 'service',
      status: 'open',
      offerState: 'unavailable' as const,
      referenceId: 'JOB-10',
    };
    const getJob = jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: unavailableJob });
    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 10, job: unavailableJob } }}
        />
      </UserPreferencesProvider>
    );

    expect(await screen.findByText('This request is unavailable to your account. Refresh the job list.')).toBeTruthy();
    expect(screen.queryByText('Accept request')).toBeNull();

    getJob.mockRestore();
  });

  it('lets an assigned partner file a database-backed dispute against the job', async () => {
    const getJob = jest.spyOn(apiService, 'getJob')
      .mockResolvedValue({ data: { id: 8, status: 'accepted', stage: 'accepted', referenceId: 'JOB-8' } });
    const raiseDispute = jest.spyOn(apiService, 'raiseDispute')
      .mockResolvedValue({ data: { id: 'DSP-2026-00008' } });
    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 8, job: { id: 8, status: 'accepted', referenceId: 'JOB-8' } } }}
        />
      </UserPreferencesProvider>
    );

    expect(screen.queryByText('Multi-day schedule & payments')).toBeNull();
    fireEvent.press(await screen.findByText('Report a job dispute'));
    fireEvent.changeText(screen.getByPlaceholderText('Describe the issue and relevant details'), 'The completed work did not fix the reported fault.');
    fireEvent.press(screen.getByText('Submit dispute'));

    await waitFor(() => expect(raiseDispute).toHaveBeenCalledWith({
      jobId: 8,
      category: 'quality',
      description: 'The completed work did not fix the reported fault.',
    }));
    expect(await screen.findByText('Dispute submitted · DSP-2026-00008.')).toBeTruthy();

    getJob.mockRestore();
    raiseDispute.mockRestore();
  });

  it('reveals the workflow inline after accepting without navigating away', async () => {
    const actualFieldWorkflow = jest.requireActual<typeof import('../FieldWorkflowScreen')>(
      '../FieldWorkflowScreen',
    );
    jest.mocked(FieldWorkflowScreen).mockImplementation(actualFieldWorkflow.FieldWorkflowScreen);
    const getJob = jest.spyOn(apiService, 'getJob')
      .mockResolvedValueOnce({ data: { id: 7, status: 'open', stage: 'open', referenceId: 'JOB-7' } })
      .mockResolvedValue({ data: { id: 7, status: 'accepted', stage: 'accepted', referenceId: 'JOB-7' } });
    const acceptJob = jest.spyOn(apiService, 'acceptJob')
      .mockResolvedValue({ data: { id: 7, status: 'accepted', stage: 'accepted', referenceId: 'JOB-7' } });

    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 7, job: { id: 7, status: 'open', referenceId: 'JOB-7' } } }}
        />
      </UserPreferencesProvider>
    );

    fireEvent.press(await screen.findByText('Accept request'));
    await waitFor(() => expect(acceptJob).toHaveBeenCalledWith(7));
    expect(await screen.findByText('Check in at site')).toBeTruthy();
    expect(await screen.findByText('Job Workflow')).toBeTruthy();
    expect(navigation.navigate).not.toHaveBeenCalled();

    getJob.mockRestore();
    acceptJob.mockRestore();
  });
});
