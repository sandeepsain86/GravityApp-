import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../../components/AppButton';
import { AppHeader, goBackOrHome } from '../../components/AppHeader';
import { registerThemeStyles, theme } from '../../components/theme';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import { apiService } from '../../services/api';
import { captureJobLocation, watchActiveJobLocation } from '../../services/jobLocation';

type AcceptedJob = {
  id: number;
  referenceId?: string;
  title?: string;
  equipment?: string;
  jobType?: string;
  urgency?: string;
  customerName?: string;
  siteArea?: string;
  siteAddress?: string;
  siteLatitude?: number | null;
  siteLongitude?: number | null;
  brand?: string;
  equipmentModel?: string;
  description?: string;
  basePay?: number;
  serviceCharge?: number;
  checkedInAt?: string | null;
};

export const JobAcceptedScreen: React.FC<{
  navigation: any;
  route: { params: { jobId?: number; job?: AcceptedJob } };
}> = ({ navigation, route }) => {
  const { colors } = useUserPreferences();
  const job = route.params.job;
  const jobId = route.params.jobId || job?.id;
  const supportsCancellation = /^QS-\d{4}-\d{6}$/.test(String(job?.referenceId || ''));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [arrival, setArrival] = useState<any>(null);
  const [trackingNotice, setTrackingNotice] = useState('');

  useEffect(() => {
    if (!jobId) return undefined;
    let active = true;
    let stop = () => undefined;
    watchActiveJobLocation(
      (location) => {
        apiService.recordTripLocation(jobId, location).catch(() => {
          if (active) setTrackingNotice('Live travel progress could not update. Check your connection; arrival check-in remains server-verified.');
        });
      },
      (permissionDenied) => {
        if (active) {
          setTrackingNotice(permissionDenied
            ? 'Location permission is off. Enable it to share travel progress and check in.'
            : 'GPS is temporarily unavailable. Travel progress will resume when location is available.');
        }
      },
    ).then((watcher) => {
      if (!active) {
        watcher.stop();
        return;
      }
      stop = watcher.stop;
      if (watcher.status === 'denied') {
        setTrackingNotice('Location permission is off. Enable it to share travel progress and check in.');
      }
    }).catch(() => {
      if (active) setTrackingNotice('Live travel tracking could not start. You can retry the arrival check when GPS is available.');
    });
    return () => {
      active = false;
      stop();
    };
  }, [jobId]);

  useEffect(() => {
    if (!arrival?.capturedAt) return undefined;
    const remaining = Math.max(0, arrival.capturedAt + 30000 - Date.now());
    const timer = setTimeout(() => setArrival(null), remaining);
    return () => clearTimeout(timer);
  }, [arrival]);

  const navigateToSite = async () => {
    const address = [job?.siteAddress, job?.siteArea].filter(Boolean).join(', ');
    const hasCoordinates = Number.isFinite(job?.siteLatitude) && Number.isFinite(job?.siteLongitude);
    if (!hasCoordinates && !address) {
      setError('A site address is not available for this job.');
      return;
    }
    try {
      const url = hasCoordinates
        ? `https://www.google.com/maps/dir/?api=1&destination=${job?.siteLatitude},${job?.siteLongitude}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
      await Linking.openURL(url);
    } catch {
      setError('Could not open maps on this device.');
    }
  };

  const checkIn = async () => {
    if (!jobId) {
      setError('Job details are missing. Return to your jobs list and open this job again.');
      return;
    }
    setWorking(true);
    setError('');
    try {
      const location = await captureJobLocation({ requireFresh: true });
      if (location.status !== 'granted') {
        setArrival(null);
        setError(location.status === 'denied'
          ? 'Location permission is required to check in at the customer site.'
          : 'GPS is unavailable. Turn on location services and try again.');
        return;
      }
      const response = await apiService.checkIn(jobId, location.location);
      navigation.replace('JobDetail', {
        jobId,
        job: response.data || job,
        locationTrackingAllowed: true,
      });
    } catch (checkInError: any) {
      setError(checkInError.response?.data?.message || 'Could not check in to this job.');
    } finally {
      setWorking(false);
    }
  };

  const checkArrival = async () => {
    if (!jobId) return;
    setWorking(true);
    setError('');
    setArrival(null);
    try {
      const location = await captureJobLocation({ requireFresh: true });
      if (location.status !== 'granted') {
        setError(location.status === 'denied'
          ? 'Location permission is required. Allow precise location to check your arrival.'
          : 'GPS is unavailable. Turn on location services and try again.');
        return;
      }
      const response = await apiService.checkArrival(jobId, location.location);
      setArrival({ ...response.data, capturedAt: location.location.capturedAt });
    } catch (arrivalError: any) {
      setError(arrivalError.response?.data?.message || 'Could not verify arrival. Refresh your GPS location and try again.');
    } finally {
      setWorking(false);
    }
  };

  const cancelAcceptedJob = () => {
    if (!jobId || working) return;
    Alert.alert(
      'Cancel accepted job?',
      'Before check-in, the request will be returned to provider matching. Repeated pre-arrival cancellations may add performance points; this action does not change your star rating.',
      [
        { text: 'Keep job', style: 'cancel' },
        {
          text: 'Cancel job',
          style: 'destructive',
          onPress: async () => {
            setWorking(true);
            setError('');
            try {
              const response = await apiService.requestJobCancellation(jobId, 'Provider cancelled before check-in.');
              const result = response.data;
              Alert.alert(
                'Job cancelled',
                result?.customerMessage || 'The job was released and returned to provider matching.',
                [{ text: 'OK', onPress: () => navigation.goBack() }],
              );
            } catch (cancelError: any) {
              setError(cancelError.response?.data?.message || 'Could not cancel this job. Refresh and try again.');
            } finally {
              setWorking(false);
            }
          },
        },
      ],
    );
  };

  const pay = Number(job?.basePay || job?.serviceCharge || 0);
  const facts = [
    ['Job ID', job?.referenceId || (jobId ? `#${jobId}` : 'Not available')],
    ['Service', job?.title || job?.equipment || 'Service request'],
    ['Type', job?.urgency || job?.jobType || 'Standard'],
    ['Customer', job?.customerName || 'Not provided'],
    ['Estimated pay', pay ? `₹${pay.toLocaleString('en-IN')}` : 'Not provided'],
  ];

  return (
    <SafeAreaView edges={['bottom']} style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader title="Job accepted" subtitle={job?.referenceId || (jobId ? `Job #${jobId}` : undefined)} onBack={() => goBackOrHome(navigation)} />
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.successBanner}>
          <Text style={styles.bannerTitle}>✓ Job accepted</Text>
          <Text style={styles.bannerCopy}>This job is now assigned to you. Review the site details before travelling.</Text>
        </View>

        <View style={styles.factsCard}>
          {facts.map(([label, value], index) => (
            <View key={label} style={[styles.factRow, index === facts.length - 1 && styles.lastFactRow]}>
              <Text style={styles.factLabel}>{label}</Text>
              <Text style={styles.factValue}>{value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.locationCard}>
          <View style={styles.mapPreview}>
            <Text style={styles.mapPin}>⌖</Text>
            <Text style={styles.mapHint}>Job location</Text>
          </View>
          <View style={styles.locationCopy}>
            <Text style={styles.siteTitle}>{job?.siteAddress || 'Site address not provided'}</Text>
            <Text style={styles.siteMeta}>{job?.siteArea || 'Area not provided'}</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity style={styles.navigateButton} onPress={navigateToSite} accessibilityRole="button">
            <Text style={styles.navigateText}>Navigate</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.callButton}
            onPress={() => navigation.navigate('JobMessages', { jobId, job })}
            accessibilityRole="button"
          >
            <Text style={styles.callText}>Messages</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.privacyCard}>
          <Text style={styles.privacyIcon}>i</Text>
          <Text style={styles.privacyText}>Use in-app messages for this job. Personal phone numbers are not shared.</Text>
        </View>

        <View style={styles.equipmentCard}>
          <Text style={styles.equipmentTitle}>Equipment & reported issue</Text>
          <Text style={styles.equipmentCopy}>
            {[job?.brand, job?.equipmentModel, job?.equipment].filter(Boolean).join(' · ') || 'Equipment details not provided'}
          </Text>
          <Text style={styles.issueCopy}>{job?.description || 'No additional issue details were provided.'}</Text>
        </View>

        <View style={styles.checkinCard}>
          <Text style={styles.checkinTitle}>Check in when you arrive</Text>
          <Text style={styles.checkinCopy}>Check-in is enabled only within the server-verified {arrival?.radiusMeters || 100}m arrival radius with a fresh, accurate GPS reading.</Text>
          <Text style={styles.checkinCopy}>If permitted, location is shared with the customer and Superadmin while this active job is checked in and the app stays open.</Text>
          {trackingNotice ? <Text style={styles.checkinCopy}>{trackingNotice}</Text> : null}
          {arrival ? (
            <Text accessibilityRole="text" style={[styles.checkinCopy, arrival.canCheckIn && styles.arrivalReady]}>
              {arrival.canCheckIn
                ? `You are within the arrival radius · ${arrival.distanceMeters}m from the site.`
                : arrival.reason || `You are ${arrival.distanceMeters}m from the site.`}
            </Text>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <AppButton title="Check my arrival" onPress={checkArrival} loading={working} disabled={!jobId} variant="outline" />
          <AppButton
            title="Check in at site"
            onPress={checkIn}
            loading={working}
            disabled={!jobId || !arrival?.canCheckIn || Date.now() - Number(arrival?.capturedAt || 0) > 30000}
          />
          {supportsCancellation ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={working}
              onPress={cancelAcceptedJob}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Cancel accepted job</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const build_styles = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primaryBackground },
  page: { paddingHorizontal: theme.spacing.md, paddingBottom: 112 },
  successBanner: { backgroundColor: theme.colors.success, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  bannerTitle: { color: theme.colors.white, fontSize: 15, fontWeight: '800' },
  bannerCopy: { color: theme.colors.white, fontSize: 12, lineHeight: 17, marginTop: 4 },
  factsCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, paddingHorizontal: theme.spacing.md, marginBottom: theme.spacing.md },
  factRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  lastFactRow: { borderBottomWidth: 0 },
  factLabel: { color: theme.colors.secondaryText, fontSize: 12 },
  factValue: { flex: 1, color: theme.colors.mainText, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  locationCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, overflow: 'hidden', marginBottom: theme.spacing.md },
  mapPreview: { height: 108, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primaryLight },
  mapPin: { color: theme.colors.primaryAction, fontSize: 30, fontWeight: '800' },
  mapHint: { color: theme.colors.brandInk, fontSize: 11, fontWeight: '700', marginTop: 3 },
  locationCopy: { padding: theme.spacing.md },
  siteTitle: { color: theme.colors.mainText, fontSize: 13, fontWeight: '700' },
  siteMeta: { color: theme.colors.secondaryText, fontSize: 11, marginTop: 3 },
  actions: { flexDirection: 'row', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  navigateButton: { flex: 1, minHeight: 46, backgroundColor: theme.colors.primaryDark, borderRadius: theme.borderRadius.md, alignItems: 'center', justifyContent: 'center' },
  navigateText: { color: theme.colors.white, fontSize: 13, fontWeight: '700' },
  callButton: { flex: 1, minHeight: 46, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.primaryAction, borderRadius: theme.borderRadius.md, alignItems: 'center', justifyContent: 'center' },
  callText: { color: theme.colors.brandInk, fontSize: 13, fontWeight: '700' },
  privacyCard: { flexDirection: 'row', gap: 8, backgroundColor: theme.colors.surfaceVariant, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  privacyIcon: { color: theme.colors.brandInk, fontWeight: '800' },
  privacyText: { flex: 1, color: theme.colors.secondaryText, fontSize: 11, lineHeight: 16 },
  equipmentCard: { backgroundColor: theme.colors.infoLight, borderWidth: 1, borderColor: theme.colors.borderStrong, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  equipmentTitle: { color: theme.colors.infoDark, fontSize: 13, fontWeight: '800' },
  equipmentCopy: { color: theme.colors.infoDark, fontSize: 12, lineHeight: 17, marginTop: 5 },
  issueCopy: { color: theme.colors.mainText, fontSize: 12, lineHeight: 18, marginTop: 8 },
  checkinCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.md },
  checkinTitle: { color: theme.colors.mainText, fontSize: 14, fontWeight: '800' },
  checkinCopy: { color: theme.colors.secondaryText, fontSize: 12, lineHeight: 17, marginTop: 4, marginBottom: theme.spacing.md },
  error: { color: theme.colors.error, fontSize: 12, marginBottom: theme.spacing.sm },
  arrivalReady: { color: theme.colors.success, fontWeight: '700' },
  cancelButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  cancelButtonText: { color: theme.colors.error, fontSize: 12, fontWeight: '700' },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });

