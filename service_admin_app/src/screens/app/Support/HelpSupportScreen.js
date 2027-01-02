import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '../../../components/Banner';
import { Glyph } from '../../../components/Glyph';
import { Screen } from '../../../components/Screen';
import { TextField } from '../../../components/TextField';
import { Modal } from '../../../components/ui/Modal';
import { SearchBar } from '../../../components/ui/SearchBar';
import { customerApi, supportApi } from '../../../api/resources';
import { DEMO_MODE_ENABLED } from '../../../config/demoMode';
import {
  faqItemsFrom,
  filterFaqs,
  matchFaq,
} from '../../../constants/supportFaq';
import { useCatalog } from '../../../flows/useCatalog';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { dialPhone, supportPhoneFromEnv } from '../../../constants/supportContact';
import { normalizePhone } from '../../../utils/phone';

const CALL_NUMBER = supportPhoneFromEnv();
const SERVICE_SUPPORT_STATUSES = ['assigned', 'scheduled', 'in_progress', 'cancelled'];

function nextId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function HelpSupportScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { colors, type, radius, space } = useTheme();
  const scrollRef = useRef(null);

  const [messages, setMessages] = useState([]);
  const hasChatted = messages.some((m) => m.from === 'user');
  const [draft, setDraft] = useState('');
  const [faqQuery, setFaqQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [messageModal, setMessageModal] = useState(false);
  const [callbackModal, setCallbackModal] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [callbackPhone, setCallbackPhone] = useState(user?.phone || '');
  const [callbackNote, setCallbackNote] = useState('');
  const [sending, setSending] = useState(false);
  const [activeServices, setActiveServices] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [cancellationCase, setCancellationCase] = useState(null);
  const [cancellationEstimate, setCancellationEstimate] = useState(null);
  const [completionPercent, setCompletionPercent] = useState(50);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [settlementRating, setSettlementRating] = useState(0);
  const [settlementFeedback, setSettlementFeedback] = useState('');
  const [serviceBusy, setServiceBusy] = useState(false);
  const [serviceError, setServiceError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const activeRequestId = route.params?.activeRequestId;

  const faqCatalog = useCatalog('faq');
  const faqItems = useMemo(() => faqItemsFrom(faqCatalog.groups.faq), [faqCatalog.groups]);
  const faqs = filterFaqs(faqItems, { query: faqQuery, category: 'all' });

  useFocusEffect(useCallback(() => {
    let active = true;
    customerApi.serviceRequests({ page: 1 }).then((result) => {
      if (active) {
        setActiveServices((result?.items || []).filter((item) => SERVICE_SUPPORT_STATUSES.includes(item.status)));
      }
    }).catch((err) => {
      if (active) setServiceError(getErrorMessage(err));
    });
    return () => { active = false; };
  }, []));

  const selectActiveService = useCallback(async (service) => {
    setSelectedService(service);
    setCancellationCase(null);
    setCancellationEstimate(null);
    setServiceError('');
    setServiceNotice('');
    setServiceBusy(true);
    try {
      const result = await customerApi.serviceCancellationCase(service.id);
      setCancellationCase(result?.cancellationCase || null);
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!activeRequestId || !activeServices.length) return;
    const requestedService = activeServices.find((item) => String(item.id) === String(activeRequestId));
    if (requestedService && String(selectedService?.id) !== String(requestedService.id)) {
      selectActiveService(requestedService);
    }
  }, [activeRequestId, activeServices, selectedService?.id, selectActiveService]);

  useEffect(() => {
    if (!selectedService || !cancellationCase
      || !['awaiting_customer', 'awaiting_payment', 'disputed'].includes(cancellationCase.status)) return undefined;
    const timer = setInterval(() => {
      customerApi.serviceCancellationCase(selectedService.id)
        .then((result) => setCancellationCase(result?.cancellationCase || null))
        .catch((err) => setServiceError(getErrorMessage(err)));
    }, 8000);
    return () => clearInterval(timer);
  }, [cancellationCase, selectedService]);

  async function startCancellationCase() {
    if (!selectedService) return;
    setServiceBusy(true);
    setServiceError('');
    setServiceNotice('');
    try {
      const result = await customerApi.createServiceCancellationCase(selectedService.id, {
        reason: 'Customer requested cancellation through Help & Support.',
      });
      setCancellationCase(result?.cancellationCase || null);
      setCancellationEstimate(null);
      setServiceNotice('Cancellation options are ready. No charge or cancellation has occurred.');
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }

  async function estimateCancellation(percent = completionPercent) {
    if (!selectedService || !cancellationCase) return;
    setCompletionPercent(percent);
    setServiceBusy(true);
    setServiceError('');
    try {
      const result = await customerApi.estimateServiceCancellationCase(
        selectedService.id,
        cancellationCase.id,
        { workCompletionPercent: percent },
      );
      setCancellationEstimate(result?.settlement || null);
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }

  async function decideCancellation(action) {
    if (!selectedService || !cancellationCase) return;
    setServiceBusy(true);
    setServiceError('');
    setServiceNotice('');
    try {
      const result = await customerApi.decideServiceCancellationCase(
        selectedService.id,
        cancellationCase.id,
        {
          action,
          ...(cancellationCase.requiresCompletionPercent ? { workCompletionPercent: completionPercent } : {}),
        },
      );
      setCancellationCase(result?.cancellationCase || null);
      setCancellationEstimate(null);
      if (action === 'continue') setServiceNotice('Service continued. The partner may resume the approved workflow.');
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }

  async function payCancellationSettlement(simulatedResult = 'success') {
    if (!selectedService || !cancellationCase) return;
    setServiceBusy(true);
    setServiceError('');
    setServiceNotice('');
    try {
      const result = await customerApi.completeDemoServiceCancellationPayment(
        selectedService.id,
        cancellationCase.id,
        {
          idempotencyKey: `cancel-${cancellationCase.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          simulatedResult,
        },
      );
      setCancellationCase(result?.cancellationCase || null);
      setServiceNotice(result?.payment?.status === 'successful'
        ? `Demo payment recorded (${result.payment.transactionReference}). No real money was charged.`
        : 'Demo payment failed. You can safely retry; no cancellation or charge was completed.');
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }

  async function disputeCancellation() {
    if (!selectedService || !cancellationCase || disputeReason.trim().length < 3) {
      setServiceError('Explain the settlement concern in at least 3 characters.');
      return;
    }
    setServiceBusy(true);
    setServiceError('');
    setServiceNotice('');
    try {
      const result = await customerApi.disputeServiceCancellation(
        selectedService.id,
        cancellationCase.id,
        { reason: disputeReason.trim() },
      );
      setCancellationCase(result?.cancellationCase || null);
      setServiceNotice('Dispute submitted for review. No automatic charge or cancellation was made.');
      setDisputeReason('');
      setDisputeOpen(false);
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }

  async function submitCancellationFeedback() {
    if (!selectedService || !cancellationCase || !settlementRating) return;
    setServiceBusy(true);
    setServiceError('');
    try {
      const result = await customerApi.submitServiceCancellationFeedback(
        selectedService.id,
        cancellationCase.id,
        { rating: settlementRating, feedback: settlementFeedback.trim() },
      );
      setCancellationCase(result?.cancellationCase || null);
      setServiceNotice('Thanks. Your settlement feedback was saved.');
    } catch (err) {
      setServiceError(getErrorMessage(err));
    } finally {
      setServiceBusy(false);
    }
  }

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  const appendUserMessage = useCallback((question) => {
    const id = nextId('user');
    setMessages((current) => [...current, { id, from: 'user', text: question }]);
    scrollToEnd();
    return id;
  }, [scrollToEnd]);

  const appendBotMessage = useCallback((answer, meta = {}) => {
    setMessages((current) => [
      ...current,
      {
        id: nextId('bot'),
        from: 'bot',
        text: answer,
        suggestHuman: Boolean(meta.suggestHuman),
        source: meta.source || 'faq',
      },
    ]);
    scrollToEnd();
  }, [scrollToEnd]);

  const appendExchange = useCallback((question, answer, meta = {}) => {
    appendUserMessage(question);
    appendBotMessage(answer, meta);
  }, [appendUserMessage, appendBotMessage]);

  const resolveAnswer = useCallback(async (text) => {
    // User bubble turant dikhao taaki chat blank na lage
    appendUserMessage(text);
    const local = matchFaq(faqItems, text);
    if (local) {
      appendBotMessage(local.answer, { source: 'faq', suggestHuman: false });
      return;
    }

    setAiLoading(true);
    setError('');
    try {
      const history = messages
        .filter((m) => m.from === 'user' || m.from === 'bot')
        .slice(-8)
        .map((m) => ({
          role: m.from === 'user' ? 'user' : 'assistant',
          text: m.text,
        }));

      const result = await supportApi.assist({ message: text, history });

      if (result.source === 'faq' || result.source === 'ai') {
        appendBotMessage(result.answer, {
          source: result.source,
          suggestHuman: result.suggestHuman,
        });
        return;
      }

      if (result.source === 'unavailable') {
        appendBotMessage(result.error || 'Assistant unavailable.', {
          source: 'unavailable',
          suggestHuman: true,
        });
        return;
      }

      appendBotMessage(
        result.message
          || 'I could not find a quick answer. Message support with details or request a callback.',
        { source: 'none', suggestHuman: true },
      );
    } catch (err) {
      appendBotMessage(
        `Something went wrong: ${getErrorMessage(err)}. You can retry or contact support directly.`,
        { source: 'error', suggestHuman: true },
      );
    } finally {
      setAiLoading(false);
    }
  }, [appendBotMessage, appendUserMessage, faqItems, messages]);

  function onFaqPress(item) {
    appendExchange(item.question, item.answer, { source: 'faq', suggestHuman: false });
  }

  function submitMessage() {
    const text = draft.trim();
    if (!text || aiLoading) return;
    setDraft('');
    resolveAnswer(text);
  }

  async function submitSupportRequest() {
    setError('');
    setSuccess('');
    setSending(true);
    try {
      const result = await supportApi.create({
        subject: subject.trim(),
        message: description.trim(),
      });
      setSuccess(`Message sent. Reference: ${result.request.id}`);
      setSubject('');
      setDescription('');
      setMessageModal(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function submitCallbackRequest() {
    let phone;
    try {
      phone = normalizePhone(callbackPhone);
    } catch {
      setError('Enter a valid mobile number for the callback.');
      return;
    }
    setError('');
    setSuccess('');
    setSending(true);
    try {
      const body = [
        `Callback requested for ${phone}.`,
        callbackNote.trim() ? `Notes: ${callbackNote.trim()}` : null,
        draft.trim() ? `Related question: ${draft.trim()}` : null,
      ].filter(Boolean).join('\n');

      const result = await supportApi.create({
        subject: 'Callback request',
        message: body,
      });
      setSuccess(`Callback request saved. Reference: ${result.request.id}`);
      setCallbackNote('');
      setCallbackModal(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function callSupport() {
    try {
      await dialPhone(CALL_NUMBER);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openMessageSupport(prefill = '') {
    setSubject(prefill ? `Help: ${prefill.slice(0, 80)}` : '');
    setDescription(prefill || '');
    setMessageModal(true);
  }

  const activeServicePanel = activeServices.length > 0 ? (
    <View style={[styles.activeServicePanel, { backgroundColor: colors.cardSoft, borderColor: colors.border }]}>
      <Text style={[type.heading, { color: colors.text }]}>Service support & recent cancellations</Text>
      <Text style={[type.small, { color: colors.textSecondary }]}>
        For an assigned service, review cancellation options or resolve a pending settlement here. No payment is taken without your confirmation.
      </Text>
      {serviceError ? <Text style={[type.small, { color: colors.danger }]}>{serviceError}</Text> : null}
      {serviceNotice ? <Text style={[type.small, { color: colors.success }]}>{serviceNotice}</Text> : null}
      {selectedService ? (
        <View style={styles.activeServiceDetails}>
          <Pressable onPress={() => { setSelectedService(null); setCancellationCase(null); setCancellationEstimate(null); }}>
            <Text style={[type.small, { color: colors.primary }]}>‹ All active services</Text>
          </Pressable>
          <Text style={[type.label, { color: colors.text }]}>
            {selectedService.requestTitle || selectedService.categoryName || selectedService.requestNumber}
          </Text>
          <Text style={[type.small, { color: colors.textSecondary }]}>
            {selectedService.requestNumber} · {selectedService.statusLabel || selectedService.status}
          </Text>
          {serviceBusy ? <ActivityIndicator color={colors.primary} /> : null}
          {!cancellationCase && selectedService.status !== 'cancelled' ? (
            <Pressable
              accessibilityRole="button"
              disabled={serviceBusy}
              onPress={startCancellationCase}
              style={[styles.serviceAction, { backgroundColor: colors.primary }]}
            >
              <Text style={[type.label, { color: colors.textOnPrimary }]}>Review cancellation settlement</Text>
            </Pressable>
          ) : !cancellationCase ? (
            <Text style={[type.small, { color: colors.textSecondary }]}>No cancellation settlement is available for this request.</Text>
          ) : (
            <>
              <Text style={[type.label, { color: colors.text }]}>
                {cancellationCase.status.replace(/_/g, ' ')}
              </Text>
              {cancellationCase.responseDeadlineAt && cancellationCase.status === 'awaiting_customer' ? (
                <Text style={[type.small, { color: colors.textSecondary }]}>
                  Please respond by {new Date(cancellationCase.responseDeadlineAt).toLocaleString()}.
                </Text>
              ) : null}
              {cancellationCase.status === 'awaiting_customer'
                && cancellationCase.requiresCompletionPercent ? (
                <>
                  <Text style={[type.small, { color: colors.textSecondary }]}>
                    Select the percentage of accepted-quote work completed. The estimate updates before you decide.
                  </Text>
                  <View style={styles.completionPercentRow}>
                    {(cancellationCase.initiatedBy === 'provider'
                      ? [0, 25, 50, 75, 100]
                      : [35, 50, 65, 80, 95]).map((percent) => (
                      <Pressable
                        key={percent}
                        accessibilityRole="button"
                        accessibilityState={{ selected: completionPercent === percent }}
                        onPress={() => estimateCancellation(percent)}
                        style={[
                          styles.percentChoice,
                          { borderColor: completionPercent === percent ? colors.primary : colors.borderStrong },
                          completionPercent === percent && { backgroundColor: colors.primaryLight },
                        ]}
                      >
                        <Text style={[type.small, { color: colors.text }]}>{percent}%</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {(() => {
                const breakdown = cancellationEstimate || cancellationCase.settlement;
                const components = breakdown?.components;
                if (!components) return null;
                const labels = [
                  ['work', 'Completed work'],
                  ['diagnosis', 'Diagnosis'],
                  ['approvedAdditional', 'Approved additional charges'],
                  ['travel', 'Verified travel'],
                  ['serviceGst', 'Service GST'],
                  ['travelGst', 'Travel GST'],
                ];
                return (
                  <View style={styles.settlementBreakdown}>
                    {labels.map(([key, label]) => components[key] > 0 ? (
                      <View key={key} style={styles.settlementRow}>
                        <Text style={[type.small, { color: colors.textSecondary }]}>{label}</Text>
                        <Text style={[type.small, { color: colors.text }]}>₹{Number(components[key]).toLocaleString('en-IN')}</Text>
                      </View>
                    ) : null)}
                    <View style={[styles.settlementRow, styles.settlementTotal]}>
                      <Text style={[type.label, { color: colors.text }]}>Total settlement</Text>
                      <Text style={[type.label, { color: colors.text }]}>₹{Number(components.total || 0).toLocaleString('en-IN')}</Text>
                    </View>
                    {breakdown.travelVerified === false ? (
                      <Text style={[type.small, { color: colors.textSecondary }]}>Unverified travel is excluded from this amount.</Text>
                    ) : null}
                    <Text style={[type.small, { color: colors.textSecondary }]}>Demo flow only. No money is collected until you choose to proceed and confirm payment.</Text>
                  </View>
                );
              })()}
              {cancellationCase.status === 'awaiting_customer' ? (
                <>
                  {cancellationCase.initiatedBy === 'customer' ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={serviceBusy}
                      onPress={() => decideCancellation('continue')}
                      style={[styles.serviceAction, { borderColor: colors.borderStrong, borderWidth: 1 }]}
                    >
                      <Text style={[type.label, { color: colors.text }]}>Continue service</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={serviceBusy || (cancellationCase.requiresCompletionPercent && !cancellationEstimate)}
                    onPress={() => decideCancellation(cancellationCase.initiatedBy === 'provider' ? 'accept' : 'proceed')}
                    style={[styles.serviceAction, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[type.label, { color: colors.textOnPrimary }]}>
                      {cancellationCase.initiatedBy === 'provider' ? 'Accept cancellation settlement' : 'Proceed with cancellation'}
                    </Text>
                  </Pressable>
                  <TextInput
                    value={disputeReason}
                    onChangeText={setDisputeReason}
                    placeholder="Explain what is wrong with the settlement"
                    placeholderTextColor={colors.placeholder}
                    multiline
                    maxLength={2000}
                    style={[styles.disputeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={serviceBusy || disputeReason.trim().length < 3}
                    onPress={disputeCancellation}
                    style={[styles.serviceAction, { borderColor: colors.danger, borderWidth: 1 }]}
                  >
                    <Text style={[type.label, { color: colors.danger }]}>Dispute settlement</Text>
                  </Pressable>
                </>
              ) : cancellationCase.status === 'awaiting_payment' ? (
                <>
                  <Text style={[type.small, { color: colors.textSecondary }]}>
                    {cancellationCase.paymentStatus === 'failed'
                      ? 'The last demo payment attempt failed; retry when ready.'
                      : 'Payment is due only after your acceptance. The provider will receive settlement after successful payment.'}
                  </Text>
                  {DEMO_MODE_ENABLED ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={serviceBusy}
                      onPress={() => payCancellationSettlement('success')}
                      style={[styles.serviceAction, { backgroundColor: colors.primary }]}
                    >
                      <Text style={[type.label, { color: colors.textOnPrimary }]}>
                        {serviceBusy ? 'Processing…' : `Simulate payment · ₹${Number(cancellationCase.settlement?.components?.total || 0).toLocaleString('en-IN')}`}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={[type.small, { color: colors.error }]}>Demo payments are disabled in this build. Contact support to complete settlement.</Text>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    disabled={serviceBusy}
                    onPress={() => { setDisputeReason(''); setDisputeOpen(true); }}
                    style={[styles.serviceAction, { borderColor: colors.danger, borderWidth: 1 }]}
                  >
                    <Text style={[type.label, { color: colors.danger }]}>I dispute this amount</Text>
                  </Pressable>
                  {disputeOpen ? (
                    <>
                      <TextInput
                        value={disputeReason}
                        onChangeText={setDisputeReason}
                        placeholder="Explain your concern"
                        placeholderTextColor={colors.placeholder}
                        multiline
                        maxLength={2000}
                        style={[styles.disputeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                      />
                      <Pressable accessibilityRole="button" disabled={serviceBusy || disputeReason.trim().length < 3} onPress={disputeCancellation} style={styles.serviceAction}>
                        <Text style={[type.label, { color: colors.danger }]}>Submit dispute</Text>
                      </Pressable>
                    </>
                  ) : null}
                </>
              ) : cancellationCase.status === 'disputed' ? (
                <Text style={[type.small, { color: colors.textSecondary }]}>This settlement is under review. No automatic charge or cancellation was made.</Text>
              ) : cancellationCase.status === 'settled' ? (
                <>
                  <Text style={[type.small, { color: colors.success }]}>Settlement paid and service cancelled. This was a demo payment; no real money was transferred.</Text>
                  {!disputeOpen ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={serviceBusy}
                      onPress={() => { setDisputeReason(''); setDisputeOpen(true); }}
                      style={[styles.serviceAction, { borderColor: colors.danger, borderWidth: 1 }]}
                    >
                      <Text style={[type.label, { color: colors.danger }]}>Dispute settlement</Text>
                    </Pressable>
                  ) : (
                    <>
                      <TextInput
                        value={disputeReason}
                        onChangeText={setDisputeReason}
                        placeholder="Explain your concern"
                        placeholderTextColor={colors.placeholder}
                        multiline
                        maxLength={2000}
                        style={[styles.disputeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                      />
                      <Pressable accessibilityRole="button" disabled={serviceBusy || disputeReason.trim().length < 3} onPress={disputeCancellation} style={styles.serviceAction}>
                        <Text style={[type.label, { color: colors.danger }]}>Submit dispute</Text>
                      </Pressable>
                    </>
                  )}
                  {cancellationCase.customerSatisfactionRating == null ? (
                    <>
                      <Text style={[type.small, { color: colors.textSecondary }]}>How satisfied are you with the settlement?</Text>
                      <View style={styles.completionPercentRow}>
                        {[1, 2, 3, 4, 5].map((rating) => (
                          <Pressable key={rating} accessibilityRole="button" onPress={() => setSettlementRating(rating)} style={[styles.percentChoice, { borderColor: settlementRating === rating ? colors.primary : colors.borderStrong }]}>
                            <Text style={[type.label, { color: colors.text }]}>{rating}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <TextInput
                        value={settlementFeedback}
                        onChangeText={setSettlementFeedback}
                        placeholder="Optional feedback"
                        placeholderTextColor={colors.placeholder}
                        multiline
                        maxLength={1000}
                        style={[styles.disputeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                      />
                      <Pressable accessibilityRole="button" disabled={serviceBusy || !settlementRating} onPress={submitCancellationFeedback} style={[styles.serviceAction, { backgroundColor: colors.primary }]}>
                        <Text style={[type.label, { color: colors.textOnPrimary }]}>Submit feedback</Text>
                      </Pressable>
                    </>
                  ) : <Text style={[type.small, { color: colors.textSecondary }]}>Your settlement feedback has been recorded.</Text>}
                </>
              ) : cancellationCase.status === 'continued' ? (
                <>
                  <Text style={[type.small, { color: colors.success }]}>You chose to continue the service.</Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={serviceBusy}
                    onPress={startCancellationCase}
                    style={[styles.serviceAction, { borderColor: colors.borderStrong, borderWidth: 1 }]}
                  >
                    <Text style={[type.label, { color: colors.text }]}>Request cancellation again</Text>
                  </Pressable>
                </>
              ) : cancellationCase.status === 'expired' ? (
                <Text style={[type.small, { color: colors.textSecondary }]}>This request timed out and was sent for manual review. No automatic charge or cancellation was made.</Text>
              ) : null}
            </>
          )}
        </View>
      ) : (
        activeServices.map((service) => (
          <Pressable
            key={service.id}
            accessibilityRole="button"
            onPress={() => selectActiveService(service)}
            style={[styles.activeServiceItem, { borderColor: colors.border }]}
          >
            <View style={styles.activeServiceItemCopy}>
              <Text style={[type.label, { color: colors.text }]}>{service.requestTitle || service.categoryName || service.requestNumber}</Text>
              <Text style={[type.small, { color: colors.textSecondary }]}>{service.requestNumber} · {service.statusLabel || service.status}</Text>
            </View>
            <Glyph name="chevron" color={colors.textTertiary} size={14} />
          </Pressable>
        ))
      )}
    </View>
  ) : null;

  const header = (
    <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.border, paddingTop: space.sm }]}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          hitSlop={8}
          style={[styles.backBtn, { backgroundColor: colors.surfaceMuted, borderRadius: radius.button }]}
        >
          <Glyph name="back" color={colors.text} size={20} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[type.title, { color: colors.text }]} accessibilityRole="header">
            Help & Support
          </Text>
          <Text style={[type.small, { color: colors.textTertiary }]}>
            FAQs · smart answers · human help when needed
          </Text>
        </View>
        <View style={[styles.headerIcon, { backgroundColor: colors.primaryLight, borderRadius: radius.button }]}>
          <Glyph name="spark" color={colors.primary} size={18} />
        </View>
      </View>
    </View>
  );

  const urgentHumanHelp = Boolean(
    selectedService
    && (selectedService.status === 'cancelled'
      || selectedService.customerUnreachableAt
      || selectedService.tripFeeStatus === 'visit_due'),
  );

  const footer = (
    <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 8) }]}>
      {urgentHumanHelp ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => (CALL_NUMBER ? callSupport() : setCallbackModal(true))}
          style={[styles.footerChip, { backgroundColor: colors.primaryLight, borderRadius: radius.pill, marginBottom: 8 }]}
        >
          <Glyph name="user" color={colors.primary} size={14} />
          <Text style={[type.small, styles.strongText, { color: colors.accentText }]}>
            Cancel, no-show, or payment issue? Talk to a person now
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.footerActions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => openMessageSupport(draft)}
          style={[styles.footerChip, { backgroundColor: colors.primaryLight, borderRadius: radius.pill }]}
        >
          <Glyph name="cover" color={colors.primary} size={14} />
          <Text style={[type.small, styles.strongText, { color: colors.accentText }]}>Message support</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => (CALL_NUMBER ? callSupport() : setCallbackModal(true))}
          style={[styles.footerChip, { backgroundColor: colors.surfaceSecondary, borderRadius: radius.pill }]}
        >
          <Glyph name="user" color={colors.primary} size={14} />
          <Text style={[type.small, styles.strongText, { color: colors.accentText }]}>
            {CALL_NUMBER ? 'Call support' : 'Request a call'}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.composeRow, { borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.background }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask anything..."
          placeholderTextColor={colors.placeholder}
          editable={!aiLoading}
          multiline
          maxLength={500}
          onSubmitEditing={submitMessage}
          returnKeyType="send"
          style={[styles.composeInput, type.body, { color: colors.text }]}
          accessibilityLabel="Ask a support question"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send question"
          onPress={submitMessage}
          disabled={!draft.trim() || aiLoading}
          style={[
            styles.sendButton,
            {
              backgroundColor: draft.trim() && !aiLoading ? colors.primary : colors.border,
              borderRadius: radius.button,
            },
          ]}
        >
          {aiLoading ? (
            <ActivityIndicator color={colors.onAccent} size="small" />
          ) : (
            <Glyph name="chevron" color={colors.textOnPrimary} size={18} />
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <>
      <Screen
        scroll={false}
        header={header}
        headerColor={colors.background}
        statusBarStyle="dark-content"
        footer={footer}
        footerFlush
        contentGap={space.sm}
      >
        <Banner message={error} tone="error" />
        <Banner message={success} tone="success" />
        {hasChatted && selectedService ? activeServicePanel : null}

        {!hasChatted ? (
        <>
        <SearchBar
          value={faqQuery}
          onChangeText={setFaqQuery}
          placeholder="Search FAQs — billing, OTP, jobs..."
          accessibilityLabel="Search help topics"
        />
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.faqScroll}
        >
        {activeServicePanel}
        <View style={styles.faqBlock}>
          {faqCatalog.loading && !faqItems.length ? (
            <ActivityIndicator color={colors.primary} />
          ) : faqCatalog.error && !faqItems.length ? (
            <Text style={type.muted}>{`Could not load FAQs: ${faqCatalog.error}`}</Text>
          ) : faqs.length === 0 ? (
            <Text style={type.muted}>No FAQ matches that search. Try another keyword or ask below.</Text>
          ) : (
            faqs.slice(0, 20).map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => onFaqPress(item)}
                style={[styles.faqRow, { backgroundColor: colors.cardSoft, borderRadius: radius.md }]}
              >
                <Glyph name="book" color={colors.primary} size={16} />
                <Text style={[type.label, styles.faqQuestion]}>{item.question}</Text>
                <Glyph name="chevron" color={colors.textTertiary} size={14} />
              </Pressable>
            ))
          )}
        </View>
        </ScrollView>
        </>
        ) : (
        <View style={styles.chatBlockFull}>
          {aiLoading ? <Text style={[type.small, { color: colors.textTertiary }]}>Finding an answer…</Text> : null}
          <ScrollView
            ref={scrollRef}
            style={styles.messagesFull}
            contentContainerStyle={styles.messageListFull}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={scrollToEnd}
          >
            {messages.map((item) => (
              <View key={item.id} style={styles.messageWrap}>
                <View
                  style={[
                    styles.message,
                    item.from === 'user' ? styles.userMessage : styles.botMessage,
                    {
                      backgroundColor: item.from === 'user'
                        ? colors.primary
                        : colors.cardSoft,
                    },
                  ]}
                >
                  <Text
                    style={[
                      type.body,
                      { color: item.from === 'user' ? colors.textOnPrimary : colors.text },
                    ]}
                  >
                    {item.text}
                  </Text>
                  {item.from === 'bot' && item.source ? (
                    <Text style={[type.small, styles.sourceTag, { color: colors.textTertiary }]}>
                      {item.source === 'ai' ? 'AI assistant' : item.source === 'faq' ? 'FAQ' : item.source === 'unavailable' ? 'Assistant unavailable' : 'Help bot'}
                    </Text>
                  ) : null}
                </View>
                {item.from === 'bot' && item.suggestHuman ? (
                  <View style={styles.escalationRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openMessageSupport(item.text)}
                      style={[styles.escalationBtn, { borderColor: colors.primary, borderRadius: radius.pill }]}
                    >
                      <Text style={[type.small, styles.strongText, { color: colors.primary }]}>Message support</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setCallbackModal(true)}
                      style={[styles.escalationBtn, { borderColor: colors.borderStrong, borderRadius: radius.pill }]}
                    >
                      <Text style={[type.small, styles.strongText, { color: colors.textSecondary }]}>Request a call</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
        )}
      </Screen>

      <Modal
        visible={messageModal}
        title="Message support"
        description="We will respond on your registered contact. Include steps you already tried."
        onClose={() => setMessageModal(false)}
        primaryAction={{
          label: 'Send message',
          onPress: submitSupportRequest,
          loading: sending,
        }}
        secondaryAction={{
          label: 'Cancel',
          onPress: () => setMessageModal(false),
        }}
      >
        <View style={styles.modalFields}>
          <TextField label="Subject" value={subject} onChangeText={setSubject} maxLength={160} />
          <TextField
            label="Describe your issue"
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={4000}
          />
          <Text style={type.small}>
            Signed in as {user && (user.email || user.phone) ? user.email || user.phone : 'your account'}.
          </Text>
        </View>
      </Modal>

      <Modal
        visible={callbackModal}
        title="Request a callback"
        description={CALL_NUMBER
          ? 'Prefer we call you? Save a callback request — you can still dial support directly if urgent.'
          : 'Phone support is not configured in this build. Submit a callback request and our team will reach out.'}
        onClose={() => setCallbackModal(false)}
        primaryAction={{
          label: 'Submit callback request',
          onPress: submitCallbackRequest,
          loading: sending,
        }}
        secondaryAction={{
          label: 'Cancel',
          onPress: () => setCallbackModal(false),
        }}
      >
        <View style={styles.modalFields}>
          <TextField
            label="Phone number"
            value={callbackPhone}
            onChangeText={setCallbackPhone}
            keyboardType="phone-pad"
            maxLength={20}
          />
          <TextField
            label="Best time / notes (optional)"
            value={callbackNote}
            onChangeText={setCallbackNote}
            multiline
            maxLength={500}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  headerIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryRow: {
    gap: 8,
    paddingVertical: 2,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  faqBlock: {
    gap: 8,
  },
  activeServicePanel: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    gap: 10,
  },
  activeServiceDetails: {
    gap: 10,
    marginTop: 4,
  },
  activeServiceItem: {
    minHeight: 54,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
  },
  activeServiceItemCopy: {
    flex: 1,
    gap: 3,
  },
  serviceAction: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completionPercentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  percentChoice: {
    minWidth: 44,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  settlementBreakdown: {
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  settlementRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  settlementTotal: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.12)',
    paddingTop: 8,
  },
  disputeInput: {
    minHeight: 82,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    textAlignVertical: 'top',
  },
  faqScroll: {
    gap: 8,
    paddingBottom: 8,
  },
  faqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  faqQuestion: {
    flex: 1,
  },
  chatBlockFull: {
    flex: 1,
    flexGrow: 1,
    gap: 8,
    minHeight: 200,
  },
  messagesFull: {
    flex: 1,
    flexGrow: 1,
  },
  messageListFull: {
    gap: 10,
    paddingBottom: 8,
    flexGrow: 1,
  },
  messageWrap: {
    gap: 6,
  },
  message: {
    maxWidth: '92%',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  userMessage: {
    alignSelf: 'flex-end',
  },
  botMessage: {
    alignSelf: 'flex-start',
  },
  sourceTag: {
    marginTop: 6,
  },
  escalationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingLeft: 4,
  },
  escalationBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  strongText: {
    fontWeight: '600',
  },
  footer: {
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 8,
    borderTopWidth: 1,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  footerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  composeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  composeInput: {
    flex: 1,
    maxHeight: 96,
    paddingVertical: 6,
    includeFontPadding: false,
  },
  sendButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalFields: {
    gap: 12,
    marginTop: 8,
  },
});
