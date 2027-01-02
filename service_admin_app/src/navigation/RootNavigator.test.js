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
  company: null,
  refreshAccount: jest.fn(),
  logout: jest.fn(),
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
  Modal: ({ visible, title, description, children, primaryAction, secondaryAction }) => {
    if (!visible) return null;
    const { createElement } = require('react');
    const { Text, View } = require('react-native');
    return createElement(
      View,
      null,
      createElement(Text, null, title),
      createElement(Text, null, description),
      children,
      primaryAction ? createElement(Text, null, primaryAction.label) : null,
      secondaryAction ? createElement(Text, null, secondaryAction.label) : null,
    );
  },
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
      company: null,
      refreshAccount: jest.fn(),
      logout: jest.fn(),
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

  it('shows company approval status instead of opening the dashboard while approval is pending', async () => {
    Object.assign(mockAuthState, {
      onboardingStatus: 'ONBOARDING_COMPLETED',
      onboarding: {
        profileCompleted: true,
        companyCompleted: true,
        sitesCompleted: true,
        profileDetailsCompleted: true,
      },
      company: { approvalStatus: 'pending', approvalReason: 'Documents are being reviewed.' },
    });

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(<RootNavigator />);
    });
    const getText = (value) => renderer.root.findAllByType(NativeText)
      .find((node) => node.props.children === value);
    expect(getText('Company approval pending')).toBeTruthy();
    expect(getText('Documents are being reviewed.')).toBeTruthy();
    expect(getText('Check status')).toBeTruthy();
    expect(getText('Sign out')).toBeTruthy();
    expect(getText('Dashboard: Dashboard')).toBeFalsy();
    act(() => renderer.unmount());
  });

  it('keeps the profile form available while pending-company profile details still need submission', async () => {
    Object.assign(mockAuthState, {
      onboardingStatus: 'ONBOARDING_COMPLETED',
      onboarding: {
        profileCompleted: true,
        companyCompleted: true,
        sitesCompleted: true,
        profileDetailsCompleted: false,
      },
      company: { approvalStatus: 'pending' },
    });

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(<RootNavigator />);
    });
    const getText = (value) => renderer.root.findAllByType(NativeText)
      .find((node) => node.props.children === value);
    expect(getText('Pending profile popup')).toBeTruthy();
    expect(getText('Company approval pending')).toBeFalsy();
    expect(getText('Dashboard: Dashboard')).toBeFalsy();
    act(() => renderer.unmount());
  });
});
