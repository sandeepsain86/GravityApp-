import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppHeader, goBackOrHome } from '../../components/AppHeader';
import { registerThemeStyles, theme } from '../../components/theme';
import { apiService } from '../../services/api';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import { FieldWorkflowScreen } from './FieldWorkflowScreen';
import { JobSchedulePanel } from './JobSchedulePanel';
import { canAcceptJob } from './jobFeed';

interface Job {
  id: number;
  referenceId?: string;
  title?: string;
  description?: string;
  jobType?: string;
  category?: string;
  equipment?: string;
  equipmentModel?: string;
  brand?: string;
  urgency?: string;
  status?: string;
  stage?: string;
  offerState?: 'available' | 'unavailable';
  offerExpiresAt?: string | null;
  checkedInAt?: string;
  siteArea?: string;
  siteAddress?: string;
  siteLatitude?: number | null;
  siteLongitude?: number | null;
  customerName?: string;
  distanceKm?: number;
  estimatedDriveMinutes?: number;
  basePay?: number;
  serviceCharge?: number;
  prioritySurcharge?: number;
  issueTags?: string[];
  customerPhotos?: string[];
  workflow?: unknown[];
}

interface JobDetailScreenProps {
  route: { params: { jobId: number; job?: Job; locationTrackingAllowed?: boolean | null } };
  navigation: any;
}

const DISPUTE_CATEGORIES = ['quality', 'delay', 'payment', 'damage', 'safety', 'communication', 'other'] as const;

