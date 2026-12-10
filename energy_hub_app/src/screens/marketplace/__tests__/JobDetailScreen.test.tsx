import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { apiService } from '../../../services/api';
import { JobDetailScreen } from '../JobDetailScreen';
import { FieldWorkflowScreen } from '../FieldWorkflowScreen';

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
  it('lets every eligible partner accept an open first-come service request without an offer timer', async () => {
    const availableJob = {
      id: 11,
      jobType: 'service',
      status: 'open',
      offerState: 'available' as const,
      referenceId: 'JOB-11',
      customerName: 'Hidden',
      siteAddress: '',
    };
    const getJob = jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: availableJob });
    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 11, job: availableJob } }}
        />
      </UserPreferencesProvider>
    );

    expect(await screen.findByText('Accept request')).toBeTruthy();
    expect(screen.getByText('First eligible partner to accept gets assigned. There is no offer timer.')).toBeTruthy();
    expect(screen.queryByText('Waiting for your turn')).toBeNull();
    expect(screen.queryByText(/Offer expires/)).toBeNull();
    expect(screen.queryByText('Navigate')).toBeNull();

    getJob.mockRestore();
  });

  it('does not allow an unavailable service request to be accepted', async () => {
    const unavailableJob = {
      id: 9,
      jobType: 'service',
      status: 'open',
      referenceId: 'JOB-9',
      customerName: 'Hidden',
      siteAddress: '',
    };
    const getJob = jest.spyOn(apiService, 'getJob').mockResolvedValue({ data: unavailableJob });
    const navigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const screen = render(
      <UserPreferencesProvider>
        <JobDetailScreen
          navigation={navigation}
          route={{ params: { jobId: 9, job: unavailableJob } }}
        />
      </UserPreferencesProvider>
    );

    expect(await screen.findByText('Request unavailable')).toBeTruthy();
    expect(screen.queryByText('Accept request')).toBeNull();
    expect(screen.queryByText('Navigate')).toBeNull();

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
