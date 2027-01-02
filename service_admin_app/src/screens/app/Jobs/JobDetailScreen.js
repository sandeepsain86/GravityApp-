import { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { customerApi } from '../../../api/resources';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { Button } from '../../../components/Button';
import { Screen } from '../../../components/Screen';
import { SkeletonStack } from '../../../components/Skeleton';
import { Card } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { PaymentMethodSheet } from '../../../components/PaymentMethodSheet';
import { useTheme } from '../../../theme/ThemeContext';
import { DEMO_MODE_ENABLED } from '../../../config/demoMode';
import { getErrorMessage } from '../../../utils/errors';
import { formatWhen } from '../../../utils/format';
import {
  isDoneJob,
  isTrackableJob,
  jobCost,
  jobStatusLabel,
  jobWhen,
  loadJobRecord,
  specialistLine,
} from './jobsView';

function Row({ label, value, trailing }) {
  const { colors, type } = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <Text style={[type.small, { color: colors.textTertiary }]}>{label}</Text>
      {trailing || (
        <Text style={[type.heading, styles.value, { color: colors.text }]}>{value || '—'}</Text>
      )}
    </View>
  );
}

export function JobDetailScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { colors, type } = useTheme();
  const jobId = route.params && route.params.jobId;
  const fallback = route.params && route.params.job;
  const [job, setJob] = useState(fallback || null);
  const [loading, setLoading] = useState(!fallback);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [quoteWorking, setQuoteWorking] = useState(false);
  const [payment, setPayment] = useState(null);
  const [paymentWorking, setPaymentWorking] = useState(false);
  const [paymentSheetVisible, setPaymentSheetVisible] = useState(false);
  const [signoffOtp, setSignoffOtp] = useState('');

  const load = useCallback(async () => {
    if (!jobId) {
      setError('This job could not be opened.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const record = await loadJobRecord(jobId, fallback);
      setJob(record);
      if (record && record.source === 'quick_service' && record.status === 'in_progress') {
        const requestId = String(record.id).startsWith('qs:')
          ? String(record.id).slice(3)
          : '';
        if (requestId) {
          const paymentData = await customerApi.servicePayment(requestId);
          setPayment(paymentData && paymentData.payment ? paymentData.payment : null);
          if (paymentData && paymentData.payment && paymentData.payment.status === 'paid') {
            const otpData = await customerApi.serviceSignoffOtp(requestId);
            setSignoffOtp(otpData && otpData.signoffOtp ? String(otpData.signoffOtp) : '');
          } else {
            setSignoffOtp('');
          }
        }
      } else {
        setPayment(null);
        setSignoffOtp('');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [fallback, jobId]);

  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(() => load(), 12000);
    return () => clearInterval(timer);
  }, [load]));

  async function openInvoice() {
    setNotice('');
    const url = job && (job.invoiceUrl || job.gstInvoiceUrl);
    if (url) {
      try {
        await Linking.openURL(url);
        return;
      } catch (_error) {
        setError('The invoice link could not be opened.');
        return;
      }

    }
    Alert.alert(
      'GST Invoice',
      'The GST invoice is generated after the job is closed. It will appear here as soon as accounts publish it.',
    );
  }

  async function payNow() {
    const requestId = job && job.source === 'quick_service' && String(job.id).startsWith('qs:')
      ? String(job.id).slice(3)
      : '';
    if (!requestId) {
      setError('This payment could not be opened. Refresh the job and try again.');
      return;
    }
    setPaymentWorking(true);
    setError('');
    try {
      if (DEMO_MODE_ENABLED) {
        const data = await customerApi.completeDemoServicePayment(requestId);
        setPayment(data && data.payment ? data.payment : null);
        setNotice('Demo payment completed. No real money was charged.');
      } else {
        const data = await customerApi.createServicePaymentLink(requestId);
        const nextPayment = data && data.payment;
        setPayment(nextPayment || null);
        if (nextPayment && nextPayment.paymentUrl) {
          await Linking.openURL(nextPayment.paymentUrl);
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPaymentWorking(false);
      setPaymentSheetVisible(false);
    }
  }

  async function decideQuote(decision) {
    const requestId = job && job.source === 'quick_service' && String(job.id).startsWith('qs:')
      ? String(job.id).slice(3)
      : '';
    if (!requestId) {
      setError('This service estimate could not be updated. Refresh the job and try again.');
      return;
    }

    setQuoteWorking(true);
    setError('');
    try {
      const data = await customerApi.decideServiceQuote(requestId, { decision });
      if (data && data.serviceRequest) {
        const request = data.serviceRequest;
        setJob((current) => current && ({
          ...current,
          status: request.status || current.status,
          estimateAmount: request.quote ? request.quote.totalAmount : current.estimateAmount,
          quote: request.quote || null,
          tripFeeStatus: request.tripFeeStatus || current.tripFeeStatus,
        }));
      } else {
        await load();
      }
      setNotice(decision === 'approve'
        ? 'Estimate approved. The partner can continue the work.'
        : 'Estimate declined. Only the server-calculated visit/travel fee applies.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setQuoteWorking(false);
    }
  }

  if (loading && !job) {
    return (
      <Screen header={<AppBar title="Job Details" onBack={() => navigation.goBack()} />}>
        <SkeletonStack rows={4} />
      </Screen>
    );
  }

  const cost = job ? jobCost(job) : '';

  return (
    <Screen
      header={<AppBar title="Job Details" onBack={() => navigation.goBack()} />}
      headerColor={colors.background}
      refreshing={Boolean(job)}
      onRefresh={() => { setLoading(true); load(); }}
    >
      <Banner message={error} />
      <Banner message={notice} tone="success" />

      {job ? (
        <>
          <Card style={styles.card}>
            <Row label="Job" value={job.title} />
            <Row label="Job ID" value={job.code || String(job.id).slice(0, 8)} />
            <Row
              label="Status"
              trailing={<StatusBadge label={jobStatusLabel(job.status)} status={job.status} />}
            />
            <Row label="Specialist" value={specialistLine(job) || 'Assignment pending'} />
            <Row label="Location" value={job.location || 'Company site'} />
            <View style={styles.lastRow}>
              <Text style={[type.small, { color: colors.textTertiary }]}>Date</Text>
              <Text style={[type.heading, styles.value, { color: colors.text }]}>
                {formatWhen(jobWhen(job)) || '—'}
              </Text>
            </View>
          </Card>

          <Card style={styles.card}>
            <View style={styles.lastRow}>
              <Text style={[type.small, { color: colors.textTertiary }]}>
                {isDoneJob(job) ? 'Final cost' : 'Estimated cost'}
              </Text>
              <Text style={[type.heading, { color: colors.success }]}>{cost || 'GST invoice on completion'}</Text>
            </View>
          </Card>

          {job.source === 'quick_service' && job.quote ? (
            <Card style={styles.estimateCard}>
              <Text style={[type.heading, { color: colors.text }]}>
                Partner estimate · Revision {job.quote.revision}
              </Text>
              <Row label="Service charge" value={formatMoney(job.quote.serviceCharge)} />
              {Number(job.quote.diagnosisCharge || 0) > 0 ? (
                <Row label="Diagnosis charge" value={formatMoney(job.quote.diagnosisCharge)} />
              ) : null}
              {(job.quote.parts || []).map((part, index) => (
                <Row
                  key={`${part.name}-${index}`}
                  label={`${part.name} × ${part.quantity}`}
                  value={formatMoney(part.lineTotal)}
                />
              ))}
              {(job.quote.additionalCharges || []).map((charge, index) => (
                <Row
                  key={`${charge.description}-${index}`}
                  label={charge.description}
                  value={formatMoney(charge.amount)}
                />
              ))}
              <Row label="Parts subtotal" value={formatMoney(job.quote.partsTotal)} />
              {job.quote.subtotalAmount == null ? null : (
                <Row label="Subtotal" value={formatMoney(job.quote.subtotalAmount)} />
              )}
              {job.quote.gstAmount == null ? null : (
                <Row
                  label={`GST (${Number(job.quote.gstRate || 0)}%)`}
                  value={formatMoney(job.quote.gstAmount)}
                />
              )}
              <View style={[styles.lastRow, { borderTopColor: colors.border, borderTopWidth: 1 }]}>
                <Text style={[type.heading, { color: colors.text }]}>Total if approved</Text>
                <Text style={[type.heading, { color: colors.text }]}>
                  {formatMoney(job.quote.totalAmount)}
                </Text>
              </View>
              {job.quote.status === 'pending_customer' ? (
                <>
                  <Text style={[type.small, { color: colors.textSecondary }]}>
                    Review this estimate. Repair work and parts stay blocked until you approve it.
                    Declining means only the server-calculated visit/travel fee applies.
                  </Text>
                  <Button
                    title="Approve estimate"
                    loading={quoteWorking}
                    onPress={() => decideQuote('approve')}
                  />
                  <Button
                    title="Decline estimate · visit fee only"
                    variant="danger"
                    loading={quoteWorking}
                    onPress={() => decideQuote('reject')}
                  />
                </>
              ) : job.quote.status === 'approved' ? (
                <Text style={[type.small, { color: colors.success }]}>
                  Estimate approved. The partner can continue the work.
                </Text>
              ) : job.quote.status === 'rejected' ? (
                <Text style={[type.small, { color: colors.textSecondary }]}>
                  Estimate declined. Only the server-calculated visit/travel fee applies.
                </Text>
              ) : null}
            </Card>
          ) : null}

          {job.source === 'quick_service' && payment && payment.amount > 0 ? (
              <Card style={styles.paymentCard}>
                <Text style={[type.heading, { color: colors.text }]}>Customer payment</Text>
                <Row label="Amount" value={formatMoney(payment.amount)} />
                <Row
                  label="Status"
                  value={payment.status === 'paid'
                    ? 'Payment confirmed'
                    : payment.status === 'pending'
                      ? 'Payment due'
                      : payment.status}
                />
                {payment.status !== 'paid' && payment.amount > 0 ? (
                  <Button
                    title={DEMO_MODE_ENABLED ? 'Simulate payment success' : `Pay now · ${formatMoney(payment.amount)}`}
                    loading={paymentWorking}
                    onPress={() => setPaymentSheetVisible(true)}
                  />
                ) : null}
              </Card>
            ) : null}

          {signoffOtp ? (
            <Card style={styles.paymentCard}>
              <Text style={[type.heading, { color: colors.text }]}>Customer sign-off OTP</Text>
              <Text style={[type.heading, { color: colors.text, fontSize: 28, letterSpacing: 5 }]}>
                {signoffOtp}
              </Text>
              <Text style={[type.small, { color: colors.textSecondary }]}>
                Share this 6-digit code with the partner to complete the service.
              </Text>
            </Card>
          ) : null}

          {isTrackableJob(job) ? (
            <Button
              title="Track Live"
              onPress={() => navigation.navigate('JobTracking', { jobId: job.id, job })}
            />
          ) : null}
          {isDoneJob(job) ? (
            <Button title="Download GST Invoice" variant="outline" onPress={openInvoice} />
          ) : null}
          {isDoneJob(job) && job.source === 'quick_service' ? (
            <>
              <Button
                title="Book same partner again"
                onPress={async () => {
                  const requestId = String(job.id).startsWith('qs:') ? String(job.id).slice(3) : '';
                  if (!requestId) return;
                  try {
                    const result = await customerApi.rebookServiceRequest(requestId, { samePartner: true, warranty: false });
                    const created = result && result.serviceRequest;
                    if (created && created.id) {
                      navigation.navigate('ServiceDone', { requestId: created.id, serviceRequest: created });
                    }
                  } catch (err) {
                    setError(getErrorMessage(err));
                  }
                }}
              />
              <Button
                title="Request free warranty rework"
                variant="outline"
                onPress={async () => {
                  const requestId = String(job.id).startsWith('qs:') ? String(job.id).slice(3) : '';
                  if (!requestId) return;
                  try {
                    const result = await customerApi.rebookServiceRequest(requestId, { samePartner: true, warranty: true });
                    const created = result && result.serviceRequest;
                    if (created && created.id) {
                      navigation.navigate('ServiceDone', { requestId: created.id, serviceRequest: created });
                    }
                  } catch (err) {
                    setError(getErrorMessage(err));
                  }
                }}
              />
            </>
          ) : null}
        </>
      ) : null}
      <PaymentMethodSheet
        visible={paymentSheetVisible}
        amountLabel={payment ? formatMoney(payment.amount) : ''}
        loading={paymentWorking}
        onClose={() => {
          if (!paymentWorking) setPaymentSheetVisible(false);
        }}
        onContinue={payNow}
      />
    </Screen>
  );
}

function formatMoney(value) {
  const amount = Number(value || 0);
  return `₹${(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN')}`;
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 4,
    gap: 0,
  },
  estimateCard: {
    paddingVertical: 12,
    gap: 8,
  },
  paymentCard: {
    paddingVertical: 12,
    gap: 8,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    paddingVertical: 10,
  },
  lastRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
  },
  value: {
    flex: 1,
    textAlign: 'right',
  },
});
