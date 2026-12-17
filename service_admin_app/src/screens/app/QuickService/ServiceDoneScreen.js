import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { customerApi } from '../../../api/resources';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Facts } from '../../../components/Facts';
import { FlowScreen } from '../../../components/FlowScreen';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { ServicePartnerMap } from '../../../components/tracking/ServicePartnerMap';
import { JobMessagesPanel } from '../../../components/tracking/JobMessagesPanel';
import { RequestSuccessPopup } from '../../../components/RequestSuccessPopup';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { DEMO_MODE_ENABLED } from '../../../config/demoMode';

const ACTION_ROUTES = {
  repair_center: 'RepairCenter',
};
const CANCELLABLE_STATUSES = ['searching', 'assigned', 'scheduled', 'in_progress'];

function whenLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

function formatMoney(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function acceptedRequest(request, confirmation) {
  return Boolean(
    request
    && confirmation
    && request.requestNumber
    && confirmation.requestNumber === request.requestNumber
    && confirmation.serviceRequestId === request.id,
  );
}

export function ServiceDoneScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { type, colors } = useTheme();
  const initial = route.params && route.params.serviceRequest;
  const confirmation = route.params && route.params.confirmation;
  const successAlreadyShown = Boolean(route.params && route.params.successAlreadyShown);
  const [request, setRequest] = useState(initial);
  const [payment, setPayment] = useState(null);
  const [travelPayment, setTravelPayment] = useState(null);
  const [signoffOtp, setSignoffOtp] = useState('');
  const [mapData, setMapData] = useState(null);
  const [error, setError] = useState('');
  const [estimateModalVisible, setEstimateModalVisible] = useState(false);
  const [cancelSheet, setCancelSheet] = useState(null);
  const [cancelError, setCancelError] = useState('');
  const [quoteWorking, setQuoteWorking] = useState(false);
  const [paymentWorking, setPaymentWorking] = useState(false);
  const [cancellationWorking, setCancellationWorking] = useState(false);
  const [createPopupVisible, setCreatePopupVisible] = useState(false);
  const [ratingInfo, setRatingInfo] = useState(null);
  const [selectedRating, setSelectedRating] = useState(0);
  const [ratingFeedback, setRatingFeedback] = useState('');
  const [ratingWorking, setRatingWorking] = useState(false);
  const [ratingError, setRatingError] = useState('');
  const requestId = request && request.id;
  const requestStatus = request && request.status;
  const quoteId = request && request.quote && request.quote.id;
  const quoteRevision = request && request.quote && request.quote.revision;
  const quoteStatus = request && request.quote && request.quote.status;
  const paymentStatus = payment && payment.status;
  const ok = acceptedRequest(request, confirmation);
  const previousStatus = useRef(requestStatus);
  const shownEstimate = useRef(null);

  useEffect(() => {
    if (quoteStatus === 'pending_customer') {
      const quoteKey = String(quoteId || quoteRevision || '');
      if (quoteKey && shownEstimate.current !== quoteKey) {
        shownEstimate.current = quoteKey;
        setEstimateModalVisible(true);
      }
    } else {
      setEstimateModalVisible(false);
    }
  }, [quoteId, quoteRevision, quoteStatus]);

  const refreshMap = useCallback(async () => {
    if (!ok || !requestId) return;
    try {
      setMapData(await customerApi.serviceNearbyPartners(requestId));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [ok, requestId]);

  const loadRating = useCallback(async () => {
    if (!ok || !requestId) return;
    try {
      const data = await customerApi.serviceRating(requestId);
      setRatingInfo(data);
      if (data && data.rating) {
        setSelectedRating(data.rating.stars);
        setRatingFeedback(data.rating.feedback || '');
      }
      setRatingError('');
    } catch (err) {
      setRatingError(getErrorMessage(err));
    }
  }, [ok, requestId]);

  const refresh = useCallback(async () => {
    if (!ok || !requestId) return;
    try {
      const data = await customerApi.serviceRequest(requestId);
      if (data && data.serviceRequest && data.serviceRequest.requestNumber) {
        const nextRequest = data.serviceRequest;
        if (previousStatus.current === 'searching' && nextRequest.status === 'assigned') {
          Alert.alert(
            'Specialist accepted your request',
            `${nextRequest.assignedEngineerName || 'An Energy Hub specialist'} accepted request ${nextRequest.requestNumber}.`,
          );
        }
        previousStatus.current = nextRequest.status;
        setRequest(nextRequest);
        const finalPaymentReady = nextRequest.status === 'completed'
          || (nextRequest.status === 'in_progress' && nextRequest.marketplaceJobStage === 'photos_done');
        const travelFeeFlow = nextRequest.marketplaceJobStage === 'customer_declined'
          || nextRequest.tripFeeStatus === 'paid';
        if (finalPaymentReady || travelFeeFlow) {
          const paymentData = await customerApi.servicePayment(requestId);
          setPayment(paymentData && paymentData.payment ? paymentData.payment : null);
          setTravelPayment(paymentData && paymentData.travelFee ? paymentData.travelFee : null);
          if (nextRequest.marketplaceJobStage === 'photos_done'
            && paymentData && paymentData.payment && paymentData.payment.status === 'paid') {
            const otpData = await customerApi.serviceSignoffOtp(requestId);
            setSignoffOtp(otpData && otpData.signoffOtp ? String(otpData.signoffOtp) : '');
          } else {
            setSignoffOtp('');
          }
        } else {
          setPayment(null);
          setTravelPayment(null);
          setSignoffOtp('');
        }
        refreshMap();
        setError('');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [ok, refreshMap, requestId]);

  useEffect(() => {
    if (!ok || successAlreadyShown) return undefined;
    setCreatePopupVisible(true);
    return undefined;
  }, [ok, successAlreadyShown]);

  useFocusEffect(useCallback(() => {
    const active = ['searching', 'assigned', 'scheduled', 'in_progress'].includes(requestStatus);
    const paymentPending = requestStatus === 'completed' && paymentStatus !== 'paid';
    if (!ok || !requestId || (!active && !paymentPending)) return undefined;
    refresh();
    const timer = setInterval(refresh, 12000);
    return () => clearInterval(timer);
  }, [ok, refresh, requestId, requestStatus, paymentStatus]));

  useFocusEffect(useCallback(() => {
    const active = ['searching', 'assigned', 'scheduled', 'in_progress'].includes(requestStatus);
    if (!ok || !requestId || !active) return undefined;
    refreshMap();
    const timer = setInterval(refreshMap, 5000);
    return () => clearInterval(timer);
  }, [ok, refreshMap, requestId, requestStatus]));

  useFocusEffect(useCallback(() => {
    if (requestStatus !== 'completed') return undefined;
    loadRating();
    return undefined;
  }, [loadRating, requestStatus]));

  async function payOnline() {
    setPaymentWorking(true);
    setError('');
    try {
      if (DEMO_MODE_ENABLED) {
        const data = await customerApi.completeDemoServicePayment(requestId);
        setPayment(data && data.payment ? data.payment : null);
        return;
      }
      const data = await customerApi.createServicePaymentLink(requestId);
      const nextPayment = data && data.payment;
      setPayment(nextPayment || null);
      if (nextPayment && nextPayment.paymentUrl) {
        await Linking.openURL(nextPayment.paymentUrl);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPaymentWorking(false);
    }
  }

  async function payVisitFee() {
    setPaymentWorking(true);
    setError('');
    try {
      const data = await customerApi.completeDemoServiceTravelPayment(requestId);
      if (data && data.serviceRequest) setRequest(data.serviceRequest);
      setTravelPayment(data && data.travelFee ? data.travelFee : null);
      await refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPaymentWorking(false);
    }
  }

  async function decideQuote(decision) {
    setQuoteWorking(true);
    setError('');
    try {
      const data = await customerApi.decideServiceQuote(request.id, { decision });
      if (data && data.serviceRequest) {
        setRequest(data.serviceRequest);
      } else {
        await refresh();
      }
      setEstimateModalVisible(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setQuoteWorking(false);
    }
  }

  function closeCancelSheet() {
    if (cancellationWorking) return;
    setCancelSheet(null);
    setCancelError('');
  }

  function confirmCancellation(estimate, notice = '') {
    setCancelError(notice);
    setCancelSheet({ estimate, notice });
  }

  async function submitCancellation(estimate) {
    setCancellationWorking(true);
    setError('');
    setCancelError('');
    try {
      const data = await customerApi.cancelServiceRequest(requestId, {
        note: 'Cancelled by customer from Quick Service.',
        confirmCancellationFee: true,
        expectedCancellationFee: estimate.amount,
      });
      setCancelSheet(null);
      if (data && data.serviceRequest) {
        setRequest(data.serviceRequest);
      } else {
        await refresh();
      }
    } catch (err) {
      if (['CANCELLATION_FEE_CHANGED', 'CANCELLATION_FEE_CONFIRMATION_REQUIRED'].includes(err && err.code)) {
        try {
          const updatedEstimate = err.details && typeof err.details.amount === 'number'
            ? err.details
            : (await customerApi.serviceCancellationEstimate(requestId)).cancellationEstimate;
          setError('The travel estimate changed. Review the updated amount before cancelling.');
          confirmCancellation(updatedEstimate, 'The travel estimate changed. Review the updated amount before cancelling.');
        } catch (estimateError) {
          setError(getErrorMessage(estimateError));
        }
      } else {
        const message = getErrorMessage(err);
        setError(message);
        setCancelError(message);
        setCancelSheet(null);
      }
    } finally {
      setCancellationWorking(false);
    }
  }

  async function cancelRequest() {
    setCancellationWorking(true);
    setError('');
    try {
      const data = await customerApi.serviceCancellationEstimate(requestId);
      confirmCancellation(data.cancellationEstimate || { amount: 0 });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCancellationWorking(false);
    }
  }

  async function submitRating() {
    if (!selectedRating) {
      setRatingError('Select a star rating before submitting.');
      return;
    }
    setRatingWorking(true);
    setRatingError('');
    try {
      const data = await customerApi.submitServiceRating(requestId, {
        rating: selectedRating,
        feedback: ratingFeedback.trim(),
      });
      setRatingInfo(data);
      setSelectedRating(data.rating.stars);
      setRatingFeedback(data.rating.feedback || '');
    } catch (err) {
      setRatingError(getErrorMessage(err));
    } finally {
      setRatingWorking(false);
    }
  }

  function dashboard() {
    const parent = navigation.getParent();
    if (parent) parent.navigate('Dashboard');
    else navigation.navigate('Dashboard');
  }

  if (!ok) {
    return (
      <FlowScreen title="Done" onBack={dashboard}>
        <EmptyState
          title="Request was not submitted"
          message="This screen opens after the service accepts the request."
          action={<Button title="Back to dashboard" variant="secondary" onPress={dashboard} />}
        />
      </FlowScreen>
    );
  }

  const service = [request.categoryName]
    .concat((request.selections || []).map((item) => item.optionName))
    .filter(Boolean)
    .join(' · ');
  const address = [request.siteAddress, request.siteCity].filter(Boolean).join(', ');
  const actionRoute = request.nextAction ? ACTION_ROUTES[request.nextAction] : '';
  const finalPaymentReady = request.status === 'completed'
    || (request.status === 'in_progress' && request.marketplaceJobStage === 'photos_done');
  const visitFeeFlow = request.marketplaceJobStage === 'customer_declined' || request.tripFeeStatus === 'paid';
  const travelFeeDue = request.marketplaceJobStage === 'customer_declined'
    && request.tripFeeStatus === 'payment_due'
    && travelPayment?.status !== 'paid';

  const cancelEstimate = (cancelSheet && cancelSheet.estimate) || {};
  const cancelAmount = Number(cancelEstimate.amount || 0);
  const cancelDistance = Number(cancelEstimate.totalBillableDistanceKm || 0);
  const cancelDetail = cancelAmount > 0
    ? `Estimated travel: ${cancelDistance.toFixed(2)} km · ₹${cancelAmount.toLocaleString('en-IN')}. This is an estimate only; no payment is collected in the app.`
    : 'No partner travel fee is currently estimated. No payment is collected in the app.';
  const cancelQuality = cancelEstimate.trackingQuality === 'verified'
    ? ''
    : '\nGPS tracking was incomplete, so the estimate may need manual review.';

  return (
    <FlowScreen
      title="Done"
      steps={['Category', 'Service', 'Site', 'Review', 'Done']}
      step={4}
      onBack={dashboard}
      error={error}
      onRefresh={refresh}
      footer={(
        <View style={{ gap: 8 }}>
          {actionRoute && request.nextActionLabel ? (
            <Button
              title={request.nextActionLabel}
              variant="secondary"
              onPress={() => {
                const parent = navigation.getParent();
                if (parent) parent.navigate(actionRoute);
              }}
            />
          ) : null}
          {finalPaymentReady && payment && payment.amount > 0 && payment.status !== 'paid' && payment.status !== 'not_due' ? (
            <Button
              title={paymentWorking
                ? (DEMO_MODE_ENABLED ? 'Completing demo payment…' : 'Preparing secure payment…')
                : DEMO_MODE_ENABLED
                  ? 'Simulate payment success'
                  : `Pay ₹${Number(payment.amount || 0).toLocaleString('en-IN')} online`}
              loading={paymentWorking}
              onPress={payOnline}
            />
          ) : null}
          {travelFeeDue && DEMO_MODE_ENABLED ? (
            <Button
              title={paymentWorking ? 'Completing demo visit payment…' : `Simulate visit-fee payment · ₹${Number(request.tripFeeAmount || 0).toLocaleString('en-IN')}`}
              loading={paymentWorking}
              onPress={payVisitFee}
            />
          ) : null}
          {CANCELLABLE_STATUSES.includes(request.status) && request.marketplaceJobStage !== 'customer_declined' ? (
            <Button
              title="Cancel request"
              variant="danger"
              loading={cancellationWorking}
              onPress={cancelRequest}
            />
          ) : null}
          <Button title="Back to dashboard" onPress={dashboard} />
        </View>
      )}
    >
      <Text style={type.display} accessibilityRole="header">Request submitted</Text>
      <Text style={type.muted}>
        {request.statusLabel || request.status}
        {request.status === 'searching' ? ' The first eligible Energy Hub partner to accept will be assigned.' : ''}
        {request.status === 'cancelled' && request.tripFeeStatus !== 'paid' ? ' No payment was collected in the app.' : ''}
        {request.status === 'cancelled' && request.tripFeeStatus === 'paid' ? ' The visit/travel fee was simulated as paid; no real money was charged.' : ''}
      </Text>
      {request.assignedEngineerName ? (
        <Text style={[type.muted, { fontWeight: '700' }]}>
          Accepted by {request.assignedEngineerName}
        </Text>
      ) : null}
      {confirmation.offerDispatchStatus === 'marketplace_open' ? (
        <Text style={type.muted}>This request is live for eligible specialists. The first one to accept gets assigned; there is no turn timer.</Text>
      ) : null}
      <StatusBadge label={request.statusLabel || request.status} status={request.status} />
      <Facts rows={[
        {
          label: 'Service priority',
          value: (request.priorityLevel || 'standard').charAt(0).toUpperCase()
            + (request.priorityLevel || 'standard').slice(1),
        },
        {
          label: 'Extra charge',
          value: `₹${Number(request.priorityOffer || 0).toLocaleString('en-IN')}`,
        },
        {
          label: 'Requested timing',
          value: request.priorityLevel === 'critical'
            ? 'No date or time required'
            : request.priorityLevel === 'urgent'
              ? `Within ${request.requestedWithinHours || 2} hours`
              : [request.preferredDate, request.preferredTime].filter(Boolean).join(' · ') || 'No date or time selected',
        },
      ]} />
      {['searching', 'assigned', 'scheduled', 'in_progress'].includes(request.status) ? (
        <View style={{ gap: 8 }}>
          <Text style={[type.display, { fontSize: 18 }]}>
            {request.marketplacePartnerAssigned
              ? 'Assigned specialist live location'
              : `Nearby Energy Hub specialists · ${mapData?.nearbyCount || 0}`}
          </Text>
          <ServicePartnerMap
            site={mapData?.site || { latitude: request.siteLatitude, longitude: request.siteLongitude }}
            nearbyPartners={mapData?.nearbyPartners || []}
            assigned={mapData?.assigned || null}
          />
        </View>
      ) : null}
      {request.marketplacePartnerAssigned && ['assigned', 'in_progress'].includes(request.status) ? (
        <JobMessagesPanel requestId={requestId} />
      ) : null}
      {request.tripEstimate && request.marketplacePartnerAssigned ? (
        <View style={{ gap: 6, padding: 12, borderWidth: 1, borderRadius: 12 }}>
          <Text style={[type.display, { fontSize: 17 }]}>Travel estimate</Text>
          <Facts rows={[
            { label: 'Distance tracked', value: `${Number(request.tripEstimate.travelledKm || 0).toFixed(2)} km` },
            { label: 'Visit after arrival', value: request.tripEstimate.visitEstimateAmount == null
              ? `₹${request.tripEstimate.minimumVisitFee} minimum + ₹${request.tripEstimate.perKmRate}/km`
              : `₹${Number(request.tripEstimate.visitEstimateAmount).toLocaleString('en-IN')}` },
            { label: 'Cancel now', value: `₹${Number(request.tripEstimate.cancellationEstimateAmount || 0).toLocaleString('en-IN')} estimated` },
            { label: 'GPS status', value: request.tripEstimate.trackingQuality === 'verified'
              ? request.tripEstimate.trackingStatus
              : 'Incomplete; manual review may be needed' },
          ]} />
          <Text style={type.muted}>Travel GPS is foreground-only. These are estimates; no payment is collected automatically.</Text>
        </View>
      ) : null}
      {request.marketplaceJobStage === 'photos_done' ? (
        <Text style={type.muted}>
          Review and pay the final service amount after the work photos are uploaded. The partner can request the sign-off OTP only after payment is confirmed.
        </Text>
      ) : null}
      {request.quote && request.quote.status === 'pending_customer' ? (
        <Modal
          visible={estimateModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setEstimateModalVisible(false)}
        >
          <View style={styles.estimateBackdrop}>
            <View style={[styles.estimateDialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <ScrollView contentContainerStyle={styles.estimateContent}>
                <Text style={[type.display, { fontSize: 20 }]}>Review service estimate</Text>
                <Text style={type.muted}>
                  Estimate revision {request.quote.revision}. Approve before the specialist starts repair work.
                </Text>
                <View style={styles.estimateRows}>
                  <View style={styles.estimateRow}>
                    <Text style={type.body}>Service charge</Text>
                    <Text style={type.body}>{formatMoney(request.quote.serviceCharge)}</Text>
                  </View>
                  {Number(request.quote.prioritySurcharge || 0) > 0 ? (
                    <View style={styles.estimateRow}>
                      <Text style={type.body}>Priority extra charge</Text>
                      <Text style={type.body}>{formatMoney(request.quote.prioritySurcharge)}</Text>
                    </View>
                  ) : null}
                  {(request.quote.parts || []).map((part, index) => (
                    <View key={`${part.name}-${index}`} style={styles.estimatePart}>
                      <Text style={type.body}>{part.name} × {part.quantity}</Text>
                      <Text style={type.muted}>
                        {formatMoney(part.unitCost)} each · {formatMoney(part.lineTotal)}
                      </Text>
                    </View>
                  ))}
                  <View style={styles.estimateRow}>
                    <Text style={type.body}>Parts subtotal</Text>
                    <Text style={type.body}>{formatMoney(request.quote.partsTotal)}</Text>
                  </View>
                  <View style={styles.estimateRow}>
                    <Text style={type.body}>Subtotal</Text>
                    <Text style={type.body}>{formatMoney(request.quote.subtotalAmount)}</Text>
                  </View>
                  <View style={styles.estimateRow}>
                    <Text style={type.body}>{`GST (${Number(request.quote.gstRate || 0)}%)`}</Text>
                    <Text style={type.body}>{formatMoney(request.quote.gstAmount)}</Text>
                  </View>
                  <View style={[styles.estimateRow, styles.estimateTotal]}>
                    <Text style={[type.display, { fontSize: 16 }]}>Total payable if approved</Text>
                    <Text style={[type.display, { fontSize: 16 }]}>{formatMoney(request.quote.totalAmount)}</Text>
                  </View>
                </View>
                <Text style={type.muted}>
                  If you decline, no repair or parts charge is payable. Only the visit/travel fee applies
                  {request.tripEstimate && request.tripEstimate.visitEstimateAmount != null
                    ? `: ${formatMoney(request.tripEstimate.visitEstimateAmount)}`
                    : ` (${formatMoney(request.tripEstimate && request.tripEstimate.minimumVisitFee)} minimum + ${formatMoney(request.tripEstimate && request.tripEstimate.perKmRate)}/km)`}.
                </Text>
                <Button
                  title="Approve estimate"
                  loading={quoteWorking}
                  onPress={() => decideQuote('approve')}
                />
                <Button
                  title="Decline · pay visit/travel fee only"
                  variant="danger"
                  loading={quoteWorking}
                  onPress={() => decideQuote('reject')}
                />
                <Button
                  title="Review later"
                  variant="secondary"
                  disabled={quoteWorking}
                  onPress={() => setEstimateModalVisible(false)}
                />
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
      {(finalPaymentReady || visitFeeFlow) && payment ? (
        <View style={{ gap: 8 }}>
          {visitFeeFlow ? (
            <>
              <Text style={[type.display, { fontSize: 18 }]}>Visit / travel fee</Text>
              <Facts rows={[
                { label: 'Amount', value: `₹${Number(request.tripFeeAmount || 0).toLocaleString('en-IN')}` },
                { label: 'Status', value: travelPayment?.status === 'paid' ? 'Payment confirmed' : 'Payment due' },
              ]} />
              {travelPayment?.demo ? (
                <Text style={[type.muted, { color: colors.success }]}>
                  Demo visit payment completed. No real money was charged; the request is closed.
                </Text>
              ) : DEMO_MODE_ENABLED ? (
                <Text style={type.muted}>
                  Demo only: this simulates paying the server-calculated visit and travel estimate. No money is transferred.
                </Text>
              ) : (
                <Text style={type.muted}>Travel-fee payments are not configured on this server.</Text>
              )}
            </>
          ) : (
            <>
              <Text style={[type.display, { fontSize: 18 }]}>Customer payment</Text>
              {DEMO_MODE_ENABLED && payment.status !== 'paid' ? (
                <Text style={type.muted}>
                  Demo only: this marks the approved service total as simulated paid before sign-off. No real money is charged or transferred.
                </Text>
              ) : null}
              {payment.demo ? (
                <Text style={[type.muted, { color: colors.success }]}>
                  Demo payment completed. No real money was charged.
                </Text>
              ) : null}
              <Facts rows={[
                { label: 'Amount', value: `₹${Number(payment.amount || 0).toLocaleString('en-IN')}` },
                { label: 'Status', value: payment.status === 'paid' ? 'Payment confirmed' : payment.status === 'pending' ? 'Payment due' : payment.status === 'processing' ? 'Payment link is being prepared' : payment.status },
              ]} />
              {payment.status === 'paid' && payment.demo ? (
                <Text style={type.muted}>Demo only — no real payment or partner payout was made.</Text>
              ) : payment.status === 'paid' ? (
                <Text style={type.muted}>Payment received. The partner payout will be processed separately.</Text>
              ) : payment.amount <= 0 ? (
                <Text style={type.muted}>The final service amount is not available yet. Contact support before making a payment.</Text>
              ) : (
                <Text style={type.muted}>Payment is confirmed by the server before sign-off and partner payout.</Text>
              )}
            </>
          )}
        </View>
      ) : null}
      {signoffOtp ? (
        <View style={{ gap: 8, padding: 12, borderWidth: 1, borderRadius: 12 }}>
          <Text style={[type.display, { fontSize: 18 }]}>Customer sign-off OTP</Text>
          <Text style={[type.display, { fontSize: 28, letterSpacing: 5 }]}>{signoffOtp}</Text>
          <Text style={type.muted}>
            Share this 6-digit code with the partner to complete the service.
          </Text>
        </View>
      ) : null}
      {request.quote ? (
        <View style={{ gap: 8, padding: 14, borderRadius: 12, borderWidth: 1 }}>
          <Text style={[type.display, { fontSize: 18 }]}>Partner estimate · Revision {request.quote.revision}</Text>
          <Facts
            rows={[
              { label: 'Service charge', value: `₹${Number(request.quote.serviceCharge || 0).toLocaleString('en-IN')}` },
              ...(Number(request.quote.prioritySurcharge || 0) > 0
                ? [{ label: 'Priority extra charge', value: formatMoney(request.quote.prioritySurcharge) }]
                : []),
              { label: 'Parts', value: `₹${Number(request.quote.partsTotal || 0).toLocaleString('en-IN')}` },
              ...(request.quote.subtotalAmount === undefined
                ? []
                : [{ label: 'Subtotal', value: formatMoney(request.quote.subtotalAmount) }]),
              ...(request.quote.gstAmount === undefined
                ? []
                : [{ label: `GST (${Number(request.quote.gstRate || 0)}%)`, value: formatMoney(request.quote.gstAmount) }]),
              { label: 'Estimated total', value: formatMoney(request.quote.totalAmount) },
              { label: 'Decision', value: request.quote.status.replace(/_/g, ' ') },
            ]}
          />
          {(request.quote.parts || []).length ? (
            <Facts rows={request.quote.parts.map((part) => ({
              label: `${part.name} × ${part.quantity}`,
              value: `₹${Number(part.lineTotal || 0).toLocaleString('en-IN')}`,
            }))} />
          ) : null}
          {request.quote.status === 'pending_customer' ? (
            <>
              <Text style={type.muted}>Review the estimate before the partner continues with parts and repair work.</Text>
              <Button title="Review full estimate" variant="secondary" onPress={() => setEstimateModalVisible(true)} />
            </>
          ) : request.quote.status === 'approved' ? (
            <Text style={type.muted}>Estimate approved. The partner can continue the work.</Text>
          ) : request.quote.status === 'rejected' ? (
            <Text style={type.muted}>
              {request.tripFeeStatus === 'paid'
                ? 'Service declined and the visit/travel fee was paid. The request is closed.'
                : 'Service declined. The server calculated a visit and travel fee; pay it to close the request and release the specialist.'}
            </Text>
          ) : null}
        </View>
      ) : null}
      {request.status === 'completed' && ratingInfo && ratingInfo.eligible ? (
        <View style={styles.ratingCard}>
          <Text style={[type.display, { fontSize: 18 }]}>Rate your service partner</Text>
          {ratingInfo.rating ? (
            <>
              <View style={styles.stars} accessibilityLabel={`${ratingInfo.rating.stars} out of 5 stars`}>
                {Array.from({ length: 5 }, (_, index) => (
                  <Text key={index} style={[styles.star, index < ratingInfo.rating.stars && styles.starSelected]}>★</Text>
                ))}
              </View>
              <Text style={type.muted}>Thanks for your feedback. You have already rated this completed job.</Text>
              {ratingInfo.rating.feedback ? <Text style={type.body}>{ratingInfo.rating.feedback}</Text> : null}
            </>
          ) : (
            <>
              <Text style={type.muted}>How was the work? Your rating helps customers find reliable partners.</Text>
              <View style={styles.stars}>
                {Array.from({ length: 5 }, (_, index) => {
                  const value = index + 1;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}
                      accessibilityState={{ checked: selectedRating === value }}
                      disabled={ratingWorking}
                      onPress={() => setSelectedRating(value)}
                      hitSlop={8}
                    >
                      <Text style={[styles.star, value <= selectedRating && styles.starSelected]}>★</Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                accessibilityLabel="Optional feedback"
                placeholder="Add a comment (optional)"
                value={ratingFeedback}
                onChangeText={setRatingFeedback}
                maxLength={1000}
                multiline
                editable={!ratingWorking}
                style={[
                  styles.feedbackInput,
                  { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              />
              {ratingError ? <Text style={styles.ratingError}>{ratingError}</Text> : null}
              <Button title="Submit rating" loading={ratingWorking} onPress={submitRating} />
            </>
          )}
        </View>
      ) : null}
      {request.status === 'completed' && ratingError && !ratingInfo ? (
        <View style={styles.ratingCard}>
          <Text style={styles.ratingError}>{ratingError}</Text>
          <Button title="Retry loading rating" variant="secondary" onPress={loadRating} />
        </View>
      ) : null}
      <Facts
        rows={[
          { label: 'Request number', value: request.requestNumber },
          { label: 'Status', value: request.statusLabel || request.status },
          { label: 'Service', value: service },
          { label: 'Site', value: request.siteName },
          { label: 'Address', value: address },
          { label: 'Site type', value: request.siteType },
          { label: 'Company', value: request.companyName },
          { label: 'Specialist', value: request.assignedEngineerName },
          { label: 'Submitted', value: whenLabel(request.submittedAt) },
          { label: 'Next step', value: !actionRoute ? request.nextActionLabel : '' },
        ]}
      />
      {(request.answers || []).length ? (
        <Facts
          rows={request.answers.map((answer) => ({
            label: answer.label,
            value: answer.displayValue,
          }))}
        />
      ) : null}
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
            <Text style={styles.cancelTitle}>Cancel request?</Text>
            <Text style={styles.cancelDetail}>{`${cancelDetail}${cancelQuality}`}</Text>
            {cancelSheet && cancelSheet.notice ? (
              <Text style={styles.cancelNotice}>{cancelSheet.notice}</Text>
            ) : null}
            {cancelError ? <Text style={styles.cancelError}>{cancelError}</Text> : null}
            <View style={styles.cancelActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Keep request"
                disabled={cancellationWorking}
                onPress={closeCancelSheet}
                style={({ pressed }) => [styles.cancelKeep, pressed && styles.cancelPressed]}
              >
                <Text style={styles.cancelKeepText}>Keep request</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm cancellation"
                disabled={cancellationWorking}
                onPress={() => submitCancellation(cancelEstimate)}
                style={({ pressed }) => [styles.cancelConfirm, pressed && styles.cancelPressed]}
              >
                <Text style={styles.cancelConfirmText}>
                  {cancellationWorking ? 'Cancelling…' : 'Confirm cancellation'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <RequestSuccessPopup
        visible={createPopupVisible}
        title="Request created!"
        message="Your service request has been confirmed. Eligible Energy Hub specialists are being matched now."
        reference={request && request.requestNumber ? `Request ID · ${request.requestNumber}` : undefined}
        onOk={() => setCreatePopupVisible(false)}
      />
    </FlowScreen>
  );
}

const styles = {
  cancelBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(8, 15, 28, 0.55)',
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
    color: '#475569',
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
    color: '#0F172A',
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
  estimateBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  estimateDialog: {
    maxHeight: '85%',
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  estimateContent: {
    gap: 14,
    padding: 20,
  },
  estimateRows: {
    gap: 8,
  },
  estimateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  estimatePart: {
    gap: 2,
    paddingLeft: 12,
  },
  estimateTotal: {
    borderTopWidth: 1,
    borderTopColor: '#cbd2dc',
    paddingTop: 10,
  },
  ratingCard: {
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  stars: {
    flexDirection: 'row',
    gap: 7,
  },
  star: {
    color: '#a0a7b2',
    fontSize: 34,
    lineHeight: 40,
  },
  starSelected: {
    color: '#e5a317',
  },
  feedbackInput: {
    minHeight: 86,
    padding: 12,
    borderWidth: 1,
    borderColor: '#cbd2dc',
    borderRadius: 10,
    textAlignVertical: 'top',
  },
  ratingError: {
    color: '#b42318',
  },
};