export const JobDetailScreen: React.FC<JobDetailScreenProps> = ({ route, navigation }) => {
  const { colors } = useUserPreferences();
  const { jobId } = route.params;
  const [job, setJob] = useState<Job | null>(route.params.job || null);
  const [loading, setLoading] = useState(!route.params.job);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeCategory, setDisputeCategory] = useState<typeof DISPUTE_CATEGORIES[number]>('quality');
  const [disputeDescription, setDisputeDescription] = useState('');
  const [disputeWorking, setDisputeWorking] = useState(false);
  const [disputeMessage, setDisputeMessage] = useState('');
  const [offerSecondsLeft, setOfferSecondsLeft] = useState<number | null>(null);

  const loadJob = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const response = await apiService.getJob(jobId);
      setJob(response.data);
    } catch (loadError: any) {
      if (loadError.response?.status === 403) {
        setJob(null);
        setError('This request is assigned to another partner or is no longer available.');
        return;
      }
      setError(loadError.response?.data?.message || 'Could not load this job.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [jobId]);

  const navigateToSite = async () => {
    const address = [job?.siteAddress, job?.siteArea].filter(Boolean).join(', ');
    const hasCoordinates = Number.isFinite(job?.siteLatitude) && Number.isFinite(job?.siteLongitude);
    if (!hasCoordinates && !address) {
      setError('A site address is not available for this request.');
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

  useEffect(() => {
    void loadJob(Boolean(route.params.job));
  }, [loadJob, route.params.job]);

  useEffect(() => {
    if (job?.status !== 'open' || job.jobType !== 'service') return undefined;
    const timer = setInterval(() => { void loadJob(true); }, 10000);
    return () => clearInterval(timer);
  }, [job?.status, job?.jobType, loadJob]);

  useEffect(() => {
    if (!job?.offerExpiresAt) {
      setOfferSecondsLeft(null);
      return undefined;
    }
    const update = () => {
      const expiresAt = new Date(job.offerExpiresAt as string).getTime();
      setOfferSecondsLeft(Number.isFinite(expiresAt)
        ? Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))
        : null);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [job?.offerExpiresAt]);

  const accept = async () => {
    if (!job || !canAcceptJob(job)) {
      await loadJob(true);
      setError('This request is no longer available. Refreshing the job list.');
      return;
    }
    setWorking(true);
    setError('');
    try {
      const response = await apiService.acceptJob(jobId);
      setJob({ ...job, ...(response.data || {}), status: response.data?.status || 'accepted' });
    } catch (acceptError: any) {
      const message = acceptError.response?.data?.message || 'Could not accept this request.';
      await loadJob(true);
      setError(message);
    } finally {
      setWorking(false);
    }
  };

  const openMessages = () => {
    navigation.navigate('JobMessages', { jobId, job });
  };

  const submitDispute = async () => {
    if (disputeDescription.trim().length < 3) {
      setError('Describe the dispute before submitting it.');
      return;
    }
    setDisputeWorking(true);
    setError('');
    try {
      const response = await apiService.raiseDispute({
        jobId,
        category: disputeCategory,
        description: disputeDescription.trim(),
      });
      setDisputeMessage(`Dispute submitted${response.data?.id ? ` · ${response.data.id}` : ''}.`);
      setDisputeDescription('');
      setDisputeModalOpen(false);
    } catch (submitError: any) {
      setError(submitError.response?.data?.message || 'Could not submit this dispute.');
    } finally {
      setDisputeWorking(false);
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={theme.colors.primary} /></View>;
  }

  if (!job) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <AppHeader title="Job Details" onBack={() => goBackOrHome(navigation)} />
        <Text style={styles.error}>{error || 'Job not found.'}</Text>
        <AppButton title="Try again" onPress={loadJob} style={styles.retry} />
      </View>
    );
  }

  const isOpen = job.status === 'open';
  const canNavigate = !(isOpen && job.jobType === 'service');

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <AppHeader title="Job Details" subtitle={job.referenceId || `Job ${job.id}`} onBack={() => goBackOrHome(navigation)} />
      <KeyboardAvoidingView style={styles.scroll} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.heading}>
          <Text style={styles.title}>{job.title || job.equipment || 'Service request'}</Text>
          <Text style={styles.status}>{String(job.stage || job.status || 'Open').replaceAll('_', ' ')}</Text>
        </View>
        <View style={styles.facts}>
          <Text style={styles.factsTitle}>Request details</Text>
          <Fact label="Job ID" value={job.referenceId || `#${job.id}`} />
          <Fact label="Service" value={job.title || job.equipment} />
          <Fact label="Type" value={job.urgency || job.jobType} />
          <Fact label="Customer" value={job.customerName} />
          <Fact label="Site" value={job.siteAddress} />
          <Fact label="Area" value={job.siteArea} />
          {job.jobType === 'service' ? (
            <>
              <Fact
                label="Fixed service charge"
                value={Number(job.serviceCharge) > 0 ? formatMoney(job.serviceCharge) : 'Set after diagnosis'}
              />
              {Number(job.prioritySurcharge || 0) > 0 ? (
                <Fact label="Customer priority extra charge" value={formatMoney(job.prioritySurcharge)} />
              ) : null}
            </>
          ) : null}
        </View>

        <View style={styles.equipmentCard}>
          <Text style={styles.sectionTitle}>Equipment</Text>
          <Text style={styles.equipmentTitle}>{[job.brand, job.equipment].filter(Boolean).join(' — ') || 'Equipment details not provided'}</Text>
          <Text style={styles.equipmentCopy}>{job.equipmentModel || job.category || 'Model details not provided'}</Text>
        </View>

        <View style={styles.descriptionCard}>
          <Text style={styles.sectionTitle}>Customer description</Text>
          <Text style={styles.description}>{job.description || 'No additional request description was provided.'}</Text>
          {job.issueTags?.length ? (
            <View style={styles.tags}>
              {job.issueTags.map((tag) => <Text key={tag} style={styles.tag}>{tag}</Text>)}
            </View>
          ) : null}
        </View>

        <View style={styles.photosCard}>
          <Text style={styles.sectionTitle}>Photos from customer</Text>
          {job.customerPhotos?.length ? (
            <View style={styles.photos}>
              {job.customerPhotos.map((uri, index) => <Image key={`${uri}-${index}`} source={{ uri }} style={styles.customerPhoto} />)}
            </View>
          ) : <Text style={styles.noPhotos}>No customer photos attached to this request.</Text>}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          {canNavigate ? <AppButton title="Navigate" onPress={navigateToSite} variant="outline" style={styles.actionButton} /> : null}
          {!isOpen ? <AppButton title="Messages" onPress={openMessages} variant="outline" style={styles.actionButton} /> : null}
        </View>
        {!isOpen ? (
          <AppButton
            title="Report a job dispute"
            onPress={() => { setError(''); setDisputeMessage(''); setDisputeModalOpen(true); }}
            variant="outline"
            style={styles.disputeAction}
          />
        ) : null}
        {disputeMessage ? <Text style={styles.disputeSuccess}>{disputeMessage}</Text> : null}
        <View style={styles.privacyCard}>
          <Text style={styles.privacyText}>Use in-app messages for this job. Personal phone numbers are not shared.</Text>
        </View>
        {!isOpen && job.jobType === 'service' ? (
          <JobSchedulePanel jobId={jobId} enabled />
        ) : null}
        {isOpen && job.jobType === 'service' ? (
          <View style={styles.waitingCard}>
            <Text style={styles.waitingTitle}>Open service request</Text>
            <Text style={styles.waitingCopy}>
              This request is offered to you for 40 seconds. Accept before the timer closes.
            </Text>
            {offerSecondsLeft !== null ? (
              <Text style={styles.offerTimer}>Offer expires in {offerSecondsLeft}s</Text>
            ) : null}
          </View>
        ) : null}
        {isOpen && canAcceptJob(job) ? (
          <>
            <AppButton title="Accept request" onPress={accept} loading={working} style={styles.primaryAction} />
          </>
        ) : isOpen ? (
          <Text style={styles.waitingCopy}>This request is unavailable to your account. Refresh the job list.</Text>
        ) : (
          <FieldWorkflowScreen
            embedded
            route={{ params: {
              jobId,
              job,
              locationTrackingAllowed: route.params?.locationTrackingAllowed,
            } }}
            navigation={navigation}
            onJobChange={setJob}
          />
        )}
      </ScrollView>
      </KeyboardAvoidingView>
      <Modal
        visible={disputeModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDisputeModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <Text style={styles.modalTitle}>Raise a dispute</Text>
            <Text style={styles.modalCopy}>This report is linked to job {job.referenceId || job.id} for review.</Text>
            <Text style={styles.modalLabel}>Issue category</Text>
            <View style={styles.categoryGrid}>
              {DISPUTE_CATEGORIES.map((category) => (
                <Pressable
                  key={category}
                  accessibilityRole="button"
                  accessibilityState={{ selected: disputeCategory === category }}
                  style={[styles.categoryChip, disputeCategory === category && styles.categoryChipSelected]}
                  onPress={() => setDisputeCategory(category)}
                >
                  <Text style={[styles.categoryText, disputeCategory === category && styles.categoryTextSelected]}>
                    {category.replace('_', ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.modalLabel}>What happened?</Text>
            <TextInput
              value={disputeDescription}
              onChangeText={setDisputeDescription}
              placeholder="Describe the issue and relevant details"
              placeholderTextColor={theme.colors.secondaryText}
              maxLength={2000}
              multiline
              textAlignVertical="top"
              style={[styles.disputeInput, { color: theme.colors.mainText, borderColor: colors.border }]}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <AppButton title="Submit dispute" onPress={submitDispute} loading={disputeWorking} />
            <AppButton title="Cancel" onPress={() => setDisputeModalOpen(false)} variant="outline" style={styles.modalCancel} />
          </View>
        </View>
      </Modal>
    </View>
  );
};

function formatMoney(value?: number) {
  const amount = Number(value || 0);
  return `₹${(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN')}`;
}

const Fact = ({ label, value }: { label: string; value?: string | number }) => (
  <View style={styles.fact}>
    <Text style={styles.factLabel}>{label}</Text>
    <Text style={styles.factValue}>{value === undefined || value === null || value === '' ? 'Not provided' : String(value)}</Text>
  </View>
);

const build_styles = () => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.primaryBackground },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primaryBackground },
  scroll: { flex: 1 },
  content: { paddingHorizontal: theme.spacing.md, paddingBottom: 128 },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: theme.spacing.md },
  title: { flex: 1, flexShrink: 1, color: theme.colors.mainText, fontSize: 19, lineHeight: 25, fontWeight: '800' },
  status: { flexShrink: 1, maxWidth: '42%', color: theme.colors.brandInk, backgroundColor: theme.colors.primaryLight, paddingHorizontal: 9, paddingVertical: 5, borderRadius: theme.borderRadius.pill, fontSize: 10, lineHeight: 14, fontWeight: '700', textTransform: 'uppercase', overflow: 'hidden' },
  description: { color: theme.colors.mainText, fontSize: 13, lineHeight: 20 },
  facts: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm, marginBottom: theme.spacing.md },
  factsTitle: { color: theme.colors.secondaryText, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', marginBottom: 3 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  factLabel: { color: theme.colors.secondaryText, fontSize: 13, lineHeight: 18, width: 88 },
  factValue: { color: theme.colors.mainText, fontSize: 13, lineHeight: 18, fontWeight: '600', flex: 1, flexShrink: 1, textAlign: 'right' },
  equipmentCard: { backgroundColor: theme.colors.infoLight, borderWidth: 1, borderColor: theme.colors.borderStrong, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  equipmentTitle: { color: theme.colors.infoDark, fontSize: 13, fontWeight: '700' },
  equipmentCopy: { color: theme.colors.infoDark, fontSize: 12, lineHeight: 17, marginTop: 4 },
  descriptionCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  sectionTitle: { color: theme.colors.secondaryText, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', marginBottom: 9 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { color: theme.colors.brandInk, backgroundColor: theme.colors.primaryLight, borderWidth: 1, borderColor: theme.colors.borderStrong, paddingVertical: 6, paddingHorizontal: 9, borderRadius: theme.borderRadius.pill, fontSize: 11 },
  photosCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  customerPhoto: { width: 82, height: 82, borderRadius: theme.borderRadius.sm, backgroundColor: theme.colors.surfaceVariant },
  noPhotos: { color: theme.colors.secondaryText, fontSize: 12, paddingVertical: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  actionButton: { flexGrow: 1, flexBasis: 140, marginBottom: 0 },
  privacyCard: { backgroundColor: theme.colors.surfaceVariant, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginVertical: theme.spacing.sm },
  privacyText: { color: theme.colors.secondaryText, fontSize: 11, lineHeight: 16 },
  primaryAction: { marginTop: theme.spacing.sm },
  waitingCard: { backgroundColor: theme.colors.infoLight, borderWidth: 1, borderColor: theme.colors.borderStrong, borderRadius: theme.borderRadius.md, padding: theme.spacing.md, marginTop: theme.spacing.sm },
  waitingTitle: { color: theme.colors.infoDark, fontSize: 14, fontWeight: '800' },
  waitingCopy: { color: theme.colors.infoDark, fontSize: 12, lineHeight: 18, marginTop: 4 },
  offerTimer: { color: theme.colors.error, fontSize: 13, lineHeight: 18, marginTop: 6, fontWeight: '800' },
  disputeAction: { marginTop: theme.spacing.sm },
  disputeSuccess: { color: theme.colors.success, fontSize: 12, fontWeight: '700', marginTop: theme.spacing.sm },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.48)' },
  modalCard: { gap: 10, paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.lg, paddingBottom: 28, borderTopLeftRadius: theme.borderRadius.lg, borderTopRightRadius: theme.borderRadius.lg },
  modalTitle: { color: theme.colors.mainText, fontSize: 18, fontWeight: '800' },
  modalCopy: { color: theme.colors.secondaryText, fontSize: 12, lineHeight: 18 },
  modalLabel: { color: theme.colors.secondaryText, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  categoryChip: { paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.pill, backgroundColor: theme.colors.surface },
  categoryChipSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primaryLight },
  categoryText: { color: theme.colors.secondaryText, fontSize: 11, textTransform: 'capitalize' },
  categoryTextSelected: { color: theme.colors.brandInk, fontWeight: '800' },
  disputeInput: { minHeight: 92, maxHeight: 180, padding: 10, borderWidth: 1, borderRadius: theme.borderRadius.sm, backgroundColor: theme.colors.surface, fontSize: 13, lineHeight: 19 },
  modalCancel: { marginTop: 0 },
  error: { color: theme.colors.error, marginBottom: 12 },
  retry: { marginHorizontal: theme.spacing.lg },
  callButton: { marginBottom: theme.spacing.sm },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });
