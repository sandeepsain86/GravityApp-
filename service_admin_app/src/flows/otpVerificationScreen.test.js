import React from 'react';
import { act, create } from 'react-test-renderer';
import { Text } from 'react-native';
import { OTPVerificationScreen } from '../screens/auth/OTP/OTPVerificationScreen';

const mockRouteParams = {
  phone: '9876543210',
  purpose: 'login',
  expiresIn: 300,
  cooldownSeconds: 30,
  devOtp: '482910',
};
const mockSendOtp = jest.fn();
const mockVerifyOtp = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn() }),
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('../config/demoMode', () => ({ DEMO_MODE_ENABLED: true }));

jest.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ sendOtp: mockSendOtp, verifyOtp: mockVerifyOtp }),
}));

jest.mock('../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      primary: '#000000',
      borderStrong: '#000000',
      surface: '#ffffff',
      primaryLight: '#eeeeee',
      text: '#000000',
      muted: '#555555',
      danger: '#ff0000',
      accentText: '#0000ff',
    },
    radius: { input: 8 },
    type: { display: {}, muted: {}, title: {}, small: {} },
  }),
}));

jest.mock('../components/AppBar', () => ({ AppBar: () => null }));
jest.mock('../components/Banner', () => ({ Banner: () => null }));
jest.mock('../components/Button', () => ({ Button: () => null }));
jest.mock('../components/Screen', () => ({
  Screen: ({ children }) => <>{children}</>,
}));

describe('OTPVerificationScreen server-provided OTP', () => {
  it('displays and fills a server-provided test OTP in the demo build', () => {
    let tree;
    act(() => {
      tree = create(<OTPVerificationScreen />);
    });

    expect(tree.root.findByProps({ accessibilityLabel: 'Fill development OTP' })).toBeTruthy();
    expect(
      tree.root.findAllByType(Text).some((node) =>
        String(node.props.children).includes('Development OTP (Testing Only):')
      )
    ).toBe(true);
    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'Fill development OTP' }).props.onPress();
    });

    expect(tree.root.findByProps({ accessibilityLabel: 'OTP' }).props.value).toBe('482910');
    act(() => tree.unmount());
  });

  it('does not use a fixed demo OTP when the backend response omits one', () => {
    const originalDevOtp = mockRouteParams.devOtp;
    mockRouteParams.devOtp = '';
    try {
      let tree;
      act(() => {
        tree = create(<OTPVerificationScreen />);
      });

      expect(tree.root.findAllByProps({ accessibilityLabel: 'Fill development OTP' })).toHaveLength(0);
      act(() => tree.unmount());
    } finally {
      mockRouteParams.devOtp = originalDevOtp;
    }
  });
});
