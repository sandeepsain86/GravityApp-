import React from 'react';
import { Text } from 'react-native';
import { act, create } from 'react-test-renderer';

const mockListSites = jest.fn();
const mockRoute = { name: 'Sites' };
const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: () => true,
};
const mockAuth = {
  company: { id: 'company-1', city: 'Jaipur' },
  onboardingStatus: 'COMPANY_COMPLETED',
  refreshAccount: jest.fn(),
  user: { role: 'company_admin' },
  newCompanyRegistration: false,
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));

jest.mock('../../api/resources', () => ({
  siteApi: {
    list: mockListSites,
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    setPrimary: jest.fn(),
  },
}));

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accentText: '#00aacc',
      background: '#ffffff',
      border: '#cccccc',
      cardSoft: '#f5f5f5',
      danger: '#cc0000',
      primary: '#0066cc',
      primaryLight: '#eaf2ff',
      surface: '#ffffff',
      success: '#008800',
      text: '#111111',
      textTertiary: '#666666',
      warning: '#aa6600',
    },
    radius: { button: 12, card: 16 },
    type: {
      body: {},
      heading: {},
      label: {},
      muted: {},
    },
    reduceMotion: true,
  }),
}));

jest.mock('../../components/Screen', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    Screen: ({ header, children, footer }) => ReactModule.createElement(
      View,
      null,
      header,
      children,
      footer,
    ),
  };
});

jest.mock('../../components/AppBar', () => {
  const ReactModule = require('react');
  const { Text: NativeText } = require('react-native');
  return {
    AppBar: ({ title }) => ReactModule.createElement(NativeText, null, title),
  };
});

jest.mock('../../components/Banner', () => ({
  Banner: () => null,
}));

jest.mock('../../components/Button', () => {
  const ReactModule = require('react');
  const { Text: NativeText } = require('react-native');
  return {
    Button: ({ title, onPress }) => ReactModule.createElement(NativeText, { onPress }, title),
  };
});

jest.mock('../../components/BrandMark', () => ({
  BrandMark: () => null,
}));

jest.mock('../../components/EmptyState', () => {
  const ReactModule = require('react');
  const { Text: NativeText, View } = require('react-native');
  return {
    EmptyState: ({ title, message, action }) => ReactModule.createElement(
      View,
      null,
      ReactModule.createElement(NativeText, null, title),
      ReactModule.createElement(NativeText, null, message),
      action,
    ),
  };
});

jest.mock('../../components/forms/SiteForm', () => {
  const ReactModule = require('react');
  const { Text: NativeText } = require('react-native');
  return {
    SiteForm: ({ submitLabel, lockPrimary }) => ReactModule.createElement(
      NativeText,
      { testID: 'site-form' },
      `${submitLabel}:${lockPrimary}`,
    ),
  };
});

jest.mock('../../components/ProgressHeader', () => ({
  ProgressHeader: () => null,
}));

jest.mock('../../components/Skeleton', () => ({
  SkeletonStack: () => null,
}));

jest.mock('../../components/ui/LocationCard', () => ({
  LocationCard: () => null,
}));

jest.mock('../../components/ui/Modal', () => ({
  ConfirmDialog: () => null,
}));

jest.mock('../../components/ui/StatusBadge', () => ({
  StatusBadge: () => null,
}));

const { SitesScreen } = require('./SitesScreen');

describe('SitesScreen first-site onboarding', () => {
  let tree;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRoute.name = 'Sites';
    mockListSites.mockResolvedValue({ sites: [] });
  });

  afterEach(() => {
    if (tree) act(() => tree.unmount());
    tree = null;
  });

  async function renderScreen() {
    await act(async () => {
      tree = create(<SitesScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it('opens the first site form directly when no site exists', async () => {
    await renderScreen();

    expect(mockListSites).toHaveBeenCalledWith('company-1');
    expect(tree.root.findByProps({ testID: 'site-form' }).props.children).toBe('Add site:true');
    expect(tree.root.findAllByType(Text).some((node) => (
      node.props.children === 'No sites yet'
    ))).toBe(false);
  });

  it('shows existing sites and the add-site action when a site already exists', async () => {
    mockListSites.mockResolvedValue({
      sites: [{
        id: 'site-1',
        siteName: 'Jaipur Factory',
        fullAddress: 'Industrial Area',
        siteType: 'plant',
        isPrimary: true,
        status: 'active',
        latitude: null,
        longitude: null,
      }],
    });

    await renderScreen();

    expect(tree.root.findAllByProps({ testID: 'site-form' })).toHaveLength(0);
    expect(tree.root.findAllByType(Text).some((node) => (
      node.props.children === 'Jaipur Factory'
    ))).toBe(true);
    expect(tree.root.findAllByType(Text).some((node) => (
      node.props.children === '+ Add Another Site'
    ))).toBe(true);
  });

  it('keeps the empty state in the saved-sites management route', async () => {
    mockRoute.name = 'SitesList';

    await renderScreen();

    expect(tree.root.findAllByProps({ testID: 'site-form' })).toHaveLength(0);
    expect(tree.root.findAllByType(Text).some((node) => (
      node.props.children === 'No sites yet'
    ))).toBe(true);
  });
});
