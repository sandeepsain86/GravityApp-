import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { registerThemeStyles, theme } from '../../components/theme';
import { useAuth } from '../../providers/AuthProvider';
import { apiService } from '../../services/api';
import { SectionHeader } from './SectionHeader';
import { PartnerHeaderIcon } from '../../navigation/PartnerNavigationBar';
import { ProfileAvatarButton } from '../../components/AppHeader';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { captureJobLocation, watchPartnerAvailabilityLocation } from '../../services/jobLocation';
import { saveManualAvailabilityPreference, shouldAutoEnableAvailability } from './availabilityPreference';
import { AvailabilityPopup } from './AvailabilityPopup';
import { calculateProfileCompletion, ProfileCompletionItem } from '../../utils/profileCompletion';
import { RegistrationFlowScreen } from '../registration/RegistrationFlowScreen';
import { SpecializationsScreen } from '../marketplace/SpecializationsScreen';
import { UserRole } from '../../types';

interface RoleBasedDashboardProps {
  navigation: any;
}

interface ApiErrorResponse {
  response?: {
    data?: {
      error?: { message?: unknown };
      message?: unknown;
    };
  };
}

const getApiErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as ApiErrorResponse | null)?.response?.data;
  const message = data?.error?.message ?? data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

export const RoleBasedDashboard: React.FC<RoleBasedDashboardProps> = ({ navigation }) => {
  const { user, login, previewRole } = useAuth();
  const { avatarUri, appearance, colors, setAppearance } = useUserPreferences();
  const [dashboard, setDashboard] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [availabilityError, setAvailabilityError] = useState('');
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationsLoaded, setNotificationsLoaded] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');
  const [roleAccounts, setRoleAccounts] = useState<Array<{ role: string; status: string; userId: number }>>([]);
  const [partnerProfile, setPartnerProfile] = useState<any>(null);
  const [profileLoadError, setProfileLoadError] = useState('');
  const [completionModalVisible, setCompletionModalVisible] = useState(false);
  const [approvalRefreshing, setApprovalRefreshing] = useState(false);
  const [selectedCompletionTab, setSelectedCompletionTab] = useState('personal');
  const [switchingRole, setSwitchingRole] = useState('');
  const [recommendedJobs, setRecommendedJobs] = useState<any[]>([]);
  const [availabilityPopupCount, setAvailabilityPopupCount] = useState<number | null>(null);
  const [pendingAvailabilityPreference, setPendingAvailabilityPreference] = useState<boolean | null>(null);
  const [activityTickerIndex, setActivityTickerIndex] = useState(0);
  const availabilityInitializationRef = useRef<string | null>(null);
  const notificationInitializedRef = useRef(false);
  const seenNotificationIdsRef = useRef(new Set<string>());
  const alertedNotificationIdsRef = useRef(new Set<string>());
  const hasShownCompletionModalRef = useRef(false);
  const approvalRefreshInFlightRef = useRef(false);

  const loadDashboard = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    setProfileLoadError('');
    try {
      const [dashboardResult, recommendationsResult, profileResult] = await Promise.allSettled([
        apiService.getDashboardData(),
        apiService.listOpenJobs(),
        apiService.getProfile(),
      ]);
      if (dashboardResult.status === 'fulfilled') {
        setDashboard(dashboardResult.value.data);
      } else {
        setError(getApiErrorMessage(dashboardResult.reason, 'Could not load your dashboard.'));
      }
      setRecommendedJobs(recommendationsResult.status === 'fulfilled' ? recommendationsResult.value.data || [] : []);
      if (profileResult.status === 'fulfilled') {
        const profileData = profileResult.value.data || {};
        setPartnerProfile(profileData);
        const accounts = (Array.isArray(profileData.roleAccounts) ? profileData.roleAccounts : []) as Array<{ role: string; status: string; userId: number }>;
        setRoleAccounts(accounts.filter((account) => account && account.status === 'approved' && account.role === 'service_partner'));
      } else {
        setProfileLoadError(getApiErrorMessage(profileResult.reason, 'Could not load your profile completion status.'));
      }
    } catch (loadError: any) {
      setError(getApiErrorMessage(loadError, 'Could not load your dashboard.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    setNotificationsError('');
    try {
      const response = await apiService.listNotifications();
      setNotifications(response.data || []);
      setNotificationsLoaded(true);
    } catch (notificationLoadError: any) {
      setNotificationsError(getApiErrorMessage(notificationLoadError, 'Could not refresh the unread count.'));
    }
  }, []);

  const switchRole = async (role: string) => {
    if (role === user?.role || switchingRole) return;
    setSwitchingRole(role);
    setError('');
    try {
      const result = await apiService.switchPartnerRole(role);
      await login(result.data.token, { ...user!, ...result.data.user, token: result.data.token, refreshToken: user?.refreshToken || '' });
      navigation.replace('Home');
    } catch (switchError: any) {
      setError(getApiErrorMessage(switchError, 'Could not switch partner role.'));
    } finally {
      setSwitchingRole('');
    }
  };

  useFocusEffect(useCallback(() => {
    void loadDashboard();
    void loadNotifications();
    const timer = setInterval(() => { void loadNotifications(); }, 5000);
    return () => clearInterval(timer);
  }, [loadDashboard, loadNotifications]));

  const role = previewRole || dashboard?.role || user?.role || 'service_partner';
  const roleTitle = theme.roleLabels[role] || 'Partner';
  const profile = { ...(dashboard?.profile || {}), ...(partnerProfile || {}) };
  const stats = dashboard?.stats || {};
  const activeJobs = dashboard?.activeJobs || [];
  const completedJobsToday = Number(stats.completedJobsToday || 0);
  const missedJobs = Number(stats.missedJobsToday ?? stats.missedJobs ?? 0);
  const sortedActiveJobs = useMemo(() => {
    const now = Date.now();
    return [...activeJobs].sort((left: any, right: any) => {
      const time = (job: any) => new Date(job.scheduledAt || job.startedAt || job.createdAt || 0).getTime();
      const leftTime = time(left);
      const rightTime = time(right);
      const leftRunning = !left.scheduledAt || leftTime <= now;
      const rightRunning = !right.scheduledAt || rightTime <= now;
      if (leftRunning !== rightRunning) return leftRunning ? -1 : 1;
      return leftTime - rightTime;
    });
  }, [activeJobs]);
  const isOnline = !!profile.isOnline;
  const currentJob = sortedActiveJobs[0];
  const registrationStatus = profile.registrationStatus || '';
  const profileCompletion = calculateProfileCompletion(
    profile,
    Boolean(profile.profilePhoto),
    ['pending', 'approved'].includes(profile.specializationStatus || ''),
  );
  const isRegistrationDraft = ['draft', 'needs_information'].includes(registrationStatus);
  const isApplicationUnderReview = ['pending', 'under_review'].includes(registrationStatus)
    || profile.status === 'under_review';
  const isApproved = registrationStatus
    ? registrationStatus === 'approved' && profile.status === 'approved'
    : profile.status === 'approved';
  const isExpertiseUnderReview = !isRegistrationDraft
    && profile.status === 'approved'
    && profile.specializationStatus === 'pending';
  const isExpertiseRejected = !isRegistrationDraft
    && profile.status === 'approved'
    && profile.specializationStatus === 'rejected';
  const isWaitingForApproval = isApplicationUnderReview || isExpertiseUnderReview;
  const canEditProfileCompletion = isRegistrationDraft || isApproved || isExpertiseRejected;
  const canReceiveJobs = !profileLoadError
    && isApproved
    && !isRegistrationDraft
    && !isWaitingForApproval
    && profileCompletion.percentage === 100
    && profile.specializationStatus === 'approved';
  const availabilityLockReason = profileLoadError
    ? 'Refresh your profile status before changing availability.'
    : isApplicationUnderReview
      ? 'Your partner application and required documents are with Super Admin for approval.'
      : registrationStatus === 'needs_information'
        ? 'Super Admin requested more information. Update your application and resubmit it before going online.'
        : registrationStatus === 'rejected' || profile.status === 'rejected'
          ? 'Your partner application is not approved. Review the decision and contact support if you need help.'
      : !isApproved
        ? 'Super Admin must approve your partner application before you can go online.'
        : isExpertiseUnderReview
          ? 'Your partner application is approved; expertise approval is still pending with Super Admin.'
          : isExpertiseRejected
            ? 'Update your expertise and wait for Super Admin approval before going online.'
            : profile.specializationStatus !== 'approved'
              ? 'Submit your expertise for Super Admin review, then wait for approval.'
              : profileCompletion.percentage < 100
                ? `Complete your profile (${profileCompletion.percentage}%). ${profileCompletion.items.filter((item) => !item.complete).map((item) => item.title).join(', ')} still needed.`
                : 'Availability is locked until your application and expertise approvals are confirmed.';

  useEffect(() => {
    if (!profile.registrationId || hasShownCompletionModalRef.current) return;
    if (isRegistrationDraft || isExpertiseRejected || isWaitingForApproval
      || (isApproved && profileCompletion.percentage < 100)) {
      hasShownCompletionModalRef.current = true;
      setCompletionModalVisible(true);
    }
  }, [profile.registrationId, isApproved, isExpertiseRejected, isRegistrationDraft, isWaitingForApproval, profileCompletion.percentage]);

  const refreshApprovalStatus = useCallback(async (isActive: () => boolean = () => true) => {
    if (approvalRefreshInFlightRef.current) return;
    approvalRefreshInFlightRef.current = true;
    try {
      const response = await apiService.getProfile();
      if (!isActive()) return;
      const nextProfile = response.data;
      if (!nextProfile
        || typeof nextProfile !== 'object'
        || Array.isArray(nextProfile)
        || (typeof nextProfile.registrationStatus !== 'string' && typeof nextProfile.status !== 'string')) {
        throw new Error('The server returned an incomplete profile approval status.');
      }
      setPartnerProfile(nextProfile);
      setRoleAccounts(
        (Array.isArray(nextProfile.roleAccounts) ? nextProfile.roleAccounts : [])
          .filter((account: any) => account && account.status === 'approved' && account.role === 'service_partner'),
      );
      setProfileLoadError('');

      const nextRegistrationStatus = nextProfile.registrationStatus || '';
      const applicationStillUnderReview = ['pending', 'under_review'].includes(nextRegistrationStatus)
        || nextProfile.status === 'under_review';
      const expertiseStillUnderReview = nextProfile.status === 'approved'
        && nextProfile.specializationStatus === 'pending';
      const nextIsApproved = nextProfile.status === 'approved' || nextRegistrationStatus === 'approved';
      const approvalsComplete = nextIsApproved && !applicationStillUnderReview && !expertiseStillUnderReview;
      const nextCompletion = calculateProfileCompletion(
        nextProfile,
        Boolean(nextProfile.profilePhoto),
        ['pending', 'approved'].includes(nextProfile.specializationStatus || ''),
      );
      if (approvalsComplete && nextCompletion.items.every((item) => item.complete)) {
        setCompletionModalVisible(false);
      }
    } catch (refreshError: any) {
      if (isActive()) {
        setProfileLoadError(getApiErrorMessage(refreshError, 'Could not refresh your profile approval status.'));
      }
    } finally {
      approvalRefreshInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!profile.status && !profile.registrationStatus) return;
    navigation.setParams({ approvalPending: !isApproved || isWaitingForApproval });
  }, [isApproved, isWaitingForApproval, navigation, profile.registrationStatus, profile.status]);

  const handleRefreshApproval = useCallback(async () => {
    setApprovalRefreshing(true);
    try {
      await refreshApprovalStatus();
    } finally {
      setApprovalRefreshing(false);
    }
  }, [refreshApprovalStatus]);

  useEffect(() => {
    if (!profile.registrationId || !isWaitingForApproval) return undefined;
    let active = true;
    const timer = setInterval(() => {
      void refreshApprovalStatus(() => active);
    }, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isWaitingForApproval, profile.registrationId, refreshApprovalStatus]);

  useEffect(() => {
    if (role !== 'service_partner' || !isOnline || !canReceiveJobs || profile.isBusy) return undefined;
    let cancelled = false;
    let starting = false;
    let sendingLocation = false;
    let watcher: { status: 'watching' | 'denied'; stop: () => void } | null = null;

    const startWatching = async () => {
      if (starting || watcher || (AppState.currentState && AppState.currentState !== 'active')) return;
      starting = true;
      try {
        const result = await watchPartnerAvailabilityLocation(
          async (location) => {
            if (sendingLocation || AppState.currentState !== 'active') return;
            sendingLocation = true;
            try {
              await apiService.updatePartnerMatchingLocation(location);
              const jobs = await apiService.listOpenJobs();
              setRecommendedJobs(jobs.data || []);
            } catch (locationError: any) {
              if (locationError.response?.status === 409) {
                try {
                  const profileResponse = await apiService.getProfile();
                  setDashboard((current: any) => ({
                    ...current,
                    profile: { ...current?.profile, ...profileResponse.data },
                  }));
                } catch (profileError: any) {
                  setAvailabilityError(getApiErrorMessage(profileError, 'Could not refresh your availability.'));
                }
              } else {
                setAvailabilityError(getApiErrorMessage(locationError, 'Could not update your matching location.'));
              }
            } finally {
              sendingLocation = false;
            }
          },
          (permissionDenied) => {
            if (permissionDenied) setAvailabilityError('Foreground location permission is required for nearby job matching.');
          },
        );
        if (cancelled || (AppState.currentState && AppState.currentState !== 'active')) {
          result.stop();
        } else if (result.status === 'denied') {
          setAvailabilityError('Foreground location permission is required for nearby job matching.');
        } else {
          watcher = result;
        }
      } catch (locationError: any) {
        if (!cancelled) setAvailabilityError(getApiErrorMessage(locationError, 'Could not start foreground location sharing.'));
      } finally {
        starting = false;
      }
    };

    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void startWatching();
      } else {
        watcher?.stop();
        watcher = null;
      }
    });
    void startWatching();
    return () => {
      cancelled = true;
      watcher?.stop();
      appStateSubscription.remove();
    };
  }, [canReceiveJobs, isOnline, profile.isBusy, role]);

  useEffect(() => {
    if (role !== 'service_partner' || !isOnline || !canReceiveJobs || profile.isBusy) return undefined;
    const refreshOpenJobs = async () => {
      try {
        const response = await apiService.listOpenJobs();
        setRecommendedJobs((response.data || []).filter((job: any) => job.status === 'open'));
      } catch (pollError: any) {
        setError(getApiErrorMessage(pollError, 'Could not refresh available jobs.'));
      }
    };
    const timer = setInterval(() => { void refreshOpenJobs(); }, 5000);
    return () => clearInterval(timer);
  }, [canReceiveJobs, isOnline, profile.isBusy, role]);

  const toggleAvailability = async () => {
    if (!canReceiveJobs) {
      setAvailabilityError('Complete your profile and wait for application and expertise approval before going online.');
      return;
    }
    if (previewRole && previewRole !== user?.role) {
      setAvailabilityError('Availability cannot be changed while previewing another role.');
      return;
    }
    setWorking(true);
    setAvailabilityError('');
    let statusUpdated = false;
    try {
      const goingOnline = !isOnline;
      const response = await apiService.setOnlineStatus(goingOnline);
      statusUpdated = true;
      setDashboard((current: any) => ({
        ...current,
        profile: { ...current?.profile, ...response.data },
      }));
      const availabilityIdentity = user?.id || user?.mobile;
      if (availabilityIdentity) {
        await saveManualAvailabilityPreference(availabilityIdentity, goingOnline);
        setPendingAvailabilityPreference(null);
      }
      if (goingOnline && role === 'service_partner') {
        try {
          const location = await captureJobLocation();
          if (location.status !== 'granted') {
            setAvailabilityError(location.status === 'denied'
              ? 'You are online. Allow foreground location to receive nearby service jobs.'
              : 'You are online. Turn on Location services so nearby jobs can match you.');
          } else {
            try {
              await apiService.updatePartnerMatchingLocation(location.location);
            } catch (_locationError) {
              setAvailabilityError('You are online, but your matching location could not be updated.');
            }
          }
        } catch {
          setAvailabilityError('You are online. Check app location permission and device Location settings to receive nearby jobs.');
        }
      }
      if (!isOnline && role === 'service_partner') {
        try {
          const jobs = await apiService.listOpenJobs();
          const openJobs = (jobs.data || []).filter((job: any) => job.status === 'open');
          setRecommendedJobs(openJobs);
          setAvailabilityPopupCount(openJobs.length);
        } catch (_jobsError) {
          setAvailabilityError('You are online, but the available jobs count could not be loaded.');
        }
      }
    } catch (statusError: any) {
      if (statusUpdated) {
        setPendingAvailabilityPreference(!isOnline);
        setAvailabilityError('Availability changed, but your choice could not be saved for next time.');
      } else {
        setAvailabilityError(getApiErrorMessage(statusError, 'Could not update availability.'));
      }
    } finally {
      setWorking(false);
    }
  };

  useEffect(() => {
    const availabilityIdentity = user?.id || user?.mobile;
    if (
      !dashboard?.profile
      || !availabilityIdentity
      || role !== 'service_partner'
      || !canReceiveJobs
      || profile.isBusy
      || (previewRole && previewRole !== user?.role)
    ) return;

    const initializationKey = `${role}:${availabilityIdentity}`;
    if (availabilityInitializationRef.current === initializationKey) return;
    availabilityInitializationRef.current = initializationKey;

    const initializeAvailability = async () => {
      try {
        if (await shouldAutoEnableAvailability(availabilityIdentity, !!dashboard.profile.isOnline)) {
          await toggleAvailability();
        }
      } catch {
        setAvailabilityError('Could not check your saved availability choice. Use the status button to try again.');
      }
    };

    void initializeAvailability();
  }, [canReceiveJobs, dashboard?.profile, profile.isBusy, previewRole, role, user?.id, user?.mobile, user?.role]);

  const retryAvailability = async () => {
    const availabilityIdentity = user?.id || user?.mobile;
    if (pendingAvailabilityPreference !== null && availabilityIdentity) {
      setWorking(true);
      setAvailabilityError('');
      try {
        await saveManualAvailabilityPreference(availabilityIdentity, pendingAvailabilityPreference);
        setPendingAvailabilityPreference(null);
      } catch {
        setAvailabilityError('Could not save your availability choice for next time. Please try again.');
      } finally {
        setWorking(false);
      }
      return;
    }

    if (!isOnline) {
      await toggleAvailability();
      return;
    }

    setWorking(true);
    setAvailabilityError('');
    try {
      const location = await captureJobLocation();
      if (location.status !== 'granted') {
        setAvailabilityError(location.status === 'denied'
          ? 'Allow foreground location to receive nearby service jobs.'
          : 'Location is unavailable. Turn on Location services and try again; indoor GPS may need a few moments.');
        return;
      }
      await apiService.updatePartnerMatchingLocation(location.location);
    } catch {
      setAvailabilityError('Could not update your location. Check app location permission and device Location settings, then try again.');
    } finally {
      setWorking(false);
    }
  };

  const unreadCount = notificationsLoaded
    ? notifications.filter((notification) => !notification.isRead).length
    : Number(stats.unreadNotifications || 0);
  const activeJobsCount = activeJobs.length;
  const greeting = 'Good day,';
  const partnerName = profile.fullName || profile.name || profile.businessName || user?.fullName || user?.mobile || 'Partner';

  useEffect(() => {
    if (role !== 'service_partner') return undefined;
    const interval = setInterval(() => {
      setActivityTickerIndex((current) => (current + 1) % 2);
    }, 3500);
    return () => clearInterval(interval);
  }, [role]);

  const openMyWork = () => {
    if (role === 'repairing_partner' || role === 'panel_maker') {
      navigation.navigate('Workshop', {
        mode: role === 'panel_maker' ? 'panel' : 'repair',
        tab: 'queue',
      });
      return;
    }
    navigation.navigate('Jobs', { mode: 'mine' });
  };

  const openJob = (job: any) => {
    if (job.jobType === 'delivery') {
      navigation.navigate('Delivery', { jobId: job.id, job });
    } else if (job.jobType === 'repair' || job.jobType === 'panel') {
      navigation.navigate('WorkshopJobDetail', {
        jobId: job.id,
        job,
        mode: job.jobType === 'panel' ? 'panel' : 'repair',
      });
    } else {
      navigation.navigate('JobDetail', {
        jobId: job.id,
        job,
      });
    }
  };

  useEffect(() => {
    const messages = notifications.filter((item: any) => item.type === 'job_message');
    if (!notificationInitializedRef.current) {
      messages.forEach((item: any) => seenNotificationIdsRef.current.add(String(item.id)));
      notificationInitializedRef.current = true;
      return;
    }
    const latest = messages.find((item: any) => !seenNotificationIdsRef.current.has(String(item.id)));
    if (!latest || alertedNotificationIdsRef.current.has(String(latest.id))) return;
    seenNotificationIdsRef.current.add(String(latest.id));
    alertedNotificationIdsRef.current.add(String(latest.id));
    Alert.alert(
      'New customer message',
      latest.body || 'A customer sent a new job message.',
      [
        { text: 'Later', style: 'cancel' },
        {
          text: 'Open chat',
          onPress: async () => {
            if (!latest.jobId) return;
            try {
              const response = await apiService.getJob(latest.jobId);
              const job = response.data;
              navigation.navigate('JobMessages', {
                jobId: latest.jobId,
                job,
              });
            } catch (_error) {
              Alert.alert('Could not open chat', 'The job could not be loaded. Open Notifications and try again.');
            }
          },
        },
      ],
    );
  }, [navigation, notifications]);

  const openRecommendations = () => {
    if (role === 'panel_maker' || role === 'repairing_partner') {
      navigation.navigate('Workshop', { mode: role === 'panel_maker' ? 'panel' : 'repair', tab: 'requests' });
      return;
    }
    if (role === 'supplier') {
      navigation.navigate('SupplierCatalog');
      return;
    }
    navigation.navigate('Jobs', { mode: 'open' });
  };

  const completionTabs = ([
    { id: 'personal', label: 'Personal', itemIds: ['photo', 'personal'], section: 'personal' },
    { id: 'professional', label: 'Professional', itemIds: ['professional'], section: 'professional' },
    { id: 'expertise', label: 'Expertise', itemIds: ['specialization'], section: null },
    { id: 'areas', label: 'Service area', itemIds: ['serviceArea'], section: 'serviceArea' },
    { id: 'verification', label: 'Documents & payout', itemIds: ['documents', 'bank'], section: 'documents' },
  ] as CompletionTab[]).filter((tab) => tab.itemIds.some((id) => profileCompletion.items.some((item) => item.id === id)));
  const activeCompletionTab = completionTabs.find((tab) => tab.id === selectedCompletionTab) || completionTabs[0];
  const allProfileSectionsComplete = profileCompletion.items.every((item) => item.complete);

  const openRegistrationSection = (section: 'personal' | 'professional' | 'documents' | 'serviceArea' | 'review') => {
    if (!profile.registrationId) {
      setProfileLoadError('Your registration could not be found. Refresh your profile and try again.');
      return;
    }
    setCompletionModalVisible(false);
    navigation.navigate('PersonalInfo', {
      registrationId: String(profile.registrationId),
      mobile: profile.mobile || user?.mobile || '',
      email: profile.email || user?.email || '',
      partnerRole: role,
      initialSection: section,
      resumeFromProfile: true,
    });
  };

  const openCompletionTab = () => {
    if (!activeCompletionTab) return;
    if (activeCompletionTab.id === 'expertise') {
      setCompletionModalVisible(false);
      navigation.navigate('Specializations');
      return;
    }
    if (activeCompletionTab.section) openRegistrationSection(activeCompletionTab.section);
  };

  const refresh = () => {
    void loadDashboard(true);
    void loadNotifications();
  };

  const overviewTitle = role === 'repairing_partner'
    ? 'Workshop overview'
    : role === 'panel_maker'
      ? 'Panel work overview'
      : role === 'supplier'
        ? 'Catalog overview'
        : 'Service work overview';
  const overviewIcon: React.ComponentProps<typeof Ionicons>['name'] = role === 'repairing_partner'
    ? 'construct-outline'
    : role === 'panel_maker'
      ? 'hardware-chip-outline'
      : role === 'supplier'
        ? 'storefront-outline'
        : 'flash-outline';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {availabilityPopupCount !== null ? (
        <AvailabilityPopup
          count={availabilityPopupCount}
          onDismiss={() => setAvailabilityPopupCount(null)}
          onViewJobs={() => {
            setAvailabilityPopupCount(null);
            navigation.navigate('Jobs', { mode: 'open' });
          }}
        />
      ) : null}
      <ProfileCompletionModal
        visible={completionModalVisible}
        tabs={completionTabs}
        activeTab={activeCompletionTab?.id || ''}
        allItems={profileCompletion.items}
        percentage={profileCompletion.percentage}
        isUnderReview={isWaitingForApproval}
        isFixed={isRegistrationDraft || isWaitingForApproval}
        isApprovedIncomplete={isApproved && !allProfileSectionsComplete}
        canEdit={canEditProfileCompletion}
        canSubmit={isRegistrationDraft || (isApproved && allProfileSectionsComplete)}
        allComplete={allProfileSectionsComplete}
        reviewingExpertiseOnly={isExpertiseUnderReview && !isApplicationUnderReview}
        onClose={() => setCompletionModalVisible(false)}
        onSelectTab={setSelectedCompletionTab}
        onEdit={openCompletionTab}
        onSubmit={() => openRegistrationSection('review')}
        onRefreshApproval={handleRefreshApproval}
        approvalRefreshing={approvalRefreshing}
        registrationId={String(profile.registrationId || '')}
        mobile={profile.mobile || user?.mobile || ''}
        email={profile.email || user?.email || ''}
        partnerRole={role as UserRole}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[theme.colors.primary]} tintColor={theme.colors.primary} />
        }
      >
        <View style={[styles.hero, { backgroundColor: colors.primary, borderBottomColor: colors.primaryLight }]}>
          <View style={styles.heroTop}>
            <View style={styles.heroCopy}>
              <Text style={styles.greeting}>{greeting}</Text>
              <Text style={styles.partnerName} numberOfLines={1}>{partnerName}</Text>
              <Text style={styles.roleLabel}>{roleTitle}{profile.city ? ` · ${profile.city}` : ''}</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.notificationButton}
                onPress={() => navigation.navigate('Notifications')}
                accessibilityRole="button"
                accessibilityLabel={`Notifications, ${unreadCount} unread`}
              >
                <PartnerHeaderIcon name="bell" color={theme.colors.white} />
                {unreadCount > 0 ? (
                  <View style={styles.notificationBadge}>
                    <Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                  </View>
                ) : null}
              </TouchableOpacity>
              <View style={styles.themeModeGroup} accessibilityLabel="Theme">
                {([
                  { mode: 'light', icon: 'sunny-outline', label: 'Light theme' },
                  { mode: 'dark', icon: 'moon-outline', label: 'Dark theme' },
                ] as const).map(({ mode, icon, label }) => {
                  const selected = appearance === mode;
                  return (
                    <TouchableOpacity
                      key={mode}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                      onPress={() => { void setAppearance(mode); }}
                      style={[
                        styles.themeModeButton,
                        selected && styles.themeModeButtonSelected,
                      ]}
                    >
                      <Ionicons
                        name={icon}
                        size={16}
                        color={selected ? colors.primary : theme.colors.white}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
              <ProfileAvatarButton
                uri={avatarUri}
                initial={partnerName.charAt(0).toUpperCase()}
                onPress={() => navigation.navigate('PartnerProfile')}
                accessibilityLabel="Open partner profile"
                backgroundColor={colors.primary}
                initialColor={theme.colors.white}
                iconColor={theme.colors.white}
              />
            </View>
            {availabilityError ? (
              <View accessibilityRole="alert" style={styles.availabilityErrorCard}>
                <Text style={styles.availabilityErrorText}>{availabilityError}</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={working}
                  onPress={() => void retryAvailability()}
                  style={styles.availabilityRetryButton}
                >
                  {working
                    ? <ActivityIndicator size="small" color={colors.errorDark} />
                    : <Text style={styles.availabilityRetryText}>Try again</Text>}
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
          {roleAccounts.length > 1 ? (
            <View style={styles.roleSwitchRow}>
              {roleAccounts.map((account) => {
                const active = account.role === role;
                return (
                  <TouchableOpacity
                    key={`${account.userId}-${account.role}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    disabled={active || !!switchingRole}
                    onPress={() => void switchRole(account.role)}
                    style={[styles.roleChip, active && styles.roleChipActive]}
                  >
                    <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                      {switchingRole === account.role ? 'Switching…' : theme.roleLabels[account.role] || account.role}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
          {canReceiveJobs ? <View style={styles.availability}>
            <View style={styles.availabilityCopy}>
              <Text style={styles.availabilityTitle}>{isOnline ? 'You are online' : 'You are offline'}</Text>
              <Text style={styles.availabilitySubtitle}>
                {profile.isBusy ? 'On a job · finish current work before changing availability' : 'Starts online. Turn it off only when you want to stop receiving jobs.'}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="switch"
              accessibilityLabel={isOnline ? 'Go offline' : 'Go online'}
              accessibilityState={{ checked: isOnline, disabled: working || !!profile.isBusy }}
              activeOpacity={theme.interaction.pressedOpacity}
              disabled={working || !!profile.isBusy}
              onPress={toggleAvailability}
              style={styles.availabilityToggleButton}
            >
              <View style={[styles.toggleTrack, isOnline ? styles.toggleTrackOn : styles.toggleTrackOff]}>
                {working ? (
                  <ActivityIndicator size="small" color={isOnline ? theme.colors.white : colors.primary} />
                ) : (
                  <View style={[styles.toggleThumb, isOnline ? styles.toggleThumbOn : styles.toggleThumbOff]} />
                )}
              </View>
              <Text style={[styles.toggleLabel, isOnline ? styles.toggleLabelOn : styles.toggleLabelOff]}>
                {working ? 'Saving…' : isOnline ? 'Online' : 'Offline'}
              </Text>
            </TouchableOpacity>
          </View> : (
            <View
              style={styles.availability}
              accessibilityRole="text"
              accessibilityLabel={`Online availability locked. ${availabilityLockReason}`}
            >
              <Ionicons name="lock-closed-outline" size={18} color={theme.colors.warningDark} />
              <View style={styles.availabilityCopy}>
                <Text style={styles.availabilityTitle}>Online availability locked</Text>
                <Text style={styles.availabilitySubtitle}>{availabilityLockReason}</Text>
              </View>
            </View>
          )}
        </View>

        {previewRole && previewRole !== user?.role ? (
          <View style={styles.previewNotice}>
            <Text style={styles.previewTitle}>Role preview</Text>
            <Text style={styles.previewText}>
              You are viewing {roleTitle}. This is a preview only; log in with an account approved for this role to access its real data and actions.
            </Text>
          </View>
        ) : null}

        {profileLoadError ? (
          <View accessibilityRole="alert" style={styles.profileLoadError}>
            <Text style={styles.profileLoadErrorTitle}>Profile status unavailable</Text>
            <Text style={styles.profileLoadErrorText}>{profileLoadError}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => void loadDashboard(true)} style={styles.profileLoadRetry}>
              <Text style={styles.profileLoadRetryText}>Refresh profile</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isWaitingForApproval ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setCompletionModalVisible(true)}
            style={styles.profileReminder}
          >
            <View style={styles.profileReminderIcon}>
              <Ionicons name="time-outline" size={20} color={theme.colors.warningDark} />
            </View>
            <View style={styles.profileReminderCopy}>
              <Text style={styles.profileReminderTitle}>{isApplicationUnderReview ? 'Application under review' : 'Expertise under review'}</Text>
              <Text style={styles.profileReminderText}>Your submission is with Super Admin. Jobs will be enabled after approval.</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.secondaryText} />
          </TouchableOpacity>
        ) : isRegistrationDraft || isExpertiseRejected ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setCompletionModalVisible(true)}
            style={styles.profileReminder}
          >
            <View style={styles.profileReminderIcon}>
              <Ionicons name="person-add-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.profileReminderCopy}>
              <Text style={styles.profileReminderTitle}>{isExpertiseRejected ? 'Update your expertise' : 'Complete your profile'}</Text>
              <Text style={styles.profileReminderText}>
                {isExpertiseRejected
                  ? 'Your expertise needs changes before jobs can be matched.'
                  : allProfileSectionsComplete
                  ? 'Your details are ready. Review and submit them for approval.'
                  : `${profileCompletion.percentage}% complete · Finish the required sections to unlock partner jobs.`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.secondaryText} />
          </TouchableOpacity>
        ) : null}

        {error ? (
          <TouchableOpacity onPress={() => loadDashboard()} style={styles.errorCard} accessibilityRole="button">
            <Text style={styles.errorTitle}>Dashboard could not be refreshed</Text>
            <Text style={styles.errorText}>{error} Tap to try again.</Text>
          </TouchableOpacity>
        ) : null}

        {loading && !dashboard ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.primary} />
            <Text style={styles.loadingText}>Loading your workspace…</Text>
          </View>
        ) : (
          <>
            {notificationsError ? (
              <Text accessibilityRole="alert" style={styles.notificationLoadError}>
                Unread count could not be refreshed. Open notifications to try again.
              </Text>
            ) : null}

            {role === 'service_partner' ? (
              <View style={styles.activityTicker} accessibilityRole="text">
                <View style={styles.activityTickerIcon}>
                  <Ionicons
                    name={activityTickerIndex === 0 ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                    size={18}
                    color={activityTickerIndex === 0 ? theme.colors.success : theme.colors.warningDark}
                  />
                </View>
                <Text style={styles.activityTickerText} numberOfLines={1}>
                  {activityTickerIndex === 0
                    ? `Today, you completed ${completedJobsToday} ${completedJobsToday === 1 ? 'job' : 'jobs'}`
                    : `Today, you missed ${missedJobs} ${missedJobs === 1 ? 'job' : 'jobs'}`}
                </Text>
              </View>
            ) : null}
            <SectionHeader title={overviewTitle} subtitle={`${activeJobsCount} active ${activeJobsCount === 1 ? 'item' : 'items'}`} />
            <TouchableOpacity style={styles.overviewCard} onPress={role === 'supplier' ? openRecommendations : openMyWork} accessibilityRole="button">
              <View style={[styles.overviewIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name={overviewIcon} size={22} color={colors.primary} />
              </View>
              <View style={styles.overviewCopy}>
                <Text style={styles.overviewTitle}>
                  {currentJob
                    ? currentJob.title || currentJob.equipment || currentJob.referenceId
                    : role === 'supplier'
                      ? 'Manage products and stock'
                      : 'No work currently active'}
                </Text>
                <Text style={styles.overviewMeta}>
                  {currentJob
                    ? [currentJob.referenceId, currentJob.stage?.replaceAll('_', ' '), currentJob.status].filter(Boolean).join(' · ')
                    : role === 'supplier'
                      ? 'Open your catalog to update listings'
                      : 'Matched recommendations are shown below'}
                </Text>
              </View>
              <Text style={styles.overviewChevron}>›</Text>
            </TouchableOpacity>

            <SectionHeader
              title="Recommended for you"
              subtitle={role === 'supplier' ? 'Your role uses product listings' : `${recommendedJobs.length} matched to your approved expertise`}
              actionLabel={role === 'supplier' ? 'Open catalog' : recommendedJobs.length > 3 ? 'View all' : undefined}
              onAction={openRecommendations}
            />
            {isRegistrationDraft || isWaitingForApproval || !canReceiveJobs ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>
                  {isWaitingForApproval ? 'Your application is being reviewed' : 'Complete profile verification to receive jobs'}
                </Text>
                <Text style={styles.emptyCopy}>
                  {isWaitingForApproval
                    ? 'Your documents and expertise are waiting for Super Admin review.'
                    : 'Jobs and availability are enabled after your required profile details and approvals are complete.'}
                </Text>
              </View>
            ) : role === 'supplier' ? (
              <TouchableOpacity style={styles.emptyCard} onPress={openRecommendations} accessibilityRole="button">
                <Text style={styles.emptyTitle}>Recommendations come through your catalog</Text>
                <Text style={styles.emptyCopy}>Keep product categories, brands, price and stock updated to receive relevant orders.</Text>
              </TouchableOpacity>
            ) : recommendedJobs.length ? recommendedJobs.slice(0, 3).map((job: any) => (
              <TouchableOpacity key={String(job.id)} style={styles.workCard} onPress={() => openJob(job)} accessibilityRole="button">
                <View style={styles.workCardTop}>
                  <Text style={styles.workCardRef}>{job.referenceId || `JOB-${job.id}`}</Text>
                  <Text style={styles.workCardPay}>₹{Number(job.basePay || job.serviceCharge || 0).toLocaleString('en-IN')}</Text>
                </View>
                <Text style={styles.workCardTitle}>{job.title || job.equipment || 'Matched request'}</Text>
                <Text style={styles.workCardMeta}>{[job.category, job.brand, job.siteArea].filter(Boolean).join(' · ') || 'Details available in the request'}</Text>
              </TouchableOpacity>
            )) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No matched recommendations now</Text>
                <Text style={styles.emptyCopy}>Only work relevant to your approved role and specializations appears here.</Text>
              </View>
            )}

          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

interface CompletionTab {
  id: string;
  label: string;
  itemIds: string[];
  section: 'personal' | 'professional' | 'documents' | 'serviceArea' | null;
}

const ProfileCompletionModal: React.FC<{
  visible: boolean;
  tabs: CompletionTab[];
  activeTab: string;
  allItems: ProfileCompletionItem[];
  percentage: number;
  isUnderReview: boolean;
  reviewingExpertiseOnly: boolean;
  isFixed: boolean;
  isApprovedIncomplete: boolean;
  canEdit: boolean;
  allComplete: boolean;
  canSubmit: boolean;
  onClose: () => void;
  onRefreshApproval: () => void;
  approvalRefreshing: boolean;
  onSelectTab: (tab: string) => void;
  onEdit: () => void;
  onSubmit: () => void;
  registrationId: string;
  mobile: string;
  email: string;
  partnerRole: UserRole;
}> = ({
  visible,
  tabs,
  activeTab,
  allItems,
  percentage,
  isUnderReview,
  reviewingExpertiseOnly,
  isFixed,
  isApprovedIncomplete,
  canEdit,
  allComplete,
  canSubmit,
  onClose,
  onRefreshApproval,
  approvalRefreshing,
  onSelectTab,
  onEdit,
  onSubmit,
  registrationId,
  mobile,
  email,
  partnerRole,
}) => {
  const { colors } = useUserPreferences();
  const selectedTab = tabs.find((tab) => tab.id === activeTab) || tabs[0];
  const selectedItems = selectedTab
    ? allItems.filter((item) => selectedTab.itemIds.includes(item.id))
    : [];
  const selectedItemsComplete = selectedItems.every((item) => item.complete);
  const embeddedSection = selectedTab?.section || null;
  const embeddedExpertise = selectedTab?.id === 'expertise';
  const embeddedNavigation = {
    canGoBack: () => true,
    goBack: onClose,
    replace: () => onClose(),
    navigate: () => undefined,
  };
  const embeddedRoute = embeddedSection ? {
    params: {
      registrationId,
      mobile,
      email,
      partnerRole,
      initialSection: embeddedSection,
      resumeFromProfile: true,
    },
  } : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={isFixed ? () => undefined : onClose}>
      <View style={styles.profileModalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={isFixed ? undefined : onClose} />
        <View style={[styles.profileModalCard, { backgroundColor: colors.surface }]}>
          <View style={styles.profileModalHeader}>
            <View style={styles.profileModalHeading}>
              <Text style={[styles.profileModalTitle, { color: colors.text }]}>
                {isUnderReview ? 'Application under review' : 'Complete your profile'}
              </Text>
              <Text style={[styles.profileModalSubtitle, { color: colors.secondaryText }]}>
                {isUnderReview
                  ? reviewingExpertiseOnly
                    ? 'Your partner application is approved. Super Admin is reviewing your submitted expertise.'
                    : 'Your partner details and required documents are with Super Admin for approval.'
                  : isApprovedIncomplete
                    ? `${percentage}% complete · Finish the remaining sections to activate your full partner profile.`
                    : `${percentage}% complete · Finish these sections before submitting.`}
              </Text>
            </View>
            {!isUnderReview && !isFixed ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close profile completion" onPress={onClose} style={styles.profileModalClose}>
                <Ionicons name="close" size={20} color={colors.secondaryText} />
              </TouchableOpacity>
            ) : null}
          </View>
          {!isUnderReview ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.profileTabRow}>
              {tabs.map((tab) => {
                const tabComplete = allItems
                  .filter((item) => tab.itemIds.includes(item.id))
                  .every((item) => item.complete);
                const selected = tab.id === selectedTab?.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => onSelectTab(tab.id)}
                    style={[
                      styles.profileTab,
                      { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primaryLight : colors.background },
                    ]}
                  >
                    <Text style={[styles.profileTabText, { color: tabComplete ? theme.colors.successDark : selected ? colors.primary : colors.secondaryText }]}>
                      {tab.label}
                    </Text>
                    <Ionicons
                      name={tabComplete ? 'checkmark-circle' : 'ellipse-outline'}
                      size={16}
                      color={tabComplete ? theme.colors.success : selected ? colors.primary : colors.secondaryText}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}
          {!isUnderReview ? (
            <View style={styles.profileModalGauge}>
              <View style={[styles.profileModalGaugeFill, { width: `${percentage}%`, backgroundColor: colors.primary }]} />
            </View>
          ) : null}
          <View style={styles.profileModalBody}>
            {isUnderReview ? (
              <>
                <View style={[styles.profileReviewIcon, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="time-outline" size={28} color={colors.primary} />
                </View>
                <Text style={[styles.profileReviewTitle, { color: colors.text }]}>Please wait for approval</Text>
                <Text style={[styles.profileModalCopy, { color: colors.secondaryText }]}>
                  {reviewingExpertiseOnly
                    ? 'Your application is approved, but expertise must be approved separately before jobs are enabled.'
                    : 'Super Admin reviews your partner application and required documents. Online availability and job matching unlock after profile completion and approval of both your application and expertise.'}
                </Text>
                <Text style={[styles.profileModalCopy, { color: colors.secondaryText }]}>
                  Review usually takes 40 to 48 hours. Refresh this page to check for a decision.
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Refresh approval status"
                  disabled={approvalRefreshing}
                  onPress={onRefreshApproval}
                  style={[styles.profileModalPrimary, { backgroundColor: colors.primary, opacity: approvalRefreshing ? 0.7 : 1 }]}
                >
                  <Text style={styles.profileModalPrimaryText}>
                    {approvalRefreshing ? 'Checking approval…' : 'Refresh approval status'}
                  </Text>
                  <Ionicons name="refresh-outline" size={18} color={theme.colors.white} />
                </TouchableOpacity>
              </>
            ) : embeddedExpertise ? (
              <View style={styles.profileModalEmbedded}>
                <SpecializationsScreen embedded navigation={embeddedNavigation} />
              </View>
            ) : embeddedSection && embeddedRoute ? (
              <View style={styles.profileModalEmbedded}>
                <RegistrationFlowScreen
                  key={`${embeddedSection}-${registrationId}`}
                  route={embeddedRoute as any}
                  navigation={embeddedNavigation}
                  embedded
                />
              </View>
            ) : (
              <>
                {selectedItems.map((item) => (
                  <View key={item.id} style={[styles.profileCompletionRow, { borderBottomColor: colors.border }]}>
                    <Ionicons
                      name={item.complete ? 'checkmark-circle' : 'ellipse-outline'}
                      size={19}
                      color={item.complete ? theme.colors.success : colors.secondaryText}
                    />
                    <Text style={[styles.profileCompletionRowText, { color: item.complete ? theme.colors.successDark : colors.text }]}>
                      {item.title}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.profileModalCopy, { color: colors.secondaryText }]}>
                  Complete each tab. Your profile stays saved if you close this window; use the dashboard reminder to return.
                </Text>
              </>
            )}
          </View>
          {!isUnderReview && canEdit && !embeddedSection && !embeddedExpertise ? (
            <>
              {!selectedItemsComplete ? (
                <TouchableOpacity accessibilityRole="button" onPress={onEdit} style={[styles.profileModalPrimary, { backgroundColor: colors.primary }]}>
                  <Text style={styles.profileModalPrimaryText}>
                    {selectedTab?.id === 'expertise' ? 'Complete expertise' : 'Complete this section'}
                  </Text>
                  <Ionicons name="arrow-forward" size={18} color={theme.colors.white} />
                </TouchableOpacity>
              ) : null}
              {canSubmit && allComplete ? (
                <TouchableOpacity accessibilityRole="button" onPress={onSubmit} style={[styles.profileModalPrimary, { backgroundColor: colors.primary }]}>
                  <Text style={styles.profileModalPrimaryText}>Review and submit application</Text>
                  <Ionicons name="arrow-forward" size={18} color={theme.colors.white} />
                </TouchableOpacity>
              ) : null}
            </>
          ) : null}
          {!isUnderReview && !isFixed ? (
            <TouchableOpacity accessibilityRole="button" onPress={onClose} style={styles.profileModalSecondary}>
              <Text style={[styles.profileModalSecondaryText, { color: colors.secondaryText }]}>I’ll finish this later</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const build_styles = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primaryBackground },
  scroll: { flex: 1 },
  content: { paddingBottom: 112 },
  hero: {
    backgroundColor: theme.colors.primaryDark,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.md,
    borderBottomLeftRadius: theme.borderRadius.lg,
    borderBottomRightRadius: theme.borderRadius.lg,
    borderBottomWidth: 3,
    borderBottomColor: theme.colors.accent,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroCopy: { flex: 1, marginRight: theme.spacing.md },
  greeting: { color: theme.colors.onBrandSoft, fontSize: 12 },
  partnerName: { color: theme.colors.white, fontSize: 20, fontWeight: '800', marginTop: 1 },
  roleLabel: { color: theme.colors.onBrandSoft, fontSize: 11, marginTop: 2 },
  roleSwitchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: theme.spacing.sm },
  roleChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.onBrandSoft, backgroundColor: 'rgba(255,255,255,0.12)' },
  roleChipActive: { backgroundColor: theme.colors.white },
  roleChipText: { color: theme.colors.white, fontSize: 11.5, fontWeight: '700' },
  roleChipTextActive: { color: theme.colors.primaryDark },
  previewNotice: { marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, padding: theme.spacing.md, backgroundColor: theme.colors.warningLight, borderRadius: theme.borderRadius.md },
  previewTitle: { color: theme.colors.warningDark, fontSize: 12, fontWeight: '700' },
  previewText: { color: theme.colors.warningDark, fontSize: 11, lineHeight: 16, marginTop: 3 },
  profileReminder: { marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, padding: theme.spacing.md, borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: theme.colors.warning, backgroundColor: theme.colors.warningLight, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  profileReminderIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.surface },
  profileReminderCopy: { flex: 1 },
  profileReminderTitle: { color: theme.colors.mainText, fontSize: 13, fontWeight: '800' },
  profileReminderText: { color: theme.colors.secondaryText, fontSize: 11, lineHeight: 16, marginTop: 2 },
  profileLoadError: { marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, padding: theme.spacing.md, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.errorLight },
  profileLoadErrorTitle: { color: theme.colors.errorDark, fontSize: 12, fontWeight: '800' },
  profileLoadErrorText: { color: theme.colors.errorDark, fontSize: 11, lineHeight: 16, marginTop: 3 },
  profileLoadRetry: { alignSelf: 'flex-start', marginTop: 7, minHeight: 32, justifyContent: 'center' },
  profileLoadRetryText: { color: theme.colors.errorDark, fontSize: 12, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  notificationButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  themeModeGroup: { flexDirection: 'row', alignItems: 'center', padding: 2, borderRadius: 13, borderWidth: 1, borderColor: 'rgba(255,255,255,0.42)', backgroundColor: 'rgba(255,255,255,0.12)' },
  themeModeButton: { width: 29, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  themeModeButtonSelected: { backgroundColor: '#FFFFFF' },
  notificationBadge: {
    position: 'absolute',
    right: 0,
    top: 0,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 3,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.error,
    borderWidth: 1,
    borderColor: theme.colors.primaryDark,
  },
  notificationBadgeText: { color: theme.colors.white, fontSize: 9, lineHeight: 12, fontWeight: '700' },
  availability: {
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  availabilityErrorCard: {
    marginTop: theme.spacing.xs,
    padding: theme.spacing.sm,
    backgroundColor: theme.colors.errorLight,
    borderRadius: theme.borderRadius.md,
  },
  availabilityErrorText: { color: theme.colors.errorDark, fontSize: 11, lineHeight: 16 },
  availabilityRetryButton: { alignSelf: 'flex-start', marginTop: 6, minHeight: 32, justifyContent: 'center' },
  availabilityRetryText: { color: theme.colors.errorDark, fontSize: 12, fontWeight: '700' },
  availabilityCopy: { flex: 1 },
  availabilityTitle: { color: theme.colors.mainText, fontSize: 13, fontWeight: '700' },
  availabilitySubtitle: { color: theme.colors.secondaryText, fontSize: 10, lineHeight: 13, marginTop: 1 },
  availabilityToggleButton: { minWidth: 74, flexShrink: 0, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  toggleTrack: { width: 48, height: 28, borderRadius: 14, borderWidth: 1.5, justifyContent: 'center' },
  toggleTrackOn: { backgroundColor: theme.colors.success, borderColor: theme.colors.success },
  toggleTrackOff: { backgroundColor: theme.colors.surfaceVariant, borderColor: theme.colors.borderStrong },
  toggleThumb: { position: 'absolute', width: 20, height: 20, borderRadius: 10, top: 2.5, backgroundColor: theme.colors.white, ...theme.elevation.low },
  toggleThumbOn: { right: 3 },
  toggleThumbOff: { left: 3 },
  toggleLabel: { fontSize: 10.5, fontWeight: '800', marginTop: 4 },
  toggleLabelOn: { color: theme.colors.successDark },
  toggleLabelOff: { color: theme.colors.secondaryText },
  activityTicker: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.sm,
    minHeight: 44,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
  },
  activityTickerIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  activityTickerText: {
    flex: 1,
    color: theme.colors.brandInk,
    fontSize: 12,
    fontWeight: '800',
  },
  overviewCard: { marginHorizontal: theme.spacing.lg, padding: theme.spacing.md, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.lg },
  overviewIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: theme.spacing.md },
  overviewCopy: { flex: 1 },
  overviewTitle: { color: theme.colors.mainText, fontSize: 15, fontWeight: '800' },
  overviewMeta: { color: theme.colors.secondaryText, fontSize: 11, lineHeight: 16, marginTop: 3, textTransform: 'capitalize' },
  overviewChevron: { color: theme.colors.secondaryText, fontSize: 24, marginLeft: 8 },
  workCard: { marginHorizontal: theme.spacing.lg, marginBottom: theme.spacing.sm, padding: theme.spacing.md, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.lg },
  workCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 },
  workCardRef: { color: theme.colors.secondaryText, fontSize: 10, fontWeight: '700' },
  workCardPay: { color: theme.colors.successDark, fontSize: 13, fontWeight: '800' },
  workCardTitle: { color: theme.colors.mainText, fontSize: 14, fontWeight: '800' },
  workCardMeta: { color: theme.colors.secondaryText, fontSize: 11, lineHeight: 16, marginTop: 4 },
  currentJobCard: { marginHorizontal: theme.spacing.lg, marginBottom: theme.spacing.sm, padding: theme.spacing.md, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.primary, borderLeftWidth: 4, borderRadius: theme.borderRadius.lg },
  currentJobEyebrow: { color: theme.colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  currentJobTitle: { color: theme.colors.mainText, fontSize: 16, fontWeight: '800', marginTop: 5 },
  currentJobMeta: { color: theme.colors.secondaryText, fontSize: 12, lineHeight: 18, marginTop: 5 },
  notificationLoadError: { color: theme.colors.errorDark, fontSize: 11, marginHorizontal: theme.spacing.lg, marginBottom: theme.spacing.sm },
  errorCard: { margin: theme.spacing.md, padding: theme.spacing.md, backgroundColor: theme.colors.errorLight, borderRadius: theme.borderRadius.md },
  errorTitle: { color: theme.colors.errorDark, fontSize: 13, fontWeight: '700' },
  errorText: { color: theme.colors.errorDark, fontSize: 12, marginTop: 4 },
  loading: { paddingVertical: theme.spacing.xl, alignItems: 'center' },
  loadingText: { color: theme.colors.secondaryText, fontSize: 13, marginTop: theme.spacing.sm },
  emptyCard: { marginHorizontal: theme.spacing.lg, padding: theme.spacing.md, backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.md },
  emptyTitle: { color: theme.colors.mainText, fontSize: 14, fontWeight: '700' },
  emptyCopy: { color: theme.colors.secondaryText, fontSize: 13, lineHeight: 19, marginTop: 4 },
  profileModalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: theme.spacing.md },
  profileModalCard: { width: '100%', maxWidth: 520, alignSelf: 'center', borderRadius: theme.borderRadius.lg, padding: theme.spacing.md, maxHeight: '86%', flex: 1, ...theme.elevation.high },
  profileModalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm },
  profileModalHeading: { flex: 1 },
  profileModalTitle: { fontSize: 18, fontWeight: '800' },
  profileModalSubtitle: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  profileModalClose: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  profileTabRow: { gap: 7, paddingVertical: theme.spacing.md },
  profileTab: { minHeight: 38, borderWidth: 1, borderRadius: 18, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 5 },
  profileTabText: { fontSize: 11, fontWeight: '700' },
  profileModalGauge: { height: 8, borderRadius: 999, backgroundColor: theme.colors.border, overflow: 'hidden', marginTop: theme.spacing.sm },
  profileModalGaugeFill: { height: '100%', borderRadius: 999 },
  profileModalBody: { paddingVertical: theme.spacing.sm },
  profileModalEmbedded: { flex: 1, minHeight: 420, overflow: 'hidden', borderRadius: theme.borderRadius.md },
  profileCompletionRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: 1 },
  profileCompletionRowText: { fontSize: 12, fontWeight: '700' },
  profileModalCopy: { fontSize: 12, lineHeight: 18, marginTop: theme.spacing.sm },
  profileReviewIcon: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: theme.spacing.sm },
  profileReviewTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center', marginTop: theme.spacing.sm },
  profileModalPrimary: { minHeight: 44, borderRadius: theme.borderRadius.md, paddingHorizontal: theme.spacing.md, marginTop: theme.spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  profileModalPrimaryText: { color: theme.colors.white, fontSize: 13, fontWeight: '800' },
  profileModalSecondary: { alignItems: 'center', justifyContent: 'center', minHeight: 40, marginTop: 3 },
  profileModalSecondaryText: { fontSize: 12, fontWeight: '700' },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });
