import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';

type ReferralTab = 'active' | 'archived';

interface AcceptedService {
  id: string;
  title: string;
  acceptedAt: string;
  amount: number;
}

interface ReferralRecord {
  id: string;
  name: string;
  phone: string;
  invitedAt: string;
  joinedAt: string | null;
  acceptedServices: AcceptedService[];
}

const COMMISSION_RATE = 0.2;
const MAX_COMMISSION_SERVICES = 3;
const REFERRAL_LINK = 'https://gravityapp-oxrz.onrender.com/referral/GH-ROHIT26';

const REFERRALS: ReferralRecord[] = [
  {
    id: 'ref-aman',
    name: 'Aman Sharma',
    phone: '+91 90000 00001',
    invitedAt: 'Dec 4, 2026',
    joinedAt: 'Dec 4, 2026',
    acceptedServices: [
      { id: 'aman-job-1', title: 'Electrical inspection', acceptedAt: 'Dec 5, 2026 · 10:25 AM', amount: 2400 },
    ],
  },
  {
    id: 'ref-priya',
    name: 'Priya Verma',
    phone: '+91 90000 00002',
    invitedAt: 'Dec 3, 2026',
    joinedAt: 'Dec 4, 2026',
    acceptedServices: [],
  },
  {
    id: 'ref-sohan',
    name: 'Sohan Kumar',
    phone: '+91 90000 00003',
    invitedAt: 'Nov 28, 2026',
    joinedAt: 'Nov 29, 2026',
    acceptedServices: [
      { id: 'sohan-job-1', title: 'Motor repair', acceptedAt: 'Nov 30, 2026 · 2:10 PM', amount: 5000 },
      { id: 'sohan-job-2', title: 'Wiring repair', acceptedAt: 'Dec 2, 2026 · 11:40 AM', amount: 1800 },
    ],
  },
  {
    id: 'ref-neha',
    name: 'Neha Sharma',
    phone: '+91 90000 00004',
    invitedAt: 'Nov 18, 2026',
    joinedAt: 'Nov 19, 2026',
    acceptedServices: [
      { id: 'neha-job-1', title: 'Panel maintenance', acceptedAt: 'Nov 20, 2026 · 9:15 AM', amount: 6200 },
      { id: 'neha-job-2', title: 'Electrical inspection', acceptedAt: 'Nov 25, 2026 · 4:30 PM', amount: 2600 },
      { id: 'neha-job-3', title: 'Wiring repair', acceptedAt: 'Dec 1, 2026 · 12:05 PM', amount: 1400 },
    ],
  },
];

