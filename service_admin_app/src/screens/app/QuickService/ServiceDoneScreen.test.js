import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { customerApi } from '../../../api/resources';
import { ServiceDoneScreen } from './ServiceDoneScreen';

let mockRouteParams;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ getParent: () => null, navigate: jest.fn() }),
  useRoute: () => ({ params: mockRouteParams }),
  useFocusEffect: jest.fn(),
}));

jest.mock('../../../api/resources', () => ({
  customerApi: {
    serviceCancellationEstimate: jest.fn(),
    cancelServiceRequest: jest.fn(),
    serviceRequest: jest.fn(),
    servicePayment: jest.fn(),
    serviceSignoffOtp: jest.fn(),
    serviceNearbyPartners: jest.fn(),
    serviceRating: jest.fn(),
    decideServiceQuote: jest.fn(),
    completeDemoServicePayment: jest.fn(),
    completeDemoServiceTravelPayment: jest.fn(),
    createServicePaymentLink: jest.fn(),
    submitServiceRating: jest.fn(),
  },
}));

jest.mock('../../../components/Button', () => ({
  Button: ({ title, onPress }) => {
    const ReactModule = require('react');
    const { Pressable: PressableComponent, Text: TextComponent } = require('react-native');
    return ReactModule.createElement(
      PressableComponent,
      { accessibilityLabel: title, onPress },
      ReactModule.createElement(TextComponent, null, title),
    );
  },
}));

jest.mock('../../../components/FlowScreen', () => ({
  FlowScreen: ({ children, footer, onRefresh }) => {
    const ReactModule = require('react');
    const { Pressable: PressableComponent, View: ViewComponent } = require('react-native');
    return ReactModule.createElement(
      ViewComponent,
      null,
      ReactModule.createElement(
        PressableComponent,
        { accessibilityLabel: 'Refresh service', onPress: onRefresh },
      ),
      children,
      footer,
    );
  },
}));

jest.mock('../../../components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible, title, children, footer }) => {
    if (!visible) return null;
    const ReactModule = require('react');
    const { Text: TextComponent, View: ViewComponent } = require('react-native');
    return ReactModule.createElement(
      ViewComponent,
      null,
      ReactModule.createElement(TextComponent, null, title),
      children,
      footer,
    );
  },
}));

jest.mock('../../../components/RequestSuccessPopup', () => ({
  RequestSuccessPopup: ({ visible, title, reference, onOk }) => {
    if (!visible) return null;
    const ReactModule = require('react');
    const { Pressable: PressableComponent, Text: TextComponent, View: ViewComponent } = require('react-native');
    return ReactModule.createElement(
      ViewComponent,
      null,
      ReactModule.createElement(TextComponent, null, title),
      reference ? ReactModule.createElement(TextComponent, null, reference) : null,
      ReactModule.createElement(
        PressableComponent,
        { accessibilityLabel: 'OK', onPress: onOk },
        ReactModule.createElement(TextComponent, null, 'OK'),
      ),
    );
  },
}));

jest.mock('../../../components/EmptyState', () => ({ EmptyState: () => null }));
jest.mock('../../../components/Facts', () => ({ Facts: () => null }));
jest.mock('../../../components/ui/StatusBadge', () => ({ StatusBadge: () => null }));
jest.mock('../../../components/tracking/ServicePartnerMap', () => ({
  ServicePartnerMap: () => {
    const ReactModule = require('react');
    const { Text: TextComponent } = require('react-native');
    return ReactModule.createElement(TextComponent, null, 'Energy Hub map');
  },
}));
jest.mock('../../../components/tracking/JobMessagesPanel', () => ({
  JobMessagesPanel: () => {
    const ReactModule = require('react');
    const { Text: TextComponent } = require('react-native');
    return ReactModule.createElement(TextComponent, null, 'Private job messages');
  },
}));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({
    type: { display: {}, muted: {}, body: {} },
    colors: { success: 'green', surface: 'white', border: 'gray', text: 'black' },
  }),
}));

