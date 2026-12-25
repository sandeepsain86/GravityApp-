import React from 'react';
import { act, create } from 'react-test-renderer';

const mockNavigation = { navigate: jest.fn() };
const mockRoute = { name: 'Profile' };
const mockCompanyMine = jest.fn();
const mockVerifyEmail = jest.fn();
const mockResendVerification = jest.fn();
const mockAuth = {
  user: { id: 'user-1', fullName: 'Test User', role: 'SITE_ENGINEER' },
  company: null,
  onboardingStatus: 'PROFILE_PENDING',
  refreshAccount: jest.fn(),
  applyAccount: jest.fn(),
  logout: jest.fn(),
  newCompanyRegistration: false,
  verifyEmail: (...args) => mockVerifyEmail(...args),
  resendVerification: (...args) => mockResendVerification(...args),
};
const mockCreateProfile = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));

jest.mock('../../api/resources', () => ({
  companyApi: { mine: (...args) => mockCompanyMine(...args) },
  profileApi: { create: (...args) => mockCreateProfile(...args) },
}));

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {},
    space: {},
    type: { display: {}, muted: {} },
    scheme: 'light',
  }),
}));

jest.mock('../../constants/catalog', () => ({
  roleLabel: () => 'Site Engineer',
}));

jest.mock('../../flows/useCatalog', () => ({
  useCatalog: () => undefined,
}));

jest.mock('../../flows/useCompanySites', () => ({
  useCompanySites: () => ({ sites: [] }),
}));

jest.mock('../../utils/pickPhoto', () => ({
  pickProfilePhoto: jest.fn(),
}));

jest.mock('../../components/Screen', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    Screen: ({ header, children }) => ReactModule.createElement(View, null, header, children),
  };
});

jest.mock('../../components/AppBar', () => {
  const ReactModule = require('react');
  const { Text } = require('react-native');
  return {
    AppBar: ({ title }) => ReactModule.createElement(Text, null, title),
  };
});

jest.mock('../../components/ProgressHeader', () => ({
  ProgressHeader: () => null,
}));

jest.mock('../../components/Glyph', () => ({
  Glyph: () => null,
}));

jest.mock('../../components/ui/Avatar', () => ({
  Avatar: () => null,
}));

jest.mock('../../components/ui/Card', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    Card: ({ children }) => ReactModule.createElement(View, null, children),
  };
});

jest.mock('../../components/ui/PhotoPreviewGrid', () => ({
  ImagePreviewModal: () => null,
}));

jest.mock('../../components/ui/ListItem', () => ({
  ListItem: () => null,
}));

jest.mock('../../components/Button', () => {
  const ReactModule = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    Button: ({ title, onPress }) => ReactModule.createElement(
      Pressable,
      { accessibilityRole: 'button', accessibilityLabel: title, onPress },
      ReactModule.createElement(Text, null, title),
    ),
  };
});

jest.mock('../../components/Banner', () => ({
  Banner: ({ message }) => {
    if (!message) return null;
    const ReactModule = require('react');
    const { Text } = require('react-native');
    return ReactModule.createElement(Text, null, message);
  },
}));

jest.mock('../../components/TextField', () => {
  const ReactModule = require('react');
  const { TextInput } = require('react-native');
  return {
    TextField: ({ label, ...props }) => ReactModule.createElement(
      TextInput,
      { accessibilityLabel: label, ...props },
    ),
  };
});

jest.mock('../../components/forms/ProfileForm', () => {
  const ReactModule = require('react');
  const { Text } = require('react-native');
  return {
    ProfileForm: ({ onSubmit }) => ReactModule.createElement(
      Text,
      {
        testID: 'profile-submit',
        onPress: () => onSubmit({
          fullName: 'Test User',
          email: '',
          role: 'SITE_ENGINEER',
          secondaryPhone: '',
        }),
      },
      'Complete',
    ),
  };
});

const { ProfileScreen } = require('./ProfileScreen');

describe('ProfileScreen onboarding', () => {
  let tree;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRoute.name = 'Profile';
    mockAuth.user = { id: 'user-1', fullName: 'Test User', role: 'SITE_ENGINEER' };
    mockCreateProfile.mockResolvedValue({ user: mockAuth.user });
    mockAuth.refreshAccount.mockResolvedValue({ onboardingStatus: 'PROFILE_PENDING' });
    mockCompanyMine.mockResolvedValue({ companies: [] });
    mockVerifyEmail.mockResolvedValue({ emailVerified: true });
    mockResendVerification.mockResolvedValue({
      alreadyVerified: false,
      message: 'A new verification token has been sent.',
    });
  });

  afterEach(() => {
    if (tree) act(() => tree.unmount());
    tree = null;
  });

  it('continues to company details after saving a profile', async () => {
    await act(async () => {
      tree = create(<ProfileScreen />);
    });

    await act(async () => {
      await tree.root.findByProps({ testID: 'profile-submit' }).props.onPress();
    });

    expect(mockCreateProfile).toHaveBeenCalledTimes(1);
    expect(mockAuth.refreshAccount).toHaveBeenCalledTimes(1);
    expect(mockNavigation.navigate).toHaveBeenCalledWith('CompanyDetails');
  });

  it('shows an error instead of rendering malformed company data', async () => {
    mockRoute.name = 'ProfileSettings';
    mockCompanyMine.mockResolvedValue({ companies: { id: 'company-1' } });

    await act(async () => {
      tree = create(<ProfileScreen />);
    });

    expect(tree.root.findAll((node) => node.children.includes(
      'Could not show all companies because the server returned invalid company data.',
    ))).toHaveLength(1);
  });

  it('lets an unverified user submit the 6-digit OTP from the email', async () => {
    mockRoute.name = 'ProfileSettings';
    mockAuth.user = {
      id: 'user-1',
      fullName: 'Test User',
      role: 'SITE_ENGINEER',
      email: 'test@example.com',
      emailVerified: false,
    };
    const otp = '482910';

    await act(async () => {
      tree = create(<ProfileScreen />);
    });
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Email verification OTP' })
        .props.onChangeText(otp);
    });
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Verify email' }).props.onPress();
    });

    expect(mockVerifyEmail).toHaveBeenCalledWith(otp);
    expect(tree.root.findAll((node) => node.children.includes('Your email has been verified.'))).toHaveLength(1);
  });
});