const formatCurrency = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export const ReferralsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useUserPreferences();
  const [tab, setTab] = useState<ReferralTab>('active');
  const [search, setSearch] = useState('');
  const [selectedReferral, setSelectedReferral] = useState<ReferralRecord | null>(null);

  const activeReferrals = REFERRALS.filter(
    (referral) => referral.acceptedServices.length < MAX_COMMISSION_SERVICES,
  );
  const archivedReferrals = REFERRALS.filter(
    (referral) => referral.acceptedServices.length >= MAX_COMMISSION_SERVICES,
  );
  const referrals = tab === 'active' ? activeReferrals : archivedReferrals;
  const visibleReferrals = useMemo(() => {
    const query = search.trim().toLowerCase();
    return referrals.filter((referral) => !query
      || referral.name.toLowerCase().includes(query)
      || referral.phone.replace(/\s/g, '').includes(query.replace(/\s/g, '')));
  }, [referrals, search]);

  const acceptedServices = REFERRALS.reduce(
    (total, referral) => total + referral.acceptedServices.length,
    0,
  );
  const earnedCommission = REFERRALS.reduce(
    (total, referral) => total + referral.acceptedServices.reduce(
      (serviceTotal, service) => serviceTotal + service.amount * COMMISSION_RATE,
      0,
    ),
    0,
  );

  const shareReferralLink = async () => {
    try {
      await Share.share({
        title: 'Share your referral link',
        message: `Join Gravity Hub using my referral link: ${REFERRAL_LINK}`,
        url: REFERRAL_LINK,
      });
    } catch (error) {
      Alert.alert(
        'Could not open sharing',
        error instanceof Error ? error.message : 'Please try sharing the referral link again.',
      );
    }
  };

  const openReferral = (referral: ReferralRecord) => setSelectedReferral(referral);
  const closeReferral = () => setSelectedReferral(null);
  const selectedCommission = selectedReferral
    ? selectedReferral.acceptedServices.reduce(
      (total, service) => total + service.amount * COMMISSION_RATE,
      0,
    )
    : 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={[styles.backButton, { backgroundColor: colors.surfaceVariant }]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={[styles.headerTitle, { color: colors.mainText }]}>Referral program</Text>
          <Text style={[styles.headerSubtitle, { color: colors.secondaryText }]}>Share your link and track referrals</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.previewNotice, { backgroundColor: colors.warningLight, borderColor: colors.warning }]}>
          <Ionicons name="information-circle-outline" size={18} color={colors.warningDark} />
          <Text style={[styles.previewText, { color: colors.warningDark }]}>
            Demo preview. Referral links and commission amounts shown here are sample data and are not tracked or paid.
          </Text>
        </View>

        <View style={[styles.shareCard, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
          <View style={styles.shareHeading}>
            <View style={styles.shareIcon}>
              <Ionicons name="people-outline" size={21} color={colors.primary} />
            </View>
            <View style={styles.shareCopy}>
              <Text style={styles.shareTitle}>Invite people to Gravity Hub</Text>
              <Text style={styles.shareSubtitle}>Earn 20% on up to 3 accepted services per referral.</Text>
            </View>
          </View>
          <Text selectable style={styles.linkText}>{REFERRAL_LINK}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Share referral link"
            onPress={() => { void shareReferralLink(); }}
            style={[styles.shareButton, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="share-social-outline" size={17} color={colors.primary} />
            <Text style={[styles.shareButtonText, { color: colors.primary }]}>Share referral link</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.metrics}>
          <MetricCard label="Invited" value={String(REFERRALS.length)} icon="person-add-outline" colors={colors} />
          <MetricCard label="Accepted services" value={String(acceptedServices)} icon="checkmark-circle-outline" colors={colors} />
          <MetricCard label="Sample commission" value={formatCurrency(earnedCommission)} icon="wallet-outline" colors={colors} />
        </View>

        <View style={[styles.referralCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.mainText }]}>Your referrals</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.secondaryText }]}>
                Track each invite and its accepted services.
              </Text>
            </View>
            <Ionicons name="people-circle-outline" size={24} color={colors.primary} />
          </View>

          <View style={[styles.tabs, { backgroundColor: colors.surfaceVariant }]}>
            {(['active', 'archived'] as const).map((nextTab) => {
              const selected = tab === nextTab;
              return (
                <TouchableOpacity
                  key={nextTab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setTab(nextTab)}
                  style={[
                    styles.tab,
                    selected && { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.tabText, { color: selected ? colors.primary : colors.secondaryText }]}>
                    {nextTab === 'active' ? `Active (${activeReferrals.length})` : `Archived (${archivedReferrals.length})`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.searchBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Ionicons name="search-outline" size={17} color={colors.textMuted} />
            <TextInput
              accessibilityLabel="Search referrals"
              placeholder="Search by name or phone"
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
              style={[styles.searchInput, { color: colors.mainText }]}
            />
            {search ? (
              <TouchableOpacity accessibilityLabel="Clear search" onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={17} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {visibleReferrals.length ? visibleReferrals.map((referral) => {
            const count = referral.acceptedServices.length;
            const isArchived = count >= MAX_COMMISSION_SERVICES;
            const status = isArchived
              ? 'Commission limit reached'
              : count > 0
                ? `${count} of ${MAX_COMMISSION_SERVICES} services accepted`
                : referral.joinedAt
                  ? 'Joined · no accepted services'
                  : 'Invitation sent';
            const commission = referral.acceptedServices.reduce(
              (total, service) => total + service.amount * COMMISSION_RATE,
              0,
            );
            return (
              <TouchableOpacity
                key={referral.id}
                accessibilityRole="button"
                accessibilityLabel={`View ${referral.name}, ${status}`}
                onPress={() => openReferral(referral)}
                activeOpacity={0.78}
                style={[styles.referralRow, { borderBottomColor: colors.border }]}
              >
                <View style={[styles.personAvatar, { backgroundColor: colors.primaryLight }]}>
                  <Text style={[styles.personInitial, { color: colors.primary }]}>{referral.name.slice(0, 1)}</Text>
                </View>
                <View style={styles.referralCopy}>
                  <Text style={[styles.personName, { color: colors.mainText }]} numberOfLines={1}>{referral.name}</Text>
                  <Text style={[styles.personPhone, { color: colors.secondaryText }]}>{referral.phone}</Text>
                  <Text style={[styles.status, { color: isArchived ? colors.textMuted : colors.primary }]}>{status}</Text>
                </View>
                <View style={styles.referralAmount}>
                  <Text style={[styles.commission, { color: colors.successDark }]}>{formatCurrency(commission)}</Text>
                  <Text style={[styles.rowHint, { color: colors.textMuted }]}>{isArchived ? 'Archived' : 'Earned'}</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
              </TouchableOpacity>
            );
          }) : (
            <View style={styles.emptyState}>
              <Ionicons name={tab === 'active' ? 'person-add-outline' : 'archive-outline'} size={26} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.mainText }]}>
                {search ? 'No matching referrals' : `No ${tab} referrals yet`}
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.secondaryText }]}>
                {search ? 'Try another name or phone number.' : 'Share your referral link to invite someone.'}
              </Text>
            </View>
          )}
        </View>

        <View style={[styles.rulesCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.rulesTitle, { color: colors.mainText }]}>How the sample commission works</Text>
          <RuleRow text="Earn 20% of the amount for each accepted service." colors={colors} />
          <RuleRow text="Commission applies to the first 3 accepted services for each person." colors={colors} />
          <RuleRow text="After the third accepted service, the referral moves to Archived." colors={colors} last />
        </View>
      </ScrollView>

      <Modal
        animationType="slide"
        transparent
        visible={selectedReferral !== null}
        onRequestClose={closeReferral}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeReferral}>
          <Pressable
            accessibilityViewIsModal
            onPress={(event) => event.stopPropagation()}
            style={[styles.modalSheet, { backgroundColor: colors.surface }]}
          >
            {selectedReferral ? (
              <>
                <View style={[styles.modalHandle, { backgroundColor: colors.borderStrong }]} />
                <View style={styles.modalHeading}>
                  <View style={styles.modalTitleGroup}>
                    <View style={[styles.personAvatar, styles.modalAvatar, { backgroundColor: colors.primaryLight }]}>
                      <Text style={[styles.personInitial, { color: colors.primary }]}>{selectedReferral.name.slice(0, 1)}</Text>
                    </View>
                    <View style={styles.modalPerson}>
                      <Text style={[styles.modalName, { color: colors.mainText }]}>{selectedReferral.name}</Text>
                      <Text style={[styles.personPhone, { color: colors.secondaryText }]}>{selectedReferral.phone}</Text>
                    </View>
                  </View>
                  <TouchableOpacity accessibilityLabel="Close referral details" onPress={closeReferral}>
                    <Ionicons name="close-circle-outline" size={25} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.modalMeta, { color: colors.textMuted }]}>
                  Invited {selectedReferral.invitedAt} · {selectedReferral.joinedAt ? `Joined ${selectedReferral.joinedAt}` : 'Not joined yet'}
                </Text>
                <View style={styles.modalStats}>
                  <View style={[styles.modalStat, { backgroundColor: colors.primaryLight }]}>
                    <Text style={[styles.modalStatValue, { color: colors.primary }]}>
                      {selectedReferral.acceptedServices.length}/{MAX_COMMISSION_SERVICES}
                    </Text>
                    <Text style={[styles.modalStatLabel, { color: colors.secondaryText }]}>Accepted services</Text>
                  </View>
                  <View style={[styles.modalStat, { backgroundColor: colors.successLight }]}>
                    <Text style={[styles.modalStatValue, { color: colors.successDark }]}>
                      {formatCurrency(selectedCommission)}
                    </Text>
                    <Text style={[styles.modalStatLabel, { color: colors.secondaryText }]}>Sample commission</Text>
                  </View>
                </View>
                <Text style={[styles.jobsTitle, { color: colors.mainText }]}>Accepted services</Text>
                <ScrollView style={styles.jobsList} showsVerticalScrollIndicator>
                  {selectedReferral.acceptedServices.length ? selectedReferral.acceptedServices.map((service, index) => (
                    <View key={service.id} style={[styles.jobRow, { borderBottomColor: colors.border }]}>
                      <View style={[styles.jobNumber, { backgroundColor: colors.primaryLight }]}>
                        <Text style={[styles.jobNumberText, { color: colors.primary }]}>{index + 1}</Text>
                      </View>
                      <View style={styles.jobCopy}>
                        <Text style={[styles.jobName, { color: colors.mainText }]}>{service.title}</Text>
                        <Text style={[styles.jobDate, { color: colors.secondaryText }]}>{service.acceptedAt}</Text>
                      </View>
                      <View style={styles.jobAmounts}>
                        <Text style={[styles.jobAmount, { color: colors.mainText }]}>{formatCurrency(service.amount)}</Text>
                        <Text style={[styles.jobCommission, { color: colors.successDark }]}>
                          +{formatCurrency(service.amount * COMMISSION_RATE)}
                        </Text>
                      </View>
                    </View>
                  )) : (
                    <Text style={[styles.emptyJobs, { color: colors.secondaryText }]}>
                      No accepted services yet. Sample commission will appear here when a service is accepted.
                    </Text>
                  )}
                </ScrollView>
                <Text style={[styles.modalFootnote, { color: colors.textMuted }]}>
                  Sample calculation: 20% of each accepted service amount, up to 3 services.
                </Text>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const MetricCard: React.FC<{
  label: string;
  value: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  colors: ReturnType<typeof useUserPreferences>['colors'];
}> = ({ label, value, icon, colors }) => (
  <View style={[styles.metricCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
    <Ionicons name={icon} size={17} color={colors.primary} />
    <Text style={[styles.metricValue, { color: colors.mainText }]} numberOfLines={1}>{value}</Text>
    <Text style={[styles.metricLabel, { color: colors.secondaryText }]} numberOfLines={2}>{label}</Text>
  </View>
);

const RuleRow: React.FC<{ text: string; colors: ReturnType<typeof useUserPreferences>['colors']; last?: boolean }> = ({
  text,
  colors,
  last = false,
}) => (
  <View style={[styles.ruleRow, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
    <Ionicons name="checkmark-circle" size={16} color={colors.success} />
    <Text style={[styles.ruleText, { color: colors.secondaryText }]}>{text}</Text>
  </View>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  backButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  headerCopy: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  headerSubtitle: { marginTop: 2, fontSize: 11 },
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 28, gap: 13 },
  previewNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 11, borderWidth: 1, borderRadius: 12 },
  previewText: { flex: 1, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  shareCard: { padding: 16, borderRadius: 18, borderWidth: 1, gap: 12 },
  shareHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shareIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#FFFFFF' },
  shareCopy: { flex: 1, gap: 3 },
  shareTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  shareSubtitle: { color: 'rgba(255,255,255,0.82)', fontSize: 11, lineHeight: 16 },
  linkText: { padding: 10, borderRadius: 10, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.16)', color: '#FFFFFF', fontSize: 11 },
  shareButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 11 },
  shareButtonText: { fontSize: 12, fontWeight: '800' },
  metrics: { flexDirection: 'row', gap: 8 },
  metricCard: { flex: 1, minWidth: 0, minHeight: 92, justifyContent: 'center', gap: 5, padding: 10, borderRadius: 13, borderWidth: 1 },
  metricValue: { fontSize: 15, fontWeight: '800' },
  metricLabel: { fontSize: 9, lineHeight: 12 },
  referralCard: { padding: 13, borderRadius: 16, borderWidth: 1 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  sectionSubtitle: { marginTop: 3, fontSize: 10 },
  tabs: { flexDirection: 'row', gap: 5, padding: 4, borderRadius: 11 },
  tab: { flex: 1, minHeight: 35, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },
  tabText: { fontSize: 11, fontWeight: '700' },
  searchBox: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, marginBottom: 3, paddingHorizontal: 10, borderWidth: 1, borderRadius: 10 },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 11 },
  referralRow: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  personAvatar: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  personInitial: { fontSize: 16, fontWeight: '800' },
  referralCopy: { flex: 1, minWidth: 0, gap: 2 },
  personName: { fontSize: 12, fontWeight: '700' },
  personPhone: { fontSize: 10 },
  status: { fontSize: 9, fontWeight: '700' },
  referralAmount: { alignItems: 'flex-end', gap: 3 },
  commission: { fontSize: 11, fontWeight: '800' },
  rowHint: { fontSize: 9 },
  emptyState: { alignItems: 'center', paddingHorizontal: 20, paddingVertical: 28, gap: 7 },
  emptyTitle: { fontSize: 12, fontWeight: '700' },
  emptySubtitle: { fontSize: 10, textAlign: 'center' },
  rulesCard: { padding: 13, borderRadius: 14, borderWidth: 1 },
  rulesTitle: { marginBottom: 5, fontSize: 12, fontWeight: '800' },
  ruleRow: { minHeight: 37, flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleText: { flex: 1, fontSize: 10, lineHeight: 15 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.52)' },
  modalSheet: { maxHeight: '82%', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  modalHandle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 16, borderRadius: 2 },
  modalHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  modalTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modalAvatar: { width: 44, height: 44, borderRadius: 22 },
  modalPerson: { gap: 3 },
  modalName: { fontSize: 16, fontWeight: '800' },
  modalMeta: { marginTop: 8, fontSize: 10 },
  modalStats: { flexDirection: 'row', gap: 8, marginTop: 15 },
  modalStat: { flex: 1, minHeight: 64, justifyContent: 'center', gap: 4, padding: 10, borderRadius: 12 },
  modalStatValue: { fontSize: 16, fontWeight: '800' },
  modalStatLabel: { fontSize: 10 },
  jobsTitle: { marginTop: 17, marginBottom: 4, fontSize: 13, fontWeight: '800' },
  jobsList: { flexGrow: 0, maxHeight: 220 },
  jobRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  jobNumber: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  jobNumberText: { fontSize: 11, fontWeight: '800' },
  jobCopy: { flex: 1, gap: 3 },
  jobName: { fontSize: 11, fontWeight: '700' },
  jobDate: { fontSize: 9 },
  jobAmounts: { alignItems: 'flex-end', gap: 3 },
  jobAmount: { fontSize: 11, fontWeight: '700' },
  jobCommission: { fontSize: 10, fontWeight: '800' },
  emptyJobs: { paddingVertical: 20, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  modalFootnote: { marginTop: 12, fontSize: 9, lineHeight: 14 },
});
