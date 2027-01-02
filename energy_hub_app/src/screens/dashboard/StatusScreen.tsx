import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, View, Text, TouchableOpacity, ScrollView } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useAuth } from '../../providers/AuthProvider';
import { apiService } from '../../services/api';
import { theme } from '../../components/theme';
import { ApplicationStatusCard } from '../../components/ApplicationStatusCard';
import { AppButton } from '../../components/AppButton';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRegistration } from '../../providers/RegistrationProvider';

interface StatusScreenProps {
  route: { params: { registrationId: string; status: string; message?: string; partnerName?: string } };
  navigation: any;
}

export const StatusScreen: React.FC<StatusScreenProps> = ({ route, navigation }) => {
  useUserPreferences();

  const { registrationId, status: initialStatus, message: initialMessage, partnerName: initialPartnerName } = route.params;
  const [status, setStatus] = useState(initialStatus);
  const [message, setMessage] = useState(initialMessage);
  const [reason, setReason] = useState<string | null>(null);
  const [partnerName, setPartnerName] = useState(initialPartnerName || '');
  const [loading, setLoading] = useState(false);
  const [statusError, setStatusError] = useState('');
  const { logout } = useAuth();
  const { clearDraft } = useRegistration();
  const statusRef = useRef(initialStatus);
  const statusRequestInFlight = useRef(false);
  const manualRefreshQueued = useRef(false);

  const fetchStatus = useCallback(async (showLoading = true) => {
    if (!registrationId) return;
    if (statusRequestInFlight.current) {
      if (showLoading) {
        manualRefreshQueued.current = true;
        setLoading(true);
      }
      return;
    }

    statusRequestInFlight.current = true;
    if (showLoading) setLoading(true);
    try {
      const response = await apiService.getApplicationStatus(registrationId);
      const data = response.data || {};
      const nextStatus = data.status || statusRef.current;
      statusRef.current = nextStatus;
      setStatus(nextStatus);
      if (data.message) setMessage(data.message);
      setReason(data.reason || null);
      setStatusError('');
    } catch (err: any) {
      setStatusError(
        err.response?.data?.message
          || err.message
          || 'Could not refresh application status. Check your connection and try again.',
      );
    } finally {
      statusRequestInFlight.current = false;
      const shouldRunManualRefresh = manualRefreshQueued.current;
      manualRefreshQueued.current = false;
      if (showLoading && !shouldRunManualRefresh) setLoading(false);
      if (shouldRunManualRefresh && statusRef.current !== 'approved') {
        void fetchStatus(true);
      } else if (shouldRunManualRefresh) {
        setLoading(false);
      }
    }
  }, [registrationId]);

  useEffect(() => {
    if (registrationId) {
      void fetchStatus(true);
    }
    AsyncStorage.getItem('@energyhub/partnerApplicationName')
      .then((savedName) => {
        if (savedName && !initialPartnerName) setPartnerName(savedName);
      })
      .catch(() => {});
    if (registrationId) {
      apiService.getRegistration(registrationId)
        .then((response) => {
          const savedName = response.data?.personalDetails?.fullName
            || response.data?.fullName
            || '';
          if (savedName) setPartnerName(savedName);
        })
        .catch(() => {});
    }
  }, [fetchStatus, initialPartnerName, registrationId]);

  useEffect(() => {
    if (status === 'approved') {
      void clearDraft();
      navigation.replace('Home');
    }
  }, [clearDraft, navigation, status]);

  useEffect(() => {
    if (!registrationId || (status !== 'under_review' && status !== 'pending')) return undefined;
    const interval = setInterval(() => {
      void fetchStatus(false);
    }, 30_000);
    return () => clearInterval(interval);
  }, [fetchStatus, registrationId, status]);

  const handleLogout = async () => {
    await logout();
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.primaryBackground,
    },
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'center',
      padding: theme.spacing.md,
    },
    popup: {
      width: '100%',
      maxWidth: 520,
      maxHeight: '90%',
      alignSelf: 'center',
      backgroundColor: theme.colors.mainCard,
      borderRadius: theme.borderRadius.xl,
      overflow: 'hidden',
      ...theme.elevation.card,
    },
    popupScroll: {
      padding: theme.spacing.lg,
      alignItems: 'center',
    },
    clock: {
      width: 72,
      height: 72,
      borderRadius: 36,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryLight,
      marginBottom: theme.spacing.sm,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: theme.spacing.md,
      paddingBottom: theme.spacing.lg,
      paddingTop: theme.spacing.lg,
    },
    card: {
      backgroundColor: theme.colors.mainCard,
      borderRadius: theme.borderRadius.xl,
      padding: theme.spacing.xl,
      alignItems: 'center',
      ...theme.elevation.card,
    },
    buttonContainer: {
      marginTop: theme.spacing.lg,
      width: '100%',
      maxWidth: 600,
      alignSelf: 'center',
    },
    logoutButton: {
      marginTop: theme.spacing.lg,
      paddingVertical: 14,
      borderRadius: theme.borderRadius.lg,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      alignItems: 'center',
    },
    logoutText: {
      color: theme.colors.secondaryText,
      fontSize: 14,
      fontWeight: '600' as const,
    },
    heading: { color: theme.colors.mainText, fontSize: 24, lineHeight: 31, fontWeight: '800', letterSpacing: -0.4, textAlign: 'center' },
    subheading: { color: theme.colors.secondaryText, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 5, marginBottom: theme.spacing.md },
    statusSurface: { backgroundColor: theme.colors.mainCard, borderRadius: 24, paddingVertical: theme.spacing.sm, maxWidth: 600, width: '100%', alignSelf: 'center', ...theme.elevation.card },
    timeline: { marginTop: theme.spacing.md, backgroundColor: theme.colors.primaryLight, borderRadius: 16, padding: theme.spacing.md, maxWidth: 600, width: '100%', alignSelf: 'center' },
    timelineTitle: { color: theme.colors.brandInk, fontSize: 13, fontWeight: '800' },
    timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
    timelineText: { color: theme.colors.secondaryText, fontSize: 12, lineHeight: 18, flex: 1 },
    refreshButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: theme.spacing.md, paddingVertical: 11 },
    refreshText: { color: theme.colors.primary, fontSize: 13, fontWeight: '700' },
    refreshError: { color: theme.colors.errorDark, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 6 },
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={styles.backdrop}>
        <View style={styles.popup}>
          <ScrollView contentContainerStyle={styles.popupScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.clock}>
            <Ionicons name="time-outline" size={42} color={theme.colors.primary} />
          </View>
          <Text style={styles.heading}>Application Under Review</Text>
          <Text style={styles.subheading}>Review usually takes 40 to 48 hours. We’ll notify you when your application status changes.</Text>
        {partnerName ? (
          <Text style={[styles.subheading, { color: theme.colors.brandInk, fontSize: 16, fontWeight: '800', marginTop: 8 }]}>
            {partnerName}
          </Text>
        ) : null}
          <Text style={styles.subheading}>Our team is carefully reviewing your partner details and documents.</Text>
        <View style={styles.statusSurface}>
          <ApplicationStatusCard status={status} message={message} reason={reason} />
        </View>
        {statusError ? <Text accessibilityRole="alert" style={styles.refreshError}>{statusError}</Text> : null}
        <View style={styles.timeline}>
          <Text style={styles.timelineTitle}>What happens next</Text>
          <View style={styles.timelineRow}>
            <Ionicons name="shield-checkmark-outline" size={20} color={theme.colors.primary} />
            <Text style={styles.timelineText}>
              {status === 'approved'
                ? 'Your partner application is approved. Online availability also requires a complete profile and approved expertise.'
                : 'Our team verifies your details and documents. You’ll see any required action here.'}
            </Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={() => fetchStatus(true)} style={styles.refreshButton}>
            <Ionicons name="refresh-outline" size={17} color={theme.colors.primary} />
            <Text style={styles.refreshText}>{loading ? 'Refreshing status…' : 'Refresh status'}</Text>
          </TouchableOpacity>
        </View>
          <View style={styles.buttonContainer}>
          {status === 'approved' && (
            <AppButton title="Go to Dashboard" onPress={() => navigation.navigate('Home')} />
          )}
          {status === 'needs_information' && (
            <AppButton
              title="Update & Resubmit"
              onPress={() => navigation.replace('Home')}
            />
          )}
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
          </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};