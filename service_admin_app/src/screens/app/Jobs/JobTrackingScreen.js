import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { customerApi, fieldApi } from '../../../api/resources';
import { googleMapsUrl, openLiveMap, siteCoords } from '../../../utils/liveMap';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { Screen } from '../../../components/Screen';
import { SkeletonStack } from '../../../components/Skeleton';
import { LiveTrackCard, personFrom } from '../../../components/tracking/LiveTrackCard';
import { ChatScreen } from '../Chat/ChatScreen';
import { CustomerSchedulePanel } from '../../../components/tracking/CustomerSchedulePanel';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { dialPhone, supportPhoneFromEnv } from '../../../constants/supportContact';
import {
  isActiveJob,
  jobStatusLabel,
  jobTimeline,
  jobTrackMeta,
  loadJobRecord,
  minutesLeft,
  specialistLine,
} from './jobsView';

function cancelLabelName(job) {
  const title = job && (job.title || job.equipment || job.code || job.id);
  return title ? `Cancel request ${title}?` : 'Cancel request?';
}

function validCancellationEstimate(estimate) {
  return Boolean(
    estimate
    && Number.isFinite(Number(estimate.amount))
    && Number.isFinite(Number(estimate.baseAmount))
    && Number.isFinite(Number(estimate.feePercent))
    && typeof estimate.lifecycleStatus === 'string',
  );
}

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
  const [cancelSheet, setCancelSheet] = useState(null);
  const [cancelError, setCancelError] = useState('');
  const requestId = typeof jobId === 'string' && jobId.startsWith('qs:')
    ? jobId.slice(3)
    : null;

  useEffect(() => {
    if (route.params && route.params.openChat && requestId) setChatOpen(true);
  }, [requestId, route.params]);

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

  function closeCancelSheet() {
    if (busy) return;
    setCancelSheet(null);
    setCancelError('');
  }

  async function submitCancellation(estimate) {
    if (!job || !validCancellationEstimate(estimate)) {
      setCancelError('The cancellation fee could not be verified. Reopen this confirmation and try again.');
      return;
    }
    setBusy(true);
    setError('');
    setCancelError('');
    try {
      if (requestId) {
        await customerApi.cancelServiceRequest(requestId, {
          note: 'Cancelled by customer from job tracking.',
          confirmCancellationFee: true,
          expectedCancellationFee: estimate.amount,
          expectedCancellationFeePercent: estimate.feePercent,
          expectedCancellationBaseAmount: estimate.baseAmount,
          expectedCancellationStatus: estimate.lifecycleStatus,
        });
      } else {
        await fieldApi.setJobStatus(job.id, { status: 'cancelled' });
      }
      setCancelSheet(null);
      setNotice('Request cancelled. No payment was collected in the app.');
      await load();
    } catch (err) {
      if (requestId && err && err.code === 'CANCELLATION_HELP_REQUIRED') {
        setCancelSheet(null);
        setNotice('A provider accepted the request. Review cancellation options in Help & Support.');
        navigation.navigate('HelpSupport', { activeRequestId: requestId });
      } else if (requestId && ['CANCELLATION_FEE_CHANGED', 'CANCELLATION_FEE_CONFIRMATION_REQUIRED'].includes(err && err.code)) {
        const feeChangedNotice = 'The cancellation fee changed. Review the updated amount before cancelling.';
        setCancelSheet({ estimate: null, busy: false, notice: feeChangedNotice });
        setCancelError(feeChangedNotice);
        try {
          const response = await customerApi.serviceCancellationEstimate(requestId);
          const updated = response && response.cancellationEstimate;
          if (!validCancellationEstimate(updated)) {
            throw new Error('The updated cancellation fee could not be verified.');
          }
          setCancelSheet({ estimate: updated, busy: false, notice: feeChangedNotice });
        } catch (estimateError) {
          setCancelSheet(null);
          const message = getErrorMessage(estimateError);
          setCancelError(message);
          setError(message);
        }
      } else {
        const message = getErrorMessage(err);
        setCancelError(message);
        setError(message);
        setCancelSheet(null);
      }
    } finally {
      setBusy(false);
    }
  }

  function confirmCancellation(estimate) {
    setCancelError('');
    setCancelSheet({ estimate, busy: false, notice: '' });
  }

  async function cancelRequest() {
    if (!job) return;
    if (!requestId || ['searching', 'open'].includes(job.status)) {
      confirmCancellation({
        amount: 0,
        baseAmount: 0,
        feePercent: 0,
        lifecycleStatus: job.status || 'searching',
        stageLabel: jobStatusLabel(job.status),
        baseDescription: requestId
          ? 'Free cancellation before provider acceptance.'
          : 'No fee applies to this job type.',
      });
      return;
    }
    navigation.navigate('HelpSupport', { activeRequestId: requestId });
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
  const cancelTitleCopy = cancelLabelName(job);
  const left = minutesLeft(job);
  const jobCoords = siteCoords(partnerLocation?.site) || siteCoords(job) || siteCoords(job && job.site);
  const mapOrigin = partnerLocation?.location || jobCoords;
  const mapDestination = partnerLocation?.location ? jobCoords : null;
  const jobLabel = (job && (job.location || job.address || job.siteName)) || '';
  const jobMapUrl = (jobCoords || jobLabel) ? googleMapsUrl({ coords: jobCoords, label: jobLabel }) : '';
  const canCancelDirectly = requestId
    ? ['searching', 'open'].includes(job.status)
    : isActiveJob(job);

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
            onCancel={canCancelDirectly && !busy ? cancelRequest : undefined}
          />
          {requestId && isActiveJob(job) && !canCancelDirectly ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('HelpSupport', { activeRequestId: requestId })}
              style={[styles.helpButton, { borderColor: colors.primary, backgroundColor: colors.surface }]}
            >
              <Text style={[styles.helpButtonText, { color: colors.primary }]}>Need help with this service?</Text>
            </Pressable>
          ) : null}
          {requestId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Call support"
              onPress={() => {
                dialPhone(supportPhoneFromEnv()).catch((err) => {
                  setError(getErrorMessage(err, 'Could not open the phone dialer.'));
                });
              }}
              style={[styles.helpButton, { borderColor: colors.primary, backgroundColor: colors.surface }]}
            >
              <Text style={[styles.helpButtonText, { color: colors.primary }]}>Call support</Text>
            </Pressable>
          ) : null}
          {chatOpen && requestId ? <ChatScreen route={{ params: { type: 'job', jobId: requestId } }} /> : null}
          {requestId ? <CustomerSchedulePanel requestId={requestId} /> : null}
          <Modal
            visible={Boolean(cancelSheet)}
            transparent
            animationType="fade"
            onRequestClose={closeCancelSheet}
          >
            <View style={styles.cancelBackdrop}>
              <View
                accessibilityViewIsModal
                style={[styles.cancelCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={styles.cancelTitle}>{cancelTitleCopy}</Text>
                {(() => {
                  const estimate = cancelSheet && cancelSheet.estimate;
                  const amount = estimate ? Number(estimate.amount) : null;
                  const feePercent = estimate ? Number(estimate.feePercent) : null;
                  const baseAmount = estimate ? Number(estimate.baseAmount) : null;
                  return (
                    <View style={styles.cancelCopy}>
                      <Text style={[styles.cancelDetail, { color: colors.textSecondary }]}>
                        {`Request · ${job.title || job.code || job.id}`}
                      </Text>
                      <Text style={[styles.cancelDetail, { color: colors.textSecondary }]}>
                        {`Cancellation stage · ${(estimate && estimate.stageLabel) || jobStatusLabel(job.status)}`}
                      </Text>
                      {estimate ? (
                        <>
                          <Text style={[styles.cancelDetail, { color: colors.textSecondary }]}>
                            {amount > 0
                              ? `Cancellation fee · ₹${amount.toLocaleString('en-IN')} (${feePercent}% of ₹${baseAmount.toLocaleString('en-IN')} · ${estimate.baseDescription})`
                              : `Cancellation fee · ₹0 (${feePercent}% at this stage · ${estimate.baseDescription})`}
                          </Text>
                          <Text style={[styles.cancelDetail, { color: colors.textSecondary }]}>
                            The fee is recorded with the request; payment is not collected in this app.
                          </Text>
                        </>
                      ) : (
                        <Text style={[styles.cancelDetail, { color: colors.textSecondary }]}>
                          Refreshing the current cancellation fee. Do not confirm until it appears.
                        </Text>
                      )}
                    </View>
                  );
                })()}
                {cancelSheet && cancelSheet.notice ? (
                  <Text style={styles.cancelNotice}>{cancelSheet.notice}</Text>
                ) : null}
                {cancelError ? <Text style={styles.cancelError}>{cancelError}</Text> : null}
                <View style={styles.cancelActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Keep request"
                    disabled={busy}
                    onPress={closeCancelSheet}
                    style={({ pressed }) => [styles.cancelKeep, pressed && styles.cancelPressed]}
                  >
                    <Text style={[styles.cancelKeepText, { color: colors.primary }]}>Keep request</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Confirm cancellation"
                    disabled={busy || !validCancellationEstimate(cancelSheet && cancelSheet.estimate)}
                    onPress={() => submitCancellation((cancelSheet && cancelSheet.estimate) || { amount: 0 })}
                    style={({ pressed }) => [styles.cancelConfirm, pressed && styles.cancelPressed]}
                  >
                    <Text style={styles.cancelConfirmText}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cancelBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(8, 15, 28, 0.55)',
  },
  helpButton: {
    minHeight: 48,
    marginTop: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  cancelCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.24,
    shadowRadius: 26,
    elevation: 10,
  },
  cancelTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0F172A',
  },
  cancelDetail: {
    fontSize: 14,
    lineHeight: 20,
  },
  cancelNotice: {
    fontSize: 12,
    lineHeight: 17,
    color: '#B45309',
    fontWeight: '600',
  },
  cancelError: {
    fontSize: 12,
    lineHeight: 17,
    color: '#B91C1C',
  },
  cancelActions: {
    marginTop: 4,
    flexDirection: 'row',
    gap: 10,
  },
  cancelCopy: {
    gap: 7,
  },
  cancelKeep: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  cancelKeepText: {
    fontSize: 14,
    fontWeight: '700',
  },
  cancelConfirm: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#B91C1C',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  cancelConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  cancelPressed: {
    opacity: 0.85,
  },
});