const request = {
  id: 'request-1',
  requestNumber: 'QS-1',
  status: 'assigned',
  statusLabel: 'Specialist assigned',
  marketplacePartnerAssigned: true,
  siteName: 'Plant 1',
  companyName: 'Example Industries',
  selections: [],
  answers: [],
};

const estimate = {
  amount: 24,
  totalBillableDistanceKm: 2,
  trackingQuality: 'verified',
};

function renderScreen() {
  let tree;
  act(() => {
    tree = renderer.create(<ServiceDoneScreen />);
  });
  return tree;
}

describe('ServiceDoneScreen cancellation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {
      serviceRequest: request,
      confirmation: { requestNumber: 'QS-1', serviceRequestId: 'request-1' },
    };
    customerApi.serviceCancellationEstimate.mockResolvedValue({ cancellationEstimate: estimate });
    customerApi.cancelServiceRequest.mockResolvedValue({
      serviceRequest: { ...request, status: 'cancelled', statusLabel: 'Cancelled' },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the live estimate and sends the customer-confirmed amount', async () => {
    const tree = renderScreen();
    const cancelAction = tree.root.findByProps({ accessibilityLabel: 'Cancel request' });
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Private job messages')).toBe(true);
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Energy Hub map')).toBe(true);

    await act(async () => {
      await cancelAction.props.onPress();
    });

    expect(customerApi.serviceCancellationEstimate).toHaveBeenCalledWith('request-1');
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Cancel request?')).toBe(true);
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('₹24'))).toBe(true);

    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });

    expect(customerApi.cancelServiceRequest).toHaveBeenCalledWith('request-1', {
      note: 'Cancelled by customer from Quick Service.',
      confirmCancellationFee: true,
      expectedCancellationFee: 24,
    });
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('Cancelled'))).toBe(true);
    act(() => tree.unmount());
  });

  it('keeps the request when the customer dismisses the cancellation popup', async () => {
    const tree = renderScreen();
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Cancel request' }).props.onPress();
    });
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Keep request' }).props.onPress();
    });
    expect(customerApi.cancelServiceRequest).not.toHaveBeenCalled();
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Cancel request?')).toBe(false);
    act(() => tree.unmount());
  });

  it('opens the celebration popup after the request is created and closes on OK', async () => {
    const tree = renderScreen();
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Request created!')).toBe(true);
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'OK' }).props.onPress();
    });
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Request created!')).toBe(false);
    act(() => tree.unmount());
  });

  it('asks the customer to confirm again when the tracked travel estimate changes', async () => {
    const changedEstimate = { ...estimate, amount: 36, totalBillableDistanceKm: 3 };
    const conflict = Object.assign(new Error('Estimate changed'), {
      code: 'CANCELLATION_FEE_CHANGED',
      details: changedEstimate,
    });

    customerApi.cancelServiceRequest
      .mockRejectedValueOnce(conflict)
      .mockResolvedValueOnce({
        serviceRequest: { ...request, status: 'cancelled', statusLabel: 'Cancelled' },
      });
    const tree = renderScreen();
    const cancelAction = tree.root.findByProps({ accessibilityLabel: 'Cancel request' });

    await act(async () => {
      await cancelAction.props.onPress();
    });
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });

    expect(customerApi.cancelServiceRequest).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('₹36'))).toBe(true);
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('travel estimate changed'))).toBe(true);
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Confirm cancellation' }).props.onPress();
    });

    expect(customerApi.cancelServiceRequest).toHaveBeenLastCalledWith('request-1', {
      note: 'Cancelled by customer from Quick Service.',
      confirmCancellationFee: true,
      expectedCancellationFee: 36,
    });
    act(() => tree.unmount());
  });

  it('shows the customer sign-off OTP after the partner requests it', async () => {
    mockRouteParams.serviceRequest = {
      ...request,
      status: 'in_progress',
      marketplaceJobStage: 'photos_done',
    };
    customerApi.serviceRequest.mockResolvedValue({
      serviceRequest: mockRouteParams.serviceRequest,
    });
    customerApi.servicePayment.mockResolvedValue({
      payment: { status: 'paid', amount: 1250, demo: true },
    });
    customerApi.serviceSignoffOtp.mockResolvedValue({ signoffOtp: '482193' });
    const tree = renderScreen();

    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Refresh service' }).props.onPress();
      await Promise.resolve();
    });

    expect(customerApi.serviceSignoffOtp).toHaveBeenCalledWith('request-1');
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === '482193')).toBe(true);
    act(() => tree.unmount());
  });

  it('lets the customer decline the estimate as a service cancellation', async () => {
    mockRouteParams.serviceRequest = {
      ...request,
      status: 'in_progress',
      quote: {
        id: 'quote-1',
        revision: 1,
        status: 'pending_customer',
        serviceCharge: 1000,
        partsTotal: 251,
        subtotalAmount: 1251,
        gstRate: 18,
        gstAmount: 225.18,
        totalAmount: 1476.18,
        parts: [{ name: 'Cooling fan', quantity: 2, unitCost: 125.5, lineTotal: 251 }],
      },
      tripEstimate: { visitEstimateAmount: 238, minimumVisitFee: 200, perKmRate: 12 },
    };
    customerApi.decideServiceQuote.mockResolvedValue({
      serviceRequest: {
        ...mockRouteParams.serviceRequest,
        marketplaceJobStage: 'customer_declined',
        tripFeeStatus: 'payment_due',
        tripFeeAmount: 224,
        quote: { revision: 1, status: 'rejected', parts: [] },
      },
    });
    const tree = renderScreen();
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'GST (18%)')).toBe(true);
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('₹1,476.18'))).toBe(true);
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).toLowerCase().includes('only the visit/travel fee'))).toBe(true);
    const decline = tree.root.findByProps({ accessibilityLabel: 'Decline · pay visit/travel fee only' });

    await act(async () => decline.props.onPress());

    expect(customerApi.decideServiceQuote).toHaveBeenCalledWith('request-1', { decision: 'reject' });
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('server calculated a visit and travel fee'))).toBe(true);
    act(() => tree.unmount());
  });

  it('lets the customer approve the pending estimate and continues with the updated status', async () => {
    mockRouteParams.serviceRequest = {
      ...request,
      status: 'in_progress',
      quote: {
        id: 'quote-approve',
        revision: 1,
        status: 'pending_customer',
        serviceCharge: 1000,
        partsTotal: 251,
        subtotalAmount: 1251,
        gstRate: 18,
        gstAmount: 225.18,
        totalAmount: 1476.18,
        parts: [{ name: 'Cooling fan', quantity: 2, unitCost: 125.5, lineTotal: 251 }],
      },
    };
    customerApi.decideServiceQuote.mockResolvedValue({
      serviceRequest: {
        ...mockRouteParams.serviceRequest,
        marketplaceJobStage: 'parts_used',
        quote: { ...mockRouteParams.serviceRequest.quote, status: 'approved' },
      },
    });
    const tree = renderScreen();

    await act(async () => tree.root.findByProps({ accessibilityLabel: 'Approve estimate' }).props.onPress());

    expect(customerApi.decideServiceQuote).toHaveBeenCalledWith('request-1', { decision: 'approve' });
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Estimate approved. The partner can continue the work.')).toBe(true);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Decline · pay visit/travel fee only' })).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('opens the detailed estimate popup automatically when a partner quote is pending', () => {
    mockRouteParams.serviceRequest = {
      ...request,
      status: 'in_progress',
      quote: {
        id: 'quote-2',
        revision: 2,
        status: 'pending_customer',
        serviceCharge: 500,
        partsTotal: 100,
        subtotalAmount: 600,
        gstRate: 18,
        gstAmount: 108,
        totalAmount: 708,
        parts: [{ name: 'Fuse', quantity: 2, unitCost: 50, lineTotal: 100 }],
      },
      tripEstimate: { visitEstimateAmount: 224, minimumVisitFee: 200, perKmRate: 12 },
    };
    const tree = renderScreen();

    expect(tree.root.findAllByProps({ accessibilityLabel: 'Approve estimate' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Decline · pay visit/travel fee only' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByType(Text).some((node) =>
      String(node.props.children).includes('Total payable if approved'))).toBe(true);
    act(() => tree.unmount());
  });
});
