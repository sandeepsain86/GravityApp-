import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { BrandMark } from '../../../components/BrandMark';
import { Button } from '../../../components/Button';
import { Screen } from '../../../components/Screen';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../theme/ThemeContext';
import { otpFailureMessage, retryAfterSeconds } from '../../../utils/errors';
import { validateOtp } from '../../../utils/validators';
import { DEMO_MODE_ENABLED } from '../../../config/demoMode';

export function OTPVerificationScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { verifyOtp, sendOtp } = useAuth();
  const { colors, radius, type, reduceMotion } = useTheme();
  const entrance = useRef(new Animated.Value(0)).current;
  const hiddenRef = useRef(null);
  const params = route.params || {};
  const identifier = params.email || params.phone || '';
  const purpose = params.purpose || 'login';
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(route.params && route.params.expiresIn ? route.params.expiresIn : 300);
  const [cooldown, setCooldown] = useState(route.params && route.params.cooldownSeconds ? route.params.cooldownSeconds : 0);
  const [devOtp, setDevOtp] = useState(
    String(params.devOtp || (__DEV__ || DEMO_MODE_ENABLED ? '123456' : ''))
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((current) => (current > 0 ? current - 1 : 0));
      setCooldown((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return;
    }
    Animated.timing(entrance, {
      toValue: 1,
      duration: 480,
      useNativeDriver: true,
    }).start();
  }, [entrance, reduceMotion]);

  async function onVerify() {
    if (loading) return;
    Keyboard.dismiss();
    if (!identifier) {
      setError('Enter your phone number first.');
      return;
    }
    const otp = String(code || '').replace(/\D/g, '');
    const otpError = validateOtp(otp);
    if (otpError) {
      setError(otpError);
      return;
    }
    setLoading(true);
    setError('');
    try {
      await verifyOtp({
        ...(params.email ? { email: params.email } : { phone: params.phone }),
        purpose,
        ...(params.fullName ? { fullName: params.fullName } : {}),
        otp,
      }, { newCompanyRegistration: Boolean(params.newCompanyRegistration) });
    } catch (err) {
      setError(otpFailureMessage(err, secondsLeft === 0));
    } finally {
      setLoading(false);
    }
  }

  async function onResend() {
    if (!identifier || cooldown > 0 || loading) return;
    setLoading(true);
    setError('');
    try {
      const result = await sendOtp({
        ...(params.email ? { email: params.email } : { phone: params.phone }),
        purpose,
        ...(params.fullName ? { fullName: params.fullName } : {}),
      });
      setSecondsLeft(result.expiresIn || 300);
      setCooldown(result.cooldownSeconds || 30);
      setDevOtp(String(result.devOtp || (__DEV__ || DEMO_MODE_ENABLED ? '123456' : '')));
      setCode('');
    } catch (err) {
      const wait = retryAfterSeconds(err);
      if (wait) setCooldown(wait);
      setError(otpFailureMessage(err, false));
    } finally {
      setLoading(false);
    }
  }

  const expired = secondsLeft === 0;
  const digits = Array.from({ length: 6 }, (_item, index) => code[index] || '');
  const displayId = params.phone ? `+91 ${String(params.phone).replace(/\D/g, '').slice(-10)}` : identifier;

  return (
    <Screen
      header={<AppBar title="Verify OTP" onBack={() => navigation.goBack()} />}
      footer={(
        <Button
          title="Verify & Continue ›"
          loadingLabel="Verifying..."
          onPress={onVerify}
          loading={loading}
          disabled={!identifier}
        />
      )}
    >
      <Animated.View
        style={[
          styles.page,
          {
            opacity: entrance,
            transform: [{
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            }],
          },
        ]}
      >
        <View style={[styles.heroCard, { backgroundColor: colors.primaryLight, borderColor: colors.border, shadowColor: colors.primary }]}>
          <View style={[styles.brandSeal, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <BrandMark size="sm" />
          </View>
          <View style={styles.heroCopy}>
            <Text style={[styles.eyebrow, { color: colors.accentText }]}>SECURITY CHECK</Text>
            <Text style={type.display} accessibilityRole="header">Enter OTP</Text>
            <Text style={[styles.heroDetail, { color: colors.textSecondary }]}>
              {identifier ? `Sent to ${displayId}` : 'Go back and enter your email or phone number.'}
            </Text>
          </View>
        </View>

        <View style={[styles.otpCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable
            onPress={() => hiddenRef.current && hiddenRef.current.focus()}
            accessibilityLabel="Enter 6-digit verification code"
          >
            <View style={styles.cells} pointerEvents="none">
              {digits.map((digit, index) => (
                <View
                  key={index}
                  style={[
                    styles.cell,
                    {
                      borderColor: digit || code.length === index ? colors.focusedBorder : colors.border,
                      backgroundColor: digit ? colors.primaryLight : colors.surfaceMuted,
                      borderRadius: radius.input,
                    },
                  ]}
                >
                  <Text style={[type.title, { color: colors.text }]}>{digit}</Text>
                </View>
              ))}
            </View>
          </Pressable>
          <TextInput
            ref={hiddenRef}
            value={code}
            onChangeText={(value) => setCode(String(value || '').replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            inputMode="numeric"
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            maxLength={6}
            caretHidden
            style={styles.hidden}
            accessibilityLabel="OTP"
          />
          <Text style={[type.muted, styles.center, { color: expired ? colors.danger : colors.textTertiary }]}>
            {expired ? 'This code has expired.' : cooldown > 0 ? `Resend in ${cooldown}s` : 'You can resend now'}
          </Text>
        </View>

        {devOtp ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fill development OTP"
            onPress={() => setCode(devOtp)}
            style={styles.devCard}
          >
            <Text style={[type.small, styles.center, { color: colors.textSecondary }]}>
              Development OTP (Testing Only): <Text style={styles.devOtp}>{devOtp}</Text> · Tap to fill
            </Text>
          </Pressable>
        ) : DEMO_MODE_ENABLED ? (
          <Text style={[type.small, styles.center, { color: colors.textTertiary }]}>
            Development OTP unavailable. Use a development backend with ENABLE_DEV_OTP=true, then resend.
          </Text>
        ) : null}
        <Banner message={error} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Resend OTP"
          disabled={cooldown > 0 || !identifier || loading}
          onPress={onResend}
          style={styles.linkHit}
        >
          <Text style={[styles.emphasis, { color: cooldown > 0 ? colors.textTertiary : colors.accentText }]}>
            {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
          </Text>
        </Pressable>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: 16,
  },
  heroCard: {
    minHeight: 118,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.26)',
    backgroundColor: 'rgba(18, 100, 216, 0.10)',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
  },
  brandSeal: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(67, 230, 245, 0.34)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  heroCopy: {
    flex: 1,
  },
  eyebrow: {
    color: '#43E6F5',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 4,
  },
  heroDetail: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
  },
  otpCard: {
    gap: 12,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.20)',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
  },
  cells: {
    flexDirection: 'row',
    gap: 8,
  },
  cell: {
    flex: 1,
    minHeight: 56,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: {
    position: 'absolute',
    opacity: 0,
    height: 1,
    width: 1,
  },
  linkHit: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emphasis: {
    fontWeight: '700',
    textAlign: 'center',
  },
  center: {
    textAlign: 'center',
  },
  devOtp: {
    fontWeight: '800',
    letterSpacing: 2,
    color: '#43E6F5',
  },
  devCard: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.16)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
});
