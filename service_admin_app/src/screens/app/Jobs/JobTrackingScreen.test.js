import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { customerApi } from '../../../api/resources';
import { JobTrackingScreen } from './JobTrackingScreen';

let mockRouteParams;
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn(), navigate: mockNavigate }),
  useRoute: () => ({ name: 'JobTracking', params: mockRouteParams }),
  useFocusEffect: jest.fn(),
}));

jest.mock('../../../api/resources', () => ({
  customerApi: {
    serviceCancellationEstimate: jest.fn(),
    cancelServiceRequest: jest.fn(),
    serviceRequest: jest.fn(),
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
        status: 'searching',
        source: 'quick_service',
      },
    };
    customerApi.serviceRequest.mockResolvedValue({
      serviceRequest: mockRouteParams.job,
    });
    customerApi.serviceLiveLocation.mockResolvedValue({ location: null, stale: true });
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

  it('offers free cancellation before provider acceptance', async () => {
    const tree = renderScreen();
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Cancel Request' }).props.onPress();
    });

    expect(customerApi.serviceCancellationEstimate).not.toHaveBeenCalled();
    const confirmationText = tree.root.findAllByType(Text)
      .map((node) => String(node.props.children))
      .join(' ');
    expect(confirmationText).toContain('Free cancellation before provider acceptance.');
    expect(confirmationText).toContain('₹0');

    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });
    expect(customerApi.cancelServiceRequest).toHaveBeenCalledWith('request-1', {
      note: 'Cancelled by customer from job tracking.',
      confirmCancellationFee: true,
      expectedCancellationFee: 0,
      expectedCancellationFeePercent: 0,
      expectedCancellationBaseAmount: 0,
      expectedCancellationStatus: 'searching',
    });
    act(() => tree.unmount());
  });

  it('routes assigned service cancellation through Help & Support', async () => {
    mockRouteParams.job.status = 'assigned';
    const tree = renderScreen();
    await act(async () => {
      const helpText = tree.root.findAllByType(Text)
        .find((node) => node.props.children === 'Need help with this service?');
      let button = helpText;
      while (button && typeof button.props.onPress !== 'function') button = button.parent;
      button.props.onPress();
    });
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Cancel Request' })).toHaveLength(0);
    expect(mockNavigate).toHaveBeenCalledWith('HelpSupport', { activeRequestId: 'request-1' });
    expect(customerApi.cancelServiceRequest).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it.each(['completed', 'cancelled'])('hides cancellation for %s requests', (status) => {
    mockRouteParams.job.status = status;
    const tree = renderScreen();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Cancel Request' })).toHaveLength(0);
    act(() => tree.unmount());
  });
});
