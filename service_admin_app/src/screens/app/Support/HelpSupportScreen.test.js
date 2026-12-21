import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { customerApi } from '../../../api/resources';
import { HelpSupportScreen } from './HelpSupportScreen';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: { activeRequestId: 'request-1' } }),
  useFocusEffect: (callback) => require('react').useEffect(callback, [callback]),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));

jest.mock('../../../components/Banner', () => ({ Banner: () => null }));
jest.mock('../../../components/Glyph', () => ({ Glyph: () => null }));
jest.mock('../../../components/Screen', () => ({
  Screen: ({ children }) => {
    const ReactModule = require('react');
    const { View } = require('react-native');
    return ReactModule.createElement(View, null, children);
  },
}));
jest.mock('../../../components/TextField', () => ({ TextField: () => null }));
jest.mock('../../../components/ui/Modal', () => ({ Modal: () => null }));
jest.mock('../../../components/ui/SearchBar', () => ({ SearchBar: () => null }));
jest.mock('../../../api/resources', () => ({
  customerApi: {
    serviceRequests: jest.fn(),
    serviceCancellationCase: jest.fn(),
    createServiceCancellationCase: jest.fn(),
    decideServiceCancellationCase: jest.fn(),
    completeDemoServiceCancellationPayment: jest.fn(),
    submitServiceCancellationFeedback: jest.fn(),
  },
  supportApi: { assist: jest.fn(), create: jest.fn() },
}));
jest.mock('../../../constants/supportFaq', () => ({
  faqItemsFrom: () => [],
  filterFaqs: () => [],
  matchFaq: () => null,
}));
jest.mock('../../../flows/useCatalog', () => ({
  useCatalog: () => ({ groups: { faq: [] }, loading: false, error: null }),
}));
jest.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ user: { phone: '1234567890' } }) }));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accentText: 'blue',
      background: 'white',
      border: 'gray',
      borderStrong: 'gray',
      cardSoft: '#f5f5f5',
      danger: 'red',
      placeholder: 'gray',
      primary: 'blue',
      primaryLight: '#eef',
      surface: 'white',
      surfaceMuted: '#eee',
      surfaceSecondary: '#eee',
      success: 'green',
      text: 'black',
      textOnPrimary: 'white',
      textSecondary: 'gray',
      textTertiary: 'gray',
    },
    type: { title: {}, small: {}, label: {}, body: {}, muted: {} },
    radius: { button: 8, input: 8, md: 8, pill: 20 },
    space: { sm: 8 },
  }),
}));
jest.mock('../../../utils/errors', () => ({ getErrorMessage: (error) => error.message }));
jest.mock('../../../constants/supportContact', () => ({
  dialPhone: jest.fn(),
  supportPhoneFromEnv: () => '',
}));
jest.mock('../../../utils/phone', () => ({ normalizePhone: (value) => value }));
jest.mock('../../../config/demoMode', () => ({ DEMO_MODE_ENABLED: true }));

async function renderScreen() {
  let tree;
  await act(async () => {
    tree = renderer.create(<HelpSupportScreen />);
    await customerApi.serviceRequests.mock.results[0]?.value;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return tree;
}

function findButton(tree, label) {
  const button = tree.root.findAll((node) => (
    node.props.accessibilityRole === 'button'
    && typeof node.props.onPress === 'function'
    && node.findAllByType(Text).some((text) => String(text.props.children).includes(label))
  ))[0];
  if (!button) throw new Error(`Could not find a button for "${label}".`);
  return button;
}

async function pressButton(tree, label) {
  await act(async () => {
    await findButton(tree, label).props.onPress();
  });
}

describe('HelpSupportScreen cancellation settlement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    customerApi.serviceRequests.mockResolvedValue({
      items: [{
        id: 'request-1',
        requestNumber: 'QS-2026-001234',
        requestTitle: 'Panel repair',
        status: 'assigned',
        statusLabel: 'Specialist assigned',
      }],
    });
    customerApi.serviceCancellationCase.mockResolvedValue({ cancellationCase: null });
    customerApi.createServiceCancellationCase.mockResolvedValue({
      cancellationCase: {
        id: 8,
        initiatedBy: 'customer',
        status: 'awaiting_customer',
        requiresCompletionPercent: false,
        settlement: { components: { work: 200, total: 200 }, travelVerified: true },
      },
    });
    customerApi.decideServiceCancellationCase.mockResolvedValue({
      cancellationCase: {
        id: 8,
        initiatedBy: 'customer',
        status: 'awaiting_payment',
        paymentStatus: 'pending',
        settlement: { components: { work: 200, total: 200 }, travelVerified: true },
      },
    });
    customerApi.completeDemoServiceCancellationPayment.mockResolvedValue({
      cancellationCase: {
        id: 8,
        initiatedBy: 'customer',
        status: 'settled',
        paymentStatus: 'successful',
        customerSatisfactionRating: null,
        settlement: { components: { work: 200, total: 200 }, travelVerified: true },
      },
      payment: { status: 'successful', transactionReference: 'DEMO-CNL-test' },
    });
    customerApi.submitServiceCancellationFeedback.mockResolvedValue({
      cancellationCase: { id: 8, status: 'settled', customerSatisfactionRating: 5 },
    });
  });

  it('lets the customer review, pay, and leave feedback on an assigned-job settlement', async () => {
    const tree = await renderScreen();
    await pressButton(tree, 'Review cancellation settlement');
    expect(customerApi.createServiceCancellationCase).toHaveBeenCalledWith(
      'request-1',
      { reason: 'Customer requested cancellation through Help & Support.' },
    );

    await pressButton(tree, 'Proceed with cancellation');
    expect(customerApi.decideServiceCancellationCase).toHaveBeenCalledWith(
      'request-1',
      8,
      { action: 'proceed' },
    );

    await pressButton(tree, 'Simulate payment');
    expect(customerApi.completeDemoServiceCancellationPayment).toHaveBeenCalledWith(
      'request-1',
      8,
      expect.objectContaining({ simulatedResult: 'success' }),
    );

    await pressButton(tree, '5');
    await pressButton(tree, 'Submit feedback');
    expect(customerApi.submitServiceCancellationFeedback).toHaveBeenCalledWith(
      'request-1',
      8,
      { rating: 5, feedback: '' },
    );
    act(() => tree.unmount());
  });
});
