import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { Glyph } from './Glyph';

export const PAYMENT_METHODS = [
  {
    id: 'cash',
    label: 'Cash',
    glyph: 'cover',
    tagline: 'Pay the specialist in cash after the service is confirmed.',
  },
  {
    id: 'upi',
    label: 'UPI',
    glyph: 'bolt',
    tagline: 'Continue to a secure UPI payment for this service.',
  },
  {
    id: 'wallet',
    label: 'Gravity Wallet',
    glyph: 'cart',
    tagline: 'Use Gravity Wallet to complete this payment.',
  },
  {
    id: 'netbanking',
    label: 'Net Banking',
    glyph: 'plant',
    tagline: 'Continue to net banking to complete this payment.',
  },
];

export function PaymentMethodSheet({
  visible,
  amountLabel,
  loading = false,
  onClose,
  onContinue,
}) {
  const { colors, radius, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState('');
  const continuingRef = useRef(false);
  const rise = useRef(new Animated.Value(0)).current;
  const method = PAYMENT_METHODS.find((item) => item.id === selected) || null;

  useEffect(() => {
    if (!visible) {
      setSelected('');
      continuingRef.current = false;
      return undefined;
    }
    rise.setValue(0);
    const animation = Animated.spring(rise, {
      toValue: 1,
      useNativeDriver: true,
      friction: 7,
      tension: 80,
    });
    animation.start();
    return () => animation.stop();
  }, [rise, visible]);

  useEffect(() => {
    if (!loading) continuingRef.current = false;
  }, [loading]);

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close payment methods"
          onPress={onClose}
          style={[styles.scrim, { backgroundColor: colors.overlay }]}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 16),
              transform: [{
                translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }),
              }],
              opacity: rise,
            },
          ]}
        >
          <Text style={[type.display, { color: colors.text, fontSize: 22 }]} accessibilityRole="header">
            Choose a payment method
          </Text>
          <Text style={[type.muted, { color: colors.textSecondary }]}>
            {amountLabel
              ? `Select how you would like to pay ${amountLabel}.`
              : 'Select how you would like to pay for this service.'}
          </Text>
          <View style={styles.list}>
            {PAYMENT_METHODS.map((item) => {
              const active = item.id === selected;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={item.label}
                  onPress={() => setSelected(item.id)}
                  style={[
                    styles.option,
                    {
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primaryLight : colors.surface,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <View style={[styles.icon, { backgroundColor: active ? colors.primary : colors.primaryLight }]}>
                    <Glyph name={item.glyph} color={active ? colors.onAccent : colors.primary} size={18} />
                  </View>
                  <Text style={[type.heading, { color: active ? colors.primary : colors.text, flex: 1 }]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {method ? (
            <Text
              style={[type.small, styles.tagline, { color: colors.primary }]}
              accessibilityLiveRegion="polite"
            >
              {method.tagline}
            </Text>
          ) : (
            <Text style={[type.small, { color: colors.muted }]}>
              Select a method to see how this payment will continue.
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Continue payment"
            disabled={!method || loading}
            onPress={() => {
              if (!method || continuingRef.current) return;
              continuingRef.current = true;
              onContinue(method.id);
            }}
            style={({ pressed }) => [
              styles.continue,
              {
                backgroundColor: method ? colors.primary : colors.border,
                opacity: pressed || loading ? 0.86 : 1,
              },
            ]}
          >
            <Text style={[type.heading, { color: colors.onAccent }]}>
              {loading ? 'Continuing…' : 'Continue'}
            </Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 18,
    gap: 10,
  },
  list: {
    gap: 8,
    marginTop: 4,
  },
  option: {
    minHeight: 56,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagline: {
    lineHeight: 18,
  },
  continue: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
