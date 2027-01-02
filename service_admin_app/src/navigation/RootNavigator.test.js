import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text as NativeText } from 'react-native';
import { RootNavigator } from './RootNavigator';

const mockAuthState = {
  status: 'authenticated',
  bootError: '',
  retry: jest.fn(),
  onboardingStatus: 'PROFILE_PENDING',
  onboarding: {
    profileCompleted: false,
    companyCompleted: false,
    sitesCompleted: false,
    profileDetailsCompleted: false,
  },
  celebrate: false,
  postAuthRoute: null,
  newCompanyRegistration: false,
  sessionRestored: false,
};

jest.mock('@react-navigation/native', () => ({
  NavigationContainer: ({ children }) => children,
}));

jest.mock('../hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('./options', () => ({
  useNavigationTheme: () => ({}),
}));

jest.mock('../screens/Splash/SplashScreen', () => ({
  SplashScreen: () => null,
}));

jest.mock('./AppNavigator', () => ({
  AppNavigator: ({ initialRouteName }) => {
    const { createElement } = require('react');
    const { Text } = require('react-native');
    return createElement(Text, null, `Dashboard: ${initialRouteName}`);
  },
}));

jest.mock('./AuthNavigator', () => ({
  AuthNavigator: () => {
    const { createElement } = require('react');
    const { Text } = require('react-native');
    return createElement(Text, null, 'Sign in');
  },
}));

jest.mock('./OnboardingNavigator', () => ({
  OnboardingNavigator: ({ initialRoute }) => {
    const { createElement } = require('react');
    const { Text } = require('react-native');
    return createElement(Text, null, `Registration: ${initialRoute}`);
  },
}));

jest.mock('../components/ProfilePendingDialog', () => ({
  ProfilePendingDialog: ({ visible }) => {
    if (!visible) return null;
    const { createElement } = require('react');
    const { Text } = require('react-native');
    return createElement(Text, null, 'Pending profile popup');
  },
}));

jest.mock('../components/ui/Modal', () => ({
  Modal: () => null,
}));

describe('RootNavigator registration handoff', () => {
  beforeEach(() => {
    Object.assign(mockAuthState, {
      status: 'authenticated',
      onboardingStatus: 'PROFILE_PENDING',
      onboarding: {
        profileCompleted: false,
        companyCompleted: false,
        sitesCompleted: false,
        profileDetailsCompleted: false,
      },
      celebrate: false,
      postAuthRoute: null,
      newCompanyRegistration: false,
      sessionRestored: false,
    });
  });

  it('opens Dashboard and the pending-profile popup after personal details are submitted', async () => {
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(<RootNavigator />);
    });
    const getText = (value) => renderer.root.findAllByType(NativeText)
      .find((node) => node.props.children === value);
    expect(getText('Registration: PersonalDetails')).toBeTruthy();

    await act(async () => {
      Object.assign(mockAuthState, {
        onboardingStatus: 'COMPANY_PENDING',
        onboarding: {
          profileCompleted: true,
          companyCompleted: false,
          sitesCompleted: false,
          profileDetailsCompleted: false,
        },
      });
      renderer.update(<RootNavigator />);
    });

    expect(getText('Dashboard: Dashboard')).toBeTruthy();
    expect(getText('Pending profile popup')).toBeTruthy();
    act(() => renderer.unmount());
  });
});
