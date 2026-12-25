import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { PaymentMethodSheet } from './PaymentMethodSheet';

jest.mock('./Glyph', () => ({ Glyph: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      overlay: 'rgba(0,0,0,0.4)',
      surface: 'white',
      border: 'gray',
      text: 'black',
      textSecondary: 'gray',
      primary: 'blue',
      primaryLight: 'lightblue',
      muted: 'gray',
      onAccent: 'white',
    },
    radius: { md: 8 },
    type: { display: {}, muted: {}, heading: {}, small: {} },
  }),
}));

function labels(tree) {
  return tree.root.findAllByType(Text)
    .map((node) => React.Children.toArray(node.props.children).join(''));
}

describe('PaymentMethodSheet', () => {
  it('asks for a method, shows the matching tagline, then continues', () => {
    const onContinue = jest.fn();
    let tree;
    act(() => {
      tree = renderer.create(
        <PaymentMethodSheet
          visible
          amountLabel="₹1,250"
          onClose={jest.fn()}
          onContinue={onContinue}
        />,
      );
    });

    expect(labels(tree)).toContain('Choose a payment method');
    expect(labels(tree)).toContain('Cash');
    expect(labels(tree)).toContain('UPI');
    expect(labels(tree)).toContain('Gravity Wallet');
    expect(labels(tree)).toContain('Net Banking');
    expect(labels(tree).join(' ')).not.toContain('Continue to a secure UPI payment');

    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'UPI' }).props.onPress();
    });
    expect(labels(tree)).toContain('Continue to a secure UPI payment for this service.');

    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'Continue payment' }).props.onPress();
    });
    expect(onContinue).toHaveBeenCalledWith('upi');
    act(() => tree.unmount());
  });
});
