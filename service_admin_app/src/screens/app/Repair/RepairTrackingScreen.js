import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { customerApi } from '../../../api/resources';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { Button } from '../../../components/Button';
import { Facts } from '../../../components/Facts';
import { Screen } from '../../../components/Screen';
import { SkeletonStack } from '../../../components/Skeleton';
import { Card } from '../../../components/ui/Card';
import { CompletionRatingPopup } from '../../../components/CompletionRatingPopup';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { labelStatus } from '../../../flows/customerFlow';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { formatWhen } from '../../../utils/format';

function eventTime(event) {
  return formatWhen(event.changedAt || event.createdAt);
}

export function RepairTrackingScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { colors, type } = useTheme();
  const ticketId = route.params && route.params.ticketId;
  const fallback = route.params && route.params.ticket;
  const [ticket, setTicket] = useState(fallback || null);
  const [loading, setLoading] = useState(!fallback);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [ratingInfo, setRatingInfo] = useState(null);
  const [selectedRating, setSelectedRating] = useState(0);
  const [ratingFeedback, setRatingFeedback] = useState('');
  const [ratingError, setRatingError] = useState('');
  const [ratingPopupDismissed, setRatingPopupDismissed] = useState(false);
  const [ratingPopupResult, setRatingPopupResult] = useState(false);

  const load = useCallback(async () => {
    if (!ticketId) {
      setError('This repair ticket cannot be tracked because its ticket ID is missing.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const result = await customerApi.repairTicket(ticketId);
      if (!result || !result.ticket) throw new Error('Repair status was not returned by the service.');
      setTicket(result.ticket);
      if (result.ticket.status === 'completed') {
        try {
          const rating = await customerApi.repairRating(ticketId);
          setRatingInfo(rating);
          if (rating?.rating) {
            setSelectedRating(0);
            setRatingFeedback('');
          }
          setRatingError('');
        } catch (ratingLoadError) {
          setRatingError(getErrorMessage(ratingLoadError));
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]));

  async function decideEstimate(decision) {
    if (!ticketId) return;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const result = await customerApi.setRepairTicketStatus(ticketId, {
        status: decision === 'approve' ? 'approved' : 'cancelled',
      });
      if (result && result.ticket) setTicket(result.ticket);
      else await load();
      setNotice(decision === 'approve'
        ? 'Repair estimate approved. Work can now continue.'
        : 'Repair estimate declined.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function confirmCompletion() {
    if (!ticketId) return;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const result = await customerApi.setRepairTicketStatus(ticketId, { status: 'completed' });
      setRatingPopupResult(false);
      setSelectedRating(0);
      setRatingFeedback('');
      if (result && result.ticket) setTicket(result.ticket);
      await load();
      setNotice('Repair completed. Thank you for confirming delivery.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function submitRating() {
    if (!selectedRating) {
      setRatingError('Select a star rating before submitting.');
      return;
    }
    setWorking(true);
    setRatingError('');
    try {
      const result = await customerApi.submitRepairRating(ticketId, {
        rating: selectedRating,
        feedback: ratingFeedback.trim(),
      });
      setRatingInfo(result);
      if (result?.rating) {
        setSelectedRating(result.rating.stars);
        setRatingFeedback(result.rating.feedback || '');
      }
      setRatingPopupResult(true);
      setNotice('Thank you. Your repair rating has been submitted.');
    } catch (err) {
      setRatingError(getErrorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  const ratingOpen = ticket?.status === 'completed'
    && ratingInfo?.eligible && ratingInfo.assigned && !ratingPopupDismissed;
  const history = ticket && Array.isArray(ticket.statusHistory) ? ticket.statusHistory : [];
  const assignmentPending = !ticket || !ticket.assignedEngineerName;

  return (
    <Screen
      header={<AppBar title="Track Specialist" onBack={ratingOpen ? () => {} : () => navigation.goBack()} />}
      headerColor={colors.background}
      refreshing={loading}
      onRefresh={ratingOpen ? undefined : load}
    >
      <Banner message={error} />
      <Banner message={notice} tone="success" />
      {loading && !ticket ? <SkeletonStack rows={4} /> : null}
      {ticket ? (
        <>
          <Text style={type.display} accessibilityRole="header">
            Repair {ticket.ticketNumber || ''}
          </Text>
          <StatusBadge label={labelStatus(ticket.status)} status={ticket.status} />
          <Card style={styles.card}>
            <Text style={[type.heading, { color: colors.primary }]}>Gravity Hub AI — Next Steps</Text>
            <Text style={type.body}>
              {assignmentPending
                ? 'Your repair request has been received. A specialist is being assigned and will review the problem details and photos.'
                : `${ticket.assignedEngineerName} has been assigned and will review the problem details and photos.`}
            </Text>
          </Card>
          {ticket.estimateRequired ? (
            <Card style={styles.card}>
              <Text style={[type.heading, { color: colors.text }]}>Estimated repair cost</Text>
              <Text style={[type.display, { color: colors.success }]}>
                {ticket.estimatedCost
                  ? `₹${Number(ticket.estimatedCost).toLocaleString('en-IN')}`
                  : 'Awaiting cost details'}
              </Text>
              {ticket.estimatedCost ? (
                <View style={styles.actions}>
                  <Button
                    title="Approve estimate"
                    loading={working}
                    onPress={() => decideEstimate('approve')}
                  />
                  <Button
                    title="Reject estimate"
                    variant="danger"
                    loading={working}
                    onPress={() => decideEstimate('reject')}
                  />
                </View>
              ) : null}
            </Card>
          ) : null}
          {ticket.status === 'returned' ? (
            <Card style={styles.card}>
              <Text style={[type.heading, { color: colors.text }]}>Delivery confirmation</Text>
              <Text style={type.body}>
                The repaired item has been marked delivered. Confirm completion only after checking it.
              </Text>
              <Button
                title="Confirm repair completed"
                loading={working}
                onPress={confirmCompletion}
              />
            </Card>
          ) : null}
          {ticket.status === 'completed' && ratingInfo?.eligible && ratingInfo.rating ? (
            <Card style={styles.card}>
              <Text style={[type.heading, { color: colors.text }]}>Rate your repair</Text>
              {ratingInfo.rating ? (
                <>
                  <View style={styles.stars} accessibilityLabel={`${ratingInfo.rating.stars} out of 5 stars`}>
                    {Array.from({ length: 5 }, (_, index) => (
                      <Text key={index} style={[
                        styles.star,
                        index < ratingInfo.rating.stars && styles.starSelected,
                      ]}>★</Text>
                    ))}
                  </View>
                  <Text style={type.muted}>Thanks for your feedback. You have already rated this repair.</Text>
                  {ratingInfo.rating.feedback ? <Text style={type.body}>{ratingInfo.rating.feedback}</Text> : null}
                </>
              ) : (
                <>
                  <Text style={type.muted}>How was the repair work? Your rating helps improve the service.</Text>
                  <View style={styles.stars}>
                    {Array.from({ length: 5 }, (_, index) => {
                      const value = index + 1;
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="radio"
                          accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}
                          accessibilityState={{ checked: selectedRating === value }}
                          disabled={working}
                          onPress={() => setSelectedRating(value)}
                        >
                          <Text style={[
                            styles.star,
                            value <= selectedRating && styles.starSelected,
                          ]}>★</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    accessibilityLabel="Repair rating feedback"
                    placeholder="Add a comment (optional)"
                    value={ratingFeedback}
                    onChangeText={setRatingFeedback}
                    maxLength={1000}
                    multiline
                    editable={!working}
                    style={[styles.feedbackInput, { color: colors.text, borderColor: colors.border }]}
                  />
                  {ratingError ? <Text style={[type.small, { color: colors.danger }]}>{ratingError}</Text> : null}
                  <Button title="Submit rating" loading={working} onPress={submitRating} />
                </>
              )}
            </Card>
          ) : ticket.status === 'completed' && ratingError ? (
            <Card style={styles.card}>
              <Text style={[type.small, { color: colors.danger }]}>{ratingError}</Text>
            </Card>
          ) : null}
          <Card style={styles.card}>
            <Text style={type.heading}>Repair status</Text>
            <Facts rows={[
              { label: 'Booking ID', value: ticket.ticketNumber },
              { label: 'Current status', value: labelStatus(ticket.status) },
              { label: 'Specialist', value: ticket.assignedEngineerName || 'Assignment pending' },
              { label: 'Last updated', value: formatWhen(ticket.updatedAt || ticket.submittedAt) },
            ]} />
          </Card>
          {history.length ? (
            <Card style={styles.card}>
              <Text style={type.heading}>Status updates</Text>
              {history.map((event) => (
                <Text key={event.id} style={type.body}>
                  {labelStatus(event.toStatus || event.newStatus)}
                  {eventTime(event) ? ` · ${eventTime(event)}` : ''}
                  {event.note || event.remarks ? `\n${event.note || event.remarks}` : ''}
                </Text>
              ))}
            </Card>
          ) : (
            <Text style={[type.small, { color: colors.textSecondary }]}>
              Status updates will appear here as your repair progresses. This screen checks for updates every 15 seconds.
            </Text>
          )}
        </>
      ) : null}
      {ticket?.status === 'completed' && ratingInfo?.eligible && ratingInfo.assigned ? (
        <CompletionRatingPopup
          visible={!ratingPopupDismissed}
          partnerName={ticket.assignedEngineerName}
          selectedRating={selectedRating}
          feedback={ratingFeedback}
          loading={working}
          submitted={ratingPopupResult || Boolean(ratingInfo.rating)}
          error={ratingError}
          onSelect={setSelectedRating}
          onFeedback={setRatingFeedback}
          onSubmit={submitRating}
          onAcknowledge={() => setRatingPopupDismissed(true)}
          onDiscard={() => setRatingPopupDismissed(true)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
  },
  actions: {
    gap: 8,
  },
  stars: {
    flexDirection: 'row',
    gap: 8,
  },
  star: {
    fontSize: 30,
    color: '#9AA0A6',
  },
  starSelected: {
    color: '#F6B73C',
  },
  feedbackInput: {
    minHeight: 88,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    textAlignVertical: 'top',
  },
});
