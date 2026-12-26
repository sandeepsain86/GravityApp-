import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { RegisterScreen } from './RegisterScreen';

const mockSendOtp = jest.fn();
const mockNavigation = { goBack: jest.fn(), navigate: jest.fn(), replace: jest.fn() };

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
}));
jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ sendOtp: mockSendOtp }),
}));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accentText: '#06c',
      border: '#ccc',
      onAccent: '#fff',
      primary: '#06c',
      primaryLight: '#def',
      surface: '#fff',
      surfaceMuted: '#eee',
      text: '#111',
      textSecondary: '#666',
    },
    type: { body: {}, display: {}, small: {} },
    reduceMotion: true,
  }),
}));
jest.mock('../../../components/AuthCanvas', () => {
  const { Text: NativeText } = require('react-native');
  return {
    AuthSwitch: ({ lead, action, onPress }) => (
      <NativeText accessibilityRole="link" accessibilityLabel={action} onPress={onPress}>
        {lead} {action}
      </NativeText>
    ),
  };
});
jest.mock('../../../components/AppBar', () => ({ AppBar: () => null }));
jest.mock('../../../components/Banner', () => {
  const { Text: NativeText } = require('react-native');
  return { Banner: ({ message }) => (message ? <NativeText>{message}</NativeText> : null) };
});
jest.mock('../../../components/BrandMark', () => ({ BrandMark: () => null }));
jest.mock('../../../components/Button', () => {
  const { Text: NativeText } = require('react-native');
  return {
    Button: ({ title, onPress }) => (
      <NativeText accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>
        {title}
      </NativeText>
    ),
  };
});
jest.mock('../../../components/ProgressHeader', () => ({ ProgressHeader: () => null }));
jest.mock('../../../components/Screen', () => {
  const { View: NativeView } = require('react-native');
  return {
    Screen: ({ children, footer }) => (
      <NativeView>
        {children}
        {footer}
      </NativeView>
    ),
  };
});
jest.mock('../../../components/TextField', () => {
  const { TextInput: NativeTextInput } = require('react-native');
  return {
    TextField: ({ label, onChangeText, value }) => (
      <NativeTextInput accessibilityLabel={label} onChangeText={onChangeText} value={value} />
    ),
  };
});

describe('RegisterScreen existing account handling', () => {
  beforeEach(() => {
    mockSendOtp.mockReset();
    mockNavigation.navigate.mockReset();
    mockNavigation.replace.mockReset();
  });

  it('offers sign-in and carries the entered number when registration says it already exists', async () => {
    mockSendOtp.mockRejectedValueOnce({
      code: 'ACCOUNT_EXISTS',
      message: 'An account with this phone number already exists.',
    });

    let tree;
    await act(async () => {
      tree = renderer.create(<RegisterScreen />);
    });

    const phoneInput = tree.root.find((node) => node.props.accessibilityLabel === 'Phone number');
    const firstNameInput = tree.root.find((node) => node.props.accessibilityLabel === 'First name');
    const lastNameInput = tree.root.find((node) => node.props.accessibilityLabel === 'Last name');
    act(() => phoneInput.props.onChangeText('9876543210'));
    act(() => firstNameInput.props.onChangeText('Asha'));
    act(() => lastNameInput.props.onChangeText('Sharma'));

    const submit = tree.root.find((node) => node.props.accessibilityLabel === 'Send OTP ›');
    await act(async () => {
      await submit.props.onPress();
    });

    expect(tree.root.findAllByType(Text).some((node) => (
      node.props.children === 'This mobile number is already registered. Sign in instead.'
    ))).toBe(true);

    const signIn = tree.root.find((node) => node.props.accessibilityLabel === 'Sign in instead');
    act(() => signIn.props.onPress());
    expect(mockNavigation.replace).toHaveBeenCalledWith('Login', {
      identifierType: 'phone',
      identifier: '9876543210',
    });
    act(() => tree.unmount());
  }, 20000);

  it('requires first and last names and sends the assembled name through OTP signup', async () => {
    mockSendOtp.mockResolvedValueOnce({ expiresIn: 300, cooldownSeconds: 30 });
    let tree;
    await act(async () => {
      tree = renderer.create(<RegisterScreen />);
    });
    const submit = tree.root.find((node) => node.props.accessibilityLabel === 'Send OTP ›');
    await act(async () => submit.props.onPress());
    expect(mockSendOtp).not.toHaveBeenCalled();

    act(() => tree.root.find((node) => node.props.accessibilityLabel === 'First name').props.onChangeText('Asha'));
    act(() => tree.root.find((node) => node.props.accessibilityLabel === 'Middle name (optional)').props.onChangeText('Devi'));
    act(() => tree.root.find((node) => node.props.accessibilityLabel === 'Last name').props.onChangeText('Sharma'));
    act(() => tree.root.find((node) => node.props.accessibilityLabel === 'Phone number').props.onChangeText('9876543210'));
    await act(async () => submit.props.onPress());

    expect(mockSendOtp).toHaveBeenCalledWith(expect.objectContaining({
      phone: '+919876543210',
      fullName: 'Asha Devi Sharma',
      purpose: 'signup',
    }));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('OTPVerification', expect.objectContaining({
      phone: '+919876543210',
      fullName: 'Asha Devi Sharma',
      purpose: 'signup',
    }));
    act(() => tree.unmount());
  });
});
