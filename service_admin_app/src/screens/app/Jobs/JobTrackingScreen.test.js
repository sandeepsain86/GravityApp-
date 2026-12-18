import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { customerApi } from '../../../api/resources';
import { JobTrackingScreen } from './JobTrackingScreen';

let mockRouteParams;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ name: 'JobTracking', params: mockRouteParams }),
  useFocusEffect: jest.fn(),
}));

jest.mock('../../../api/resources', () => ({
  customerApi: {
    serviceCancellationEstimate: jest.fn(),
    cancelServiceRequest: jest.fn(),
    serviceLiveLocation: jest.fn(),
  },
  fieldApi: {
    job: jest.fn(),
    jobs: jest.fn(),
    setJobStatus: jest.fn(),
  },
}));

jest.mock('../../../components/Screen', () => ({
  Screen: ({ children }) => {
    const ReactModule = require('react');
    const { View: ViewComponent } = require('react-native');
    return ReactModule.createElement(ViewComponent, null, children);
  },
}));
jest.mock('../../../components/AppBar', () => ({ AppBar: () => null }));
jest.mock('../../../components/Banner', () => ({ Banner: () => null }));
jest.mock('../../../components/Skeleton', () => ({ SkeletonStack: () => null }));
jest.mock('../../../components/ui/StatusBadge', () => ({ StatusBadge: () => null }));
jest.mock('../../../components/tracking/JobMessagesPanel', () => ({ JobMessagesPanel: () => null }));
jest.mock('../../../components/tracking/CustomerSchedulePanel', () => ({ CustomerSchedulePanel: () => null }));
jest.mock('../../../components/tracking/LiveTrackCard', () => ({
  LiveTrackCard: ({ onCancel }) => {
    if (!onCancel) return null;
    const ReactModule = require('react');
    const { Pressable, Text: TextComponent } = require('react-native');
    return ReactModule.createElement(
      Pressable,
      { accessibilityRole: 'button', accessibilityLabel: 'Cancel Request', onPress: onCancel },
      ReactModule.createElement(TextComponent, null, 'Cancel Request'),
    );
  },
  personFrom: () => ({}),
}));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({ colors: { background: 'white', surface: 'white', border: 'gray' } }),
}));

function renderScreen() {
  let tree;
  act(() => {
    tree = renderer.create(<JobTrackingScreen />);
  });
  return tree;
}

describe('JobTrackingScreen cancellation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {
      jobId: 'qs:request-1',
      job: {
        id: 'qs:request-1',
        code: 'QS-1',
        title: 'Electrician · Wire fix',
        status: 'assigned',
        source: 'quick_service',
      },
    };
    customerApi.serviceCancellationEstimate.mockResolvedValue({
      cancellationEstimate: {
        amount: 140,
        baseAmount: 699,
        baseDescription: 'fixed service charge plus priority extra charge',
        feePercent: 20,
        lifecycleStatus: 'assigned',
        stageLabel: 'Specialist assigned',
      },
    });
    customerApi.cancelServiceRequest.mockResolvedValue({});
  });

  it('shows the server-calculated lifecycle fee and confirms that exact fee', async () => {
    const tree = renderScreen();
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Cancel Request' }).props.onPress();
    });

    expect(customerApi.serviceCancellationEstimate).toHaveBeenCalledWith('request-1');
    const confirmationText = tree.root.findAllByType(Text)
      .map((node) => String(node.props.children))
      .join(' ');
    expect(confirmationText).toContain('Specialist assigned');
    expect(confirmationText).toContain('₹140');
    expect(confirmationText).toContain('20%');

    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });
    expect(customerApi.cancelServiceRequest).toHaveBeenCalledWith('request-1', {
      note: 'Cancelled by customer from job tracking.',
      confirmCancellationFee: true,
      expectedCancellationFee: 140,
      expectedCancellationFeePercent: 20,
      expectedCancellationBaseAmount: 699,
      expectedCancellationStatus: 'assigned',
    });
    act(() => tree.unmount());
  });

  it('requires a new confirmation when the server reports a changed fee', async () => {
    const updatedEstimate = {
      amount: 210,
      baseAmount: 699,
      baseDescription: 'fixed service charge plus priority extra charge',
      feePercent: 30,
      lifecycleStatus: 'in_progress',
      stageLabel: 'Work in progress',
    };
    const conflict = Object.assign(new Error('Fee changed'), {
      code: 'CANCELLATION_FEE_CHANGED',
      details: updatedEstimate,
    });
    customerApi.cancelServiceRequest.mockRejectedValueOnce(conflict).mockResolvedValueOnce({});
    customerApi.serviceCancellationEstimate
      .mockResolvedValueOnce({
        cancellationEstimate: {
          amount: 140,
          baseAmount: 699,
          baseDescription: 'fixed service charge plus priority extra charge',
          feePercent: 20,
          lifecycleStatus: 'assigned',
          stageLabel: 'Specialist assigned',
        },
      })
      .mockResolvedValueOnce({ cancellationEstimate: updatedEstimate });

    const tree = renderScreen();
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Cancel Request' }).props.onPress();
    });
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });

    expect(customerApi.cancelServiceRequest).toHaveBeenCalledTimes(1);
    const updatedText = tree.root.findAllByType(Text)
      .map((node) => String(node.props.children))
      .join(' ');
    expect(updatedText).toContain('₹210');
    expect(updatedText).toContain('Work in progress');

    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });
    expect(customerApi.cancelServiceRequest).toHaveBeenLastCalledWith('request-1', {
      note: 'Cancelled by customer from job tracking.',
      confirmCancellationFee: true,
      expectedCancellationFee: 210,
      expectedCancellationFeePercent: 30,
      expectedCancellationBaseAmount: 699,
      expectedCancellationStatus: 'in_progress',
    });
    act(() => tree.unmount());
  });

  it.each(['completed', 'cancelled'])('hides cancellation for %s requests', (status) => {
    mockRouteParams.job.status = status;
    const tree = renderScreen();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Cancel Request' })).toHaveLength(0);
    act(() => tree.unmount());
  });
});
