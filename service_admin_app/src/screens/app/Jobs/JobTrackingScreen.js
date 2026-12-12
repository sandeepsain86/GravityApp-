import { useCallback, useState } from 'react';
import { Alert, Share } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { customerApi, fieldApi } from '../../../api/resources';
import { googleMapsUrl, openLiveMap, siteCoords } from '../../../utils/liveMap';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { Screen } from '../../../components/Screen';
import { SkeletonStack } from '../../../components/Skeleton';
import { LiveTrackCard, personFrom } from '../../../components/tracking/LiveTrackCard';
import { JobMessagesPanel } from '../../../components/tracking/JobMessagesPanel';
import { CustomerSchedulePanel } from '../../../components/tracking/CustomerSchedulePanel';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import {
  isActiveJob,
  jobStatusLabel,
  jobTimeline,
  jobTrackMeta,
  loadJobRecord,
  minutesLeft,
  specialistLine,
} from './jobsView';

export function JobTrackingScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { colors } = useTheme();
  const fromEmergency = route.name === 'EmergencyTracking';
  const jobId = route.params && route.params.jobId;

  function goBack() {
    if (fromEmergency) navigation.navigate('Dashboard');
    else navigation.goBack();
  }
  const fallback = route.params && route.params.job;
  const [job, setJob] = useState(fallback || null);
  const [loading, setLoading] = useState(!fallback);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [partnerLocation, setPartnerLocation] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const requestId = typeof jobId === 'string' && jobId.startsWith('qs:')
    ? jobId.slice(3)
    : null;

  const load = useCallback(async () => {
    if (!jobId) {
      setError('This job could not be tracked.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const record = await loadJobRecord(jobId, fallback);
      setJob(record);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [fallback, jobId]);

  const loadPartnerLocation = useCallback(async () => {
    if (!requestId) return;
    try {
      const response = await customerApi.serviceLiveLocation(requestId);
      setPartnerLocation(response && response.available ? response : null);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [requestId]);

  useFocusEffect(useCallback(() => {
    load();
    return undefined;
  }, [load]));

  useFocusEffect(useCallback(() => {
    if (!requestId || !job || !job.trackingAvailable) return undefined;
    loadPartnerLocation();
    const timer = setInterval(loadPartnerLocation, 5000);
    return () => clearInterval(timer);
  }, [job, loadPartnerLocation, requestId]));

  async function shareTracking() {
    if (!job) return;
    try {
      await Share.share({
        message: `Gravity Hub job ${job.code || job.id}: ${job.title}. Status: ${jobStatusLabel(job.status)}.`,
      });
      setNotice('Tracking details are ready to share with your team.');
    } catch (_error) {
      setError('Tracking could not be shared right now.');
    }
  }

  async function submitCancellation(estimate) {
    if (!job) return;
    setBusy(true);
    setError('');
    try {
      if (requestId) {
        await customerApi.cancelServiceRequest(requestId, {
          note: 'Cancelled by customer from job tracking.',
          confirmCancellationFee: true,
          expectedCancellationFee: estimate.amount,
        });
      } else {
        await fieldApi.setJobStatus(job.id, { status: 'cancelled' });
      }
      setNotice('Request cancelled. No payment was collected in the app.');
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function confirmCancellation(estimate) {
    const amount = Number(estimate.amount || 0);
    const distance = Number(estimate.totalBillableDistanceKm || 0);
    const detail = amount > 0
      ? `Estimated travel: ${distance.toFixed(2)} km · ₹${amount.toLocaleString('en-IN')}. This is an estimate only; no payment is collected in the app.`
      : 'No partner travel fee is currently estimated. No payment is collected in the app.';
    const quality = estimate.trackingQuality === 'verified'
      ? ''
      : '\nGPS tracking was incomplete, so the estimate may need manual review.';
    Alert.alert('Review cancellation estimate', `${detail}${quality}`, [
      { text: 'Keep request', style: 'cancel' },
      {
        text: 'Confirm cancellation',
        style: 'destructive',
        onPress: () => submitCancellation(estimate),
      },
    ]);
  }

  async function cancelRequest() {
    if (!job) return;
    if (!requestId) {
      confirmCancellation({ amount: 0 });
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await customerApi.serviceCancellationEstimate(requestId);
      confirmCancellation(result.cancellationEstimate || { amount: 0 });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function openJobMap() {
    setError('');
    try {
      const coords = partnerLocation?.location || siteCoords(job) || siteCoords(job && job.site);
      const label = (job && (job.location || job.address || job.siteName)) || '';
      await openLiveMap({ coords, label });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  if (loading && !job) {
    return (
      <Screen header={<AppBar title="Live Tracking" onBack={goBack} />}>
        <SkeletonStack rows={4} />
      </Screen>
    );
  }

  const meta = job ? jobTrackMeta(job) : {};
  const left = minutesLeft(job);
  const jobCoords = siteCoords(partnerLocation?.site) || siteCoords(job) || siteCoords(job && job.site);
  const mapOrigin = partnerLocation?.location || jobCoords;
  const mapDestination = partnerLocation?.location ? jobCoords : null;
  const jobLabel = (job && (job.location || job.address || job.siteName)) || '';
  const jobMapUrl = (jobCoords || jobLabel) ? googleMapsUrl({ coords: jobCoords, label: jobLabel }) : '';

  return (
    <Screen
      header={(
        <AppBar
          title="Live Tracking"
          onBack={goBack}
          right={job ? (
            <StatusBadge
              label={left ? `⏰ ${left} min left` : meta.statusLabel}
              status={left ? 'emergency' : job.status}
            />
          ) : null}
        />
      )}
      headerColor={colors.background}
      refreshing={!busy}
      onRefresh={load}
    >
      <Banner message={error} />
      <Banner message={notice} tone="success" />
      {job ? (
        <>
          <LiveTrackCard
            liveLabel={partnerLocation
              ? 'PARTNER LIVE LOCATION'
              : jobCoords ? 'JOB LOCATION' : 'LOCATION UNAVAILABLE'}
            etaLabel={meta.etaLabel}
            distanceLabel={meta.distanceLabel}
            person={personFrom(job.engineerName, specialistLine(job) || 'Specialist assignment pending')}
            title={job.title}
            locationLabel={jobLabel || undefined}
            mapCoords={mapOrigin || undefined}
            mapDestinationCoords={mapDestination || undefined}
            mapLabel={jobLabel || undefined}
            liveLocationUpdatedAt={partnerLocation?.location?.updatedAt}
            liveLocationStale={partnerLocation?.stale}
            mapUrl={jobMapUrl || undefined}
            onOpenMap={openJobMap}
            steps={jobTimeline(job)}
            onChat={requestId && job.trackingAvailable ? () => setChatOpen(!chatOpen) : undefined}
            onShare={shareTracking}
            onCancel={isActiveJob(job) && !busy ? cancelRequest : undefined}
          />
          {chatOpen && requestId ? <JobMessagesPanel requestId={requestId} /> : null}
          {requestId ? <CustomerSchedulePanel requestId={requestId} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
