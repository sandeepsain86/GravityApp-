import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AuthSwitch } from '../../../components/AuthCanvas';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { BrandMark } from '../../../components/BrandMark';
import { Button } from '../../../components/Button';
import { ProgressHeader } from '../../../components/ProgressHeader';
import { Screen } from '../../../components/Screen';
import { TextField } from '../../../components/TextField';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { parseAuthIdentifier } from '../../../utils/authIdentifier';

export function RegisterScreen() {
  const navigation = useNavigation();
  const { sendOtp } = useAuth();
  const { colors, type, reduceMotion } = useTheme();
  const entrance = useRef(new Animated.Value(0)).current;
  const [identifierType, setIdentifierType] = useState('phone');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nameErrors, setNameErrors] = useState({});
  const identifier = identifierType === 'email' ? email : phone;
  const setIdentifier = identifierType === 'email' ? setEmail : setPhone;
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [accountExists, setAccountExists] = useState(false);
  const [loading, setLoading] = useState(false);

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

  async function onSubmit() {
    if (loading) return;
    Keyboard.dismiss();
    const namePattern = /^[\p{L}\p{M}\s.'’-]+$/u;
    const nextNameErrors = {};
    if (firstName.trim().length < 2 || !namePattern.test(firstName.trim())) {
      nextNameErrors.firstName = 'Enter a valid first name using letters only.';
    }
    if (middleName.trim() && !namePattern.test(middleName.trim())) {
      nextNameErrors.middleName = 'Use letters only for the middle name.';
    }
    if (lastName.trim().length < 2 || !namePattern.test(lastName.trim())) {
      nextNameErrors.lastName = 'Enter a valid last name using letters only.';
    }
    setNameErrors(nextNameErrors);
    if (Object.keys(nextNameErrors).length) {
      setError('Enter your first and last name to continue.');
      return;
    }
    const fullName = [firstName, middleName, lastName].map((part) => part.trim()).filter(Boolean).join(' ');
    const parsed = parseAuthIdentifier(identifier);
    if (parsed.error) {
      setFieldError(parsed.error);
      setError('');
      return;
    }
    setLoading(true);
    setFieldError('');
    setError('');
    try {
      const result = await sendOtp({
        ...parsed,
        fullName,
        purpose: 'signup',
      });
      navigation.navigate('OTPVerification', {
        ...parsed,
        fullName,
        purpose: 'signup',
        expiresIn: result.expiresIn || 300,
        cooldownSeconds: result.cooldownSeconds || 30,
        ...(result.devOtp ? { devOtp: result.devOtp } : {}),
      });
    } catch (err) {
      if (err && ['ACCOUNT_EXISTS', 'ACCOUNT_IN_USE', 'EMAIL_IN_USE', 'PHONE_IN_USE'].includes(err.code)) {
        setAccountExists(true);
        setError(`This ${identifierType === 'email' ? 'email address' : 'mobile number'} is already registered. Sign in instead.`);
      } else {
        setAccountExists(false);
        setError(getErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  }

  function goToSignIn() {
    navigation.replace('Login', {
      identifierType,
      identifier: identifier.trim(),
    });
  }

  return (
    <Screen
      header={<AppBar title="Create account" onBack={() => navigation.goBack()} />}
      footer={(
        <Button title="Send OTP ›" loadingLabel="Sending..." onPress={onSubmit} loading={loading} />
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
            <Text style={[styles.eyebrow, { color: colors.accentText }]}>NEW ACCOUNT</Text>
            <Text style={type.display} accessibilityRole="header">
              Create your workspace
            </Text>
          </View>
        </View>

        <ProgressHeader authenticated={false} />

        <View style={[styles.segmented, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
          {[
            { key: 'phone', label: 'Mobile' },
            { key: 'email', label: 'Email' },
          ].map((option) => {
            const active = identifierType === option.key;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setIdentifierType(option.key);
                  setFieldError('');
                  setError('');
                  setAccountExists(false);
                }}
                style={({ pressed }) => [
                  styles.segment,
                  active && [styles.segmentActive, { backgroundColor: colors.primary, borderColor: colors.primary }],
                  pressed && styles.segmentPressed,
                ]}
              >
                <Text style={[
                  styles.segmentText,
                  { color: active ? colors.onAccent : colors.textSecondary },
                ]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.fieldCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <>
              <TextField
                label="First name"
                value={firstName}
                onChangeText={(value) => {
                  setFirstName(value.replace(/[^\p{L}\p{M}\s.'’-]/gu, ''));
                  setNameErrors((current) => ({ ...current, firstName: '' }));
                  setError('');
                }}
                error={nameErrors.firstName}
                autoCapitalize="words"
                autoComplete="given-name"
                textContentType="givenName"
              />
              <TextField
                label="Middle name (optional)"
                value={middleName}
                onChangeText={(value) => {
                  setMiddleName(value.replace(/[^\p{L}\p{M}\s.'’-]/gu, ''));
                  setNameErrors((current) => ({ ...current, middleName: '' }));
                  setError('');
                }}
                error={nameErrors.middleName}
                autoCapitalize="words"
              />
              <TextField
                label="Last name"
                value={lastName}
                onChangeText={(value) => {
                  setLastName(value.replace(/[^\p{L}\p{M}\s.'’-]/gu, ''));
                  setNameErrors((current) => ({ ...current, lastName: '' }));
                  setError('');
                }}
                error={nameErrors.lastName}
                autoCapitalize="words"
                autoComplete="family-name"
                textContentType="familyName"
              />
          </>
          <TextField
            label={identifierType === 'email' ? 'Email address' : 'Phone number'}
            value={identifier}
            onChangeText={(value) => {
              setIdentifier(identifierType === 'email'
                ? value.slice(0, 255)
                : value.replace(/\D/g, '').slice(0, 10));
              setFieldError('');
              setError('');
              setAccountExists(false);
            }}
            error={fieldError}
            placeholder={identifierType === 'email' ? 'you@company.com' : '10-digit mobile number'}
            hint={identifierType === 'email'
              ? 'We will send a verification code to your email.'
              : '10-digit Indian mobile number.'}
            left={identifierType === 'phone'
              ? <Text style={[styles.prefix, { color: colors.text }]}>+91</Text>
              : null}
            keyboardType={identifierType === 'email' ? 'email-address' : 'phone-pad'}
            autoComplete={identifierType === 'email' ? 'email' : 'tel'}
            textContentType={identifierType === 'email' ? 'emailAddress' : 'telephoneNumber'}
            autoCapitalize="none"
            returnKeyType="done"
            onSubmitEditing={onSubmit}
          />
        </View>

        <Banner message={error} />
        <Text style={[type.small, styles.center]}>By continuing you agree to Gravity Hub’s Terms & Privacy</Text>
        <View style={styles.switch}>
          <AuthSwitch
            lead="Already registered?"
            action={accountExists ? 'Sign in instead' : 'Sign In'}
            onPress={goToSignIn}
          />
        </View>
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
  segmented: {
    height: 52,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  segmentActive: {
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.44)',
    backgroundColor: '#1264D8',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
  },
  segmentPressed: {
    opacity: 0.82,
  },
  segmentText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '800',
  },
  fieldCard: {
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.20)',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
  },
  prefix: {
    fontWeight: '700',
    marginRight: 8,
  },
  center: {
    textAlign: 'center',
  },
  switch: {
    marginTop: 8,
  },
});
