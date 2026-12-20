import React from 'react';
import { Text } from 'react-native';
import { act, create } from 'react-test-renderer';

const mockRequest = {
  id: 'service-request-1',
  requestNumber: 'QS-2026-001',
  status: 'completed',
  categoryName: 'Electrician',
  selections: [],
  answers: [],
};
const mockRouteParams = {
  serviceRequest: mockRequest,
  confirmation: {
    requestNumber: mockRequest.requestNumber,
    serviceRequestId: mockRequest.id,
  },
};
const mockCustomerApi = {
  serviceRequest: jest.fn(),
  servicePayment: jest.fn(),
  serviceRating: jest.fn(),
  submitServiceRating: jest.fn(),
};

jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  return {
    useNavigation: () => ({ getParent: () => null, navigate: jest.fn() }),
    useRoute: () => ({ params: mockRouteParams }),
    useFocusEffect: (callback) => ReactActual.useEffect(callback, [callback]),
  };
});

jest.doMock('../api/resources', () => ({ customerApi: mockCustomerApi }));
jest.mock('../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      text: '#111111',
      surface: '#ffffff',
      border: '#cccccc',
      danger: '#cc0000',
      primary: '#f36b3d',
      primaryDark: '#df542b',
      textOnPrimary: '#ffffff',
      surfaceSecondary: '#fff0e8',
      borderStrong: '#aaaaaa',
      orange: '#f36b3d',
      dangerSolid: '#cc0000',
      successSolid: '#17834b',
      onAccent: '#ffffff',
      onDanger: '#ffffff',
    },
    radius: { button: 8, pill: 999 },
    type: { body: {}, button: {}, display: {}, muted: {} },
  }),
}));
jest.mock('../components/FlowScreen', () => ({
  FlowScreen: ({ children }) => <>{children}</>,
}));
jest.mock('../components/EmptyState', () => ({ EmptyState: () => null }));
jest.mock('../components/Facts', () => ({ Facts: () => null }));
jest.mock('../components/ui/StatusBadge', () => ({ StatusBadge: () => null }));
jest.mock('../components/tracking/ServicePartnerMap', () => ({ ServicePartnerMap: () => null }));
jest.mock('../components/tracking/JobMessagesPanel', () => ({ JobMessagesPanel: () => null }));

const { ServiceDoneScreen } = require('../screens/app/QuickService/ServiceDoneScreen');

describe('ServiceDoneScreen customer rating', () => {
  let tree;

  beforeEach(() => {
    jest.clearAllMocks();

    mockCustomerApi.serviceRequest.mockResolvedValue({ serviceRequest: mockRequest });
    mockCustomerApi.servicePayment.mockResolvedValue({ payment: { status: 'paid' } });
    mockCustomerApi.serviceRating.mockResolvedValue({
      eligible: true,
      rating: null,
      partnerRating: { average: 4.5, count: 2 },
    });
    mockCustomerApi.submitServiceRating.mockResolvedValue({
      eligible: true,
      alreadySubmitted: false,
      rating: { stars: 3, feedback: 'Clear communication', createdAt: '2026-12-02T00:00:00.000Z' },
    });
  });

  afterEach(() => {
    if (tree) act(() => tree.unmount());
    tree = null;
  });

  it('loads the completed-job rating form, submits selected stars and comment, then locks the review', async () => {
    await act(async () => {
      tree = create(<ServiceDoneScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockCustomerApi.serviceRequest).toHaveBeenCalledWith(mockRequest.id);
    expect(mockCustomerApi.serviceRating).toHaveBeenCalledWith(mockRequest.id);
    expect(tree.root.findAllByType(Text).some((node) => (
      Array.isArray(node.props.children)
        && node.props.children.join('') === 'Partner rating: 4.5 / 5 (2 reviews)'
    ))).toBe(true);
    const starOptions = () => tree.root.findAll((node) =>
      node.props.accessibilityRole === 'radio' && typeof node.props.onPress === 'function',
    );
    expect(starOptions()).toHaveLength(5);

    act(() => {
      starOptions()[2].props.onPress();
      tree.root.findByProps({ accessibilityLabel: 'Optional feedback' }).props.onChangeText('Clear communication');
    });

    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Submit rating' }).props.onPress();
    });

    expect(mockCustomerApi.submitServiceRating).toHaveBeenCalledWith(mockRequest.id, {
      rating: 3,
      feedback: 'Clear communication',
    });
    expect(tree.root.findAllByType(Text).some((node) =>
      node.props.children === 'Thanks for your feedback. You have already rated this completed job.',
    )).toBe(true);


  });
});
