import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../providers/AuthProvider';
import { apiService } from '../../services/api';
import { theme } from '../../components/theme';
import { AuthHero } from '../../components/AuthHero';
import { AppButton } from '../../components/AppButton';
import { OtpInput } from '../../components/OtpInput';
import { ErrorMessage } from '../../components/ErrorMessage';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { AuthBackButton } from '../../components/AuthBackButton';
import { DEMO_MODE_ENABLED, DEMO_OTP } from '../../config/demoBuild';
import { getRegistrationSection, useRegistration } from '../../providers/RegistrationProvider';

interface OtpScreenProps {
  route: { params: { mobile: string; purpose: 'login' | 'registration'; devOtp?: string } };
  navigation: any;
}

export const OtpScreen: React.FC<OtpScreenProps> = ({ route, navigation }) => {
  useUserPreferences();

  const { mobile, purpose } = route.params;
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState(
    route.params.devOtp || (DEMO_MODE_ENABLED ? DEMO_OTP : '')
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(30);
  const [canResend, setCanResend] = useState(false);
  const verifyInProgress = useRef(false);
  const lastAutoSubmittedOtp = useRef('');

  const { login } = useAuth();
  const { draft, saveDraft } = useRegistration();

  useEffect(() => {
    if (resendTimer > 0) {
      const timer = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
      return () => clearInterval(timer);
    } else {
      setCanResend(true);
    }
  }, [resendTimer]);

  const handleVerifyOtp = async () => {
    if (verifyInProgress.current) return;
    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter a valid 6-digit OTP');
      return;
    }

    verifyInProgress.current = true;
    setLoading(true);
    setError('');
    setErrorMessage(null);

    try {
      const response = await apiService.verifyOtp(mobile, cleanOtp, purpose);

      if (!response || !response.success) {
        setError(response?.message || 'OTP verification failed');
        return;
      }

      const { token, refreshToken, user, requiresRegistration, registrationId, requiresRoleSelection, roleSelectionToken, availableRoles } = response.data || {};
      const registrationDraft = draft?.mobile === mobile ? draft : null;
      const initialSection = getRegistrationSection(
        registrationDraft?.currentStep || 1,
        registrationDraft?.partnerRole
      );
      const hasDashboardDraft = Boolean(
        registrationDraft?.registrationId
        && registrationDraft.currentStep >= 5
      );

      if (requiresRoleSelection) {
        if (roleSelectionToken && Array.isArray(availableRoles) && availableRoles.length) {
          navigation.replace('RoleSelect', {
            mobile,
            roleSelectionToken,
            roles: availableRoles,
          });
        } else {
          setError('No approved partner role is available for this number yet. Please check your application status.');
        }
        return;
      }

      if (!token || !user) {
        setError('Invalid response from server');
        return;
      }

      if (requiresRegistration && !registrationId) {
        setError('Your registration could not be found. Please start again.');
        return;
      }

      const nextRoute = hasDashboardDraft
        ? { name: 'Home' as const }
        : requiresRegistration
        ? {
            name: 'PersonalInfo' as const,
            params: {
              registrationId: String(registrationId),
              mobile,
              email: user.email || '',
              partnerRole: registrationDraft?.partnerRole,
              initialSection,
              resumeFromProfile: true,
            },
          }
        : user.role !== 'admin' && user.status !== 'approved'
          ? {
              name: 'Status' as const,
              params: {
                registrationId: String(registrationId ?? ''),
                status: user.status || 'under_review',
              },
            }
          : { name: user.role === 'admin' ? 'AdminSchedule' as const : 'Home' as const };

      if (requiresRegistration) {
        await saveDraft({
          registrationId: String(registrationId),
          mobile,
          email: user.email || registrationDraft?.email || '',
          ...(registrationDraft?.partnerRole ? { partnerRole: registrationDraft.partnerRole } : {}),
          currentStep: registrationDraft?.currentStep || 1,
        });
      }

      await login(token, {
        id: user.id,
        mobile: user.mobile || mobile,
        email: user.email,
        role: user.role,
        status: user.status,
        token,
        refreshToken: refreshToken || '',
      }, nextRoute);
    } catch (err: any) {
      const message = err.response?.data?.message || 'Verification failed. Please try again.';
      if (message.includes('Too many incorrect attempts')) setOtp('');
      setErrorMessage(message);
    } finally {
      verifyInProgress.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loading || !/^\d{6}$/.test(otp) || lastAutoSubmittedOtp.current === otp) return;
    lastAutoSubmittedOtp.current = otp;
    void handleVerifyOtp();
  }, [loading, otp]);

  const handleResendOtp = async () => {
    if (loading || !canResend) return;
    setLoading(true);
    setError('');
    setErrorMessage(null);
    try {
      const response = await apiService.loginRequestOtp(mobile, purpose);
      if (response.success) {
        setResendTimer(30);
        setCanResend(false);
        setOtp('');
        lastAutoSubmittedOtp.current = '';
        setError('');
        setErrorMessage(null);
        setDevOtp(response.data?.devOtp ? String(response.data.devOtp) : '');
      } else {
        setError(response.message || 'Failed to resend OTP');
      }
    } catch (err: any) {
      setErrorMessage(err.response?.data?.message || 'Failed to resend OTP');
    } finally {
      setLoading(false);
    }
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.primaryBackground,
    },
    scrollContent: {
      flex: 1,
      paddingBottom: theme.spacing.lg,
    },
    card: {
      backgroundColor: theme.colors.mainCard,
      borderRadius: 24,
      padding: theme.spacing.xl,
      marginHorizontal: theme.spacing.md,
      marginTop: -18,
      maxWidth: 520,
      alignSelf: 'center',
      ...theme.elevation.card,
    },
    title: {
      color: theme.colors.mainText,
      fontSize: 26,
      fontWeight: 'bold' as const,
      textAlign: 'center',
      marginBottom: theme.spacing.sm,
    },
    subtitle: {
      color: theme.colors.secondaryText,
      fontSize: 15,
      textAlign: 'center',
      marginBottom: theme.spacing.lg,
    },
    mobileText: {
      color: theme.colors.brandInk,
      fontSize: 16,
      fontWeight: '800' as const,
      textAlign: 'center',
      marginBottom: theme.spacing.lg,
    },
    resendRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: theme.spacing.md,
    },
    resendText: {
      color: theme.colors.secondaryText,
      fontSize: 14,
    },
    resendLink: {
      color: theme.colors.primaryAction,
      fontSize: 14,
      fontWeight: '600' as const,
      marginLeft: theme.spacing.xs,
    },
    developmentOtp: {
      color: theme.colors.warningDark,
      backgroundColor: theme.colors.warningLight,
      borderRadius: theme.borderRadius.sm,
      padding: theme.spacing.sm,
      marginBottom: theme.spacing.md,
      textAlign: 'center' as const,
      fontWeight: '700' as const,
    },
  });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <AuthBackButton navigation={navigation} />
      <LoadingOverlay visible={loading} text="Verifying OTP..." />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView style={styles.scrollContent} contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <AuthHero title="Secure sign-in" subtitle={`Enter the 6-digit verification code sent to ${mobile}.`} />
          <View style={styles.card}>
            <Text style={styles.title}>OTP Verification</Text>
            <Text style={styles.subtitle}>
              We've sent a code to {mobile}
            </Text>
            <Text style={styles.mobileText}>{mobile}</Text>
            {devOtp ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Fill development OTP"
                onPress={() => setOtp(devOtp)}
              >
                <Text style={styles.developmentOtp}>
                  Development OTP (Testing Only): {devOtp} · Tap to fill and verify
                </Text>
              </TouchableOpacity>
            ) : null}
            <OtpInput
              value={otp}
              onChangeText={setOtp}
              error={error}
            />
            {errorMessage && <ErrorMessage message={errorMessage} />}
            <AppButton
              title="Verify & Continue"
              onPress={handleVerifyOtp}
              loading={loading}
            />
            <View style={styles.resendRow}>
              <Text style={styles.resendText}>
                {canResend ? "Didn't receive OTP? " : `Resend in ${resendTimer}s `}
              </Text>
              {canResend && (
                <TouchableOpacity onPress={handleResendOtp}>
                  <Text style={styles.resendLink}>Resend OTP</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};