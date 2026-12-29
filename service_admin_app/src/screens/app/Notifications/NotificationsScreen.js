import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { customerApi, notificationApi } from '../../../api/resources';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Facts } from '../../../components/Facts';
import { Glyph } from '../../../components/Glyph';
import { Screen } from '../../../components/Screen';
import { Card } from '../../../components/ui/Card';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { labelStatus } from '../../../flows/customerFlow';
import Clipboard from '@react-native-clipboard/clipboard';

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

function quoteRows(quote) {
  return [
    { label: 'Service charge', value: `₹${Number(quote.serviceCharge || 0).toLocaleString('en-IN')}` },
    { label: 'Parts subtotal', value: `₹${Number(quote.partsTotal || 0).toLocaleString('en-IN')}` },
    ...(quote.gstAmount === undefined
      ? []
      : [{ label: `GST (${quote.gstRate || 18}%)`, value: `₹${Number(quote.gstAmount || 0).toLocaleString('en-IN')}` }]),
    { label: 'Estimated total', value: `₹${Number(quote.totalAmount || 0).toLocaleString('en-IN')}` },
  ];
}

export function NotificationsScreen() {
  const navigation = useNavigation();
  const { colors, type } = useTheme();
  const [notifications, setNotifications] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [quoteRequest, setQuoteRequest] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteWorking, setQuoteWorking] = useState(false);
  const [repairEstimate, setRepairEstimate] = useState(null);
  const [repairLoading, setRepairLoading] = useState(false);
  const [repairWorking, setRepairWorking] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const result = await notificationApi.list();
      setNotifications(result.notifications || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(() => load(true), 15000);
    return () => clearInterval(timer);
  }, [load]));

  async function openNotification(item) {
    setSelected(item);
    setError('');
    setQuoteRequest(null);
    setRepairEstimate(null);
    if (item.action === 'customer.job_message.new') {
      setOpening(true);
      try {
        if (!item.isRead) await notificationApi.markRead(item.id);
        const requestId = item.requestId || item.entityId;
        if (!requestId) throw new Error('The chat request could not be found.');
        navigation.navigate('Jobs', {
          screen: 'JobTracking',
          params: { jobId: `qs:${requestId}`, openChat: true },
        });
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setOpening(false);
      }
      return;
    }
    if (item.action === 'customer.service.quote.pending') {
      setQuoteLoading(true);
      try {
        const result = await customerApi.serviceRequest(item.entityId);
        const request = result && result.serviceRequest;
        setQuoteRequest(request || null);
        if (!request || !request.quote || request.quote.status !== 'pending_customer') {
          setNotifications((current) => current.filter((entry) => entry.id !== item.id));
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setQuoteLoading(false);
      }
      return;
    }
    if (item.action === 'customer.repair.estimate.pending'
      || String(item.action || '').startsWith('customer.repair.status.')) {
      setRepairLoading(true);
      try {
        const result = await customerApi.repairTicket(item.entityId);
        const ticket = result && result.ticket;
        setRepairEstimate(ticket || null);
        if (item.action === 'customer.repair.estimate.pending'
          && (!ticket || ticket.status !== 'estimate_required')) {
          setNotifications((current) => current.filter((entry) => entry.id !== item.id));
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setRepairLoading(false);
      }
      return;
    }
    if (item.action === 'user.email_verification_pending') {
      return;
    }
    if (item.isRead) return;
    setOpening(true);
    try {
      await notificationApi.markRead(item.id);
      setNotifications((current) => current.map((entry) => (
        entry.id === item.id ? { ...entry, isRead: true } : entry
      )));
      setSelected((current) => current && current.id === item.id
        ? { ...current, isRead: true }
        : current);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setOpening(false);
    }
  }

  async function decideQuote(decision) {
    if (!quoteRequest || !selected) return;
    setQuoteWorking(true);
    setError('');
    try {
      const result = await customerApi.decideServiceQuote(quoteRequest.id, { decision });
      let updatedRequest = result && result.serviceRequest;
      if (!updatedRequest) {
        const refreshed = await customerApi.serviceRequest(quoteRequest.id);
        updatedRequest = refreshed && refreshed.serviceRequest;
      }
      if (updatedRequest) setQuoteRequest(updatedRequest);
      setNotifications((current) => current.filter((entry) => entry.id !== selected.id));
      setSelected((current) => current && current.id === selected.id
        ? {
          ...current,
          title: decision === 'approve' ? 'Estimate approved' : 'Service declined',
          message: decision === 'approve'
            ? 'The estimate is approved. The specialist can continue the work.'
            : 'The estimate was declined. The visit/travel fee is due for this request.',
          action: 'customer.service.quote.decided',
        }
        : current);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setQuoteWorking(false);
    }
  }

  async function decideRepairEstimate(decision) {
    if (!repairEstimate || !selected) return;
    setRepairWorking(true);
    setError('');
    try {
      const result = await customerApi.setRepairTicketStatus(repairEstimate.id, {
        status: decision === 'approve' ? 'approved' : 'cancelled',
      });
      const updated = result && result.ticket;
      if (updated) setRepairEstimate(updated);
      setNotifications((current) => current.filter((entry) => entry.id !== selected.id));
      setSelected((current) => current ? {
        ...current,
        title: decision === 'approve' ? 'Repair estimate approved' : 'Repair estimate declined',
        message: decision === 'approve'
          ? 'The repair estimate is approved. Repair work can continue.'
          : 'The repair estimate was declined.',
        action: 'customer.repair.estimate.decided',
      } : current);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRepairWorking(false);
    }
  }

  function openServiceRequest() {
    if (!quoteRequest) return;
    const request = quoteRequest;
    setSelected(null);
    navigation.navigate('QuickServices', {
      screen: 'ServiceDone',
      params: {
        serviceRequest: request,
        confirmation: {
          requestNumber: request.requestNumber,
          serviceRequestId: request.id,
        },
      },
    });
  }

  function openRepairRequest() {
    if (!repairEstimate) return;
    setSelected(null);
    navigation.navigate('RepairCenter', {
      screen: 'RepairTracking',
      params: {
        ticketId: repairEstimate.id,
        ticket: repairEstimate,
      },
    });
  }

  const selectedIsQuote = selected && (
    selected.action === 'customer.service.quote.pending'
    || selected.action === 'customer.service.quote.decided'
  );
  const pendingQuote = selectedIsQuote
    && quoteRequest
    && quoteRequest.quote
    && quoteRequest.quote.status === 'pending_customer';
  const selectedIsRepair = selected && (
    selected.action === 'customer.repair.estimate.pending'
    || selected.action === 'customer.repair.estimate.decided'
    || String(selected.action || '').startsWith('customer.repair.status.')
  );
  const pendingRepairEstimate = selectedIsRepair
    && repairEstimate
    && repairEstimate.status === 'estimate_required';

  return (
    <Screen
      header={<AppBar title="Notifications" onBack={() => navigation.goBack()} />}
      refreshing={loading}
      onRefresh={() => load()}
    >
      <Text style={type.display} accessibilityRole="header">Notifications</Text>
      <Text style={type.muted}>Unread updates are highlighted. Open one to view its details.</Text>
      <Banner message={error} />
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      {!loading && !error && !notifications.length ? (
        <EmptyState title="You’re all caught up" message="New account and company updates will appear here." />
      ) : null}
      {notifications.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${item.isRead ? 'Read' : 'Unread'} notification: ${item.title}`}
          onPress={() => openNotification(item)}
          style={({ pressed }) => [
            styles.item,
            {
              backgroundColor: item.isRead ? colors.surface : colors.primaryLight,
              borderColor: item.isRead ? colors.border : colors.primary,
              transform: [{ scale: item.isRead ? 0.985 : 1 }],
            },
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.icon, { backgroundColor: item.isRead ? colors.surfaceSecondary : colors.surface }]}>
            <Glyph name={item.isRead ? 'check' : 'bell'} color={item.isRead ? colors.textTertiary : colors.primary} size={18} />
          </View>
          <View style={styles.copy}>
            <Text style={[type.heading, styles.title]}>{item.title}</Text>
            <Text style={type.small}>{item.message}</Text>
            <Text style={[type.small, { color: colors.textTertiary }]}>{formatDate(item.createdAt)}</Text>
          </View>
          {!item.isRead ? <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} /> : null}
        </Pressable>
      ))}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <Card style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[type.heading, styles.modalTitle]}>{selected && selected.title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close notification" onPress={() => setSelected(null)}>
                <Glyph name="close" color={colors.textSecondary} size={22} />
              </Pressable>
            </View>
            <Text style={type.body}>{selected && selected.message}</Text>
            <Banner message={error} />
            {selectedIsQuote ? (
              quoteLoading ? <ActivityIndicator color={colors.primary} /> : null
            ) : selectedIsRepair ? (
              repairLoading ? <ActivityIndicator color={colors.primary} /> : null
            ) : selected && selected.action === 'customer.service.signoff_otp' && selected.signoffOtp ? (
              <View style={{ gap: 8 }}>
                <Text style={[type.display, { fontSize: 28, letterSpacing: 5 }]}>
                  {selected.signoffOtp}
                </Text>
                <Text style={type.muted}>Share this code with the partner to complete the service.</Text>
              </View>
            ) : selected && selected.action === 'user.email_verification_pending' && selected.verificationToken ? (
              <View style={{ gap: 8 }}>
                <Text style={[type.small, { color: colors.textSecondary }]}>Temporary testing verification code</Text>
                <Text selectable style={[type.display, { fontSize: 18, letterSpacing: 1 }]}>
                  {selected.verificationToken}
                </Text>
                <Button
                  title="Copy verification code"
                  variant="secondary"
                  onPress={() => Clipboard.setString(selected.verificationToken)}
                />
                <Button
                  title="Open profile verification"
                  onPress={() => {
                    setSelected(null);
                    navigation.navigate('ProfileSettings');
                  }}
                />
              </View>
            ) : selected && selected.entityType ? (
              <Text style={type.small}>Related to: {selected.entityType}</Text>
            ) : null}
            {selectedIsQuote && quoteRequest && quoteRequest.quote ? (
              <View style={styles.quoteDetails}>
                <Text style={type.small}>
                  Request {quoteRequest.requestNumber} · Revision {quoteRequest.quote.revision}
                </Text>
                <Facts rows={quoteRows(quoteRequest.quote)} />
                {(quoteRequest.quote.parts || []).length ? (
                  <Facts rows={quoteRequest.quote.parts.map((part) => ({
                    label: `${part.name} × ${part.quantity}`,
                    value: `₹${Number(part.lineTotal || 0).toLocaleString('en-IN')}`,
                  }))} />
                ) : null}
                {quoteRequest.quote.status === 'approved' ? (
                  <Text style={[type.small, { color: colors.primary }]}>Estimate approved.</Text>
                ) : quoteRequest.quote.status === 'rejected' ? (
                  <Text style={[type.small, { color: colors.primary }]}>Estimate declined; visit/travel fee applies.</Text>
                ) : null}
              </View>
            ) : null}
            {selectedIsRepair && repairEstimate ? (
              <View style={styles.quoteDetails}>
                <Facts rows={[
                  { label: 'Ticket', value: repairEstimate.ticketNumber || repairEstimate.id },
                  { label: 'Status', value: labelStatus(repairEstimate.status) },
                  { label: 'Estimated cost', value: repairEstimate.estimatedCost
                    ? `₹${Number(repairEstimate.estimatedCost).toLocaleString('en-IN')}`
                    : 'Awaiting cost details' },
                ]} />
              </View>
            ) : null}
            <Text style={[type.small, { color: colors.textTertiary }]}>
              {selected ? formatDate(selected.createdAt) : ''}
            </Text>
            {opening ? <ActivityIndicator color={colors.primary} /> : null}
            {pendingQuote ? (
              <>
                <Button
                  title="Approve estimate"
                  loading={quoteWorking}
                  onPress={() => decideQuote('approve')}
                />
                <Button
                  title="Decline service · visit fee applies"
                  variant="danger"
                  loading={quoteWorking}
                  onPress={() => decideQuote('reject')}
                />
              </>
            ) : null}
            {pendingRepairEstimate ? (
              <>
                <Button
                  title="Approve repair estimate"
                  loading={repairWorking}
                  onPress={() => decideRepairEstimate('approve')}
                />
                <Button
                  title="Reject repair estimate"
                  variant="danger"
                  loading={repairWorking}
                  onPress={() => decideRepairEstimate('reject')}
                />
              </>
            ) : null}
            {selectedIsRepair && repairEstimate ? (
              <Button title="Open repair tracking" variant="secondary" onPress={openRepairRequest} />
            ) : null}
            {selectedIsQuote && quoteRequest ? (
              <Button title="Open request" variant="secondary" onPress={openServiceRequest} />
            ) : null}
            <Button title="Close" variant="ghost" onPress={() => setSelected(null)} />
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: {
    minHeight: 84,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  icon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 14,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pressed: {
    opacity: 0.9,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    gap: 14,
  },
  quoteDetails: {
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalTitle: {
    flex: 1,
  },
});
