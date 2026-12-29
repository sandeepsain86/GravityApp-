import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { customerApi, dashboardApi, notificationApi } from '../../../api/resources';
import { Banner } from '../../../components/Banner';

import { Glyph } from '../../../components/Glyph';
import { Screen } from '../../../components/Screen';
import { SkeletonDashboard } from '../../../components/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { OfflineBanner } from '../../../components/ui/OfflineBanner';
import { Avatar } from '../../../components/ui/Avatar';
import { useCatalog } from '../../../flows/useCatalog';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../theme/ThemeContext';
import { MiniCard } from '../../../components/ui/MiniCard';
import { SectionHeader } from '../../../components/ui/SectionHeader';
import { getErrorMessage } from '../../../utils/errors';
import { avatarUri } from '../../../utils/avatar';
import { config } from '../../../config/env';
import { buildLiveTrackMapHtml } from '../../../utils/googleMapsHtml';
import { labelStatus } from '../../../flows/customerFlow';



function greetingLabel() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function firstNameOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[0] : '';
}

export function DashboardScreen() {
  const navigation = useNavigation();
  const { user, refreshAccount } = useAuth();
  const { colors, type, radius, space, scheme, setScheme } = useTheme();
  const { width } = useWindowDimensions();
  const compactHeader = width <= 360;
  const tabletLayout = width >= 600;
  useCatalog('account_role');
  const [snapshot, setSnapshot] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [emergencyLive, setEmergencyLive] = useState(null);
  const emergencyCardHeight = useRef(new Animated.Value(102)).current;
  const emergencyPulse = useRef(new Animated.Value(0)).current;


  const load = useCallback(async () => {
    setError('');
    try {
      const [board] = await Promise.all([
        dashboardApi.get(),
        refreshAccount().catch(() => null),
      ]);
      setSnapshot(board);
      // Bell badge ke liye unread count alag se — fail ho to badge bas 0 rahega.
      try {
        const inbox = await notificationApi.list();
        const items = (inbox && inbox.notifications) || [];
        setUnreadCount(items.filter((item) => !item.isRead).length);
      } catch (_notifError) {
        setUnreadCount(0);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshAccount]);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  const retry = () => {
    if (snapshot) setRefreshing(true);
    else setLoading(true);
    load();
  };

  const operations = (snapshot && snapshot.operations) || null;
  const activeLiveJob = operations && operations.liveJob;
  const activeLiveJobRecord = activeLiveJob
    ? activeLiveJob.job || (activeLiveJob.jobId
      ? (operations.jobs || []).find((item) => String(item.id) === String(activeLiveJob.jobId))
      : null)
    : null;
  const activeLiveJobDetails = activeLiveJob
    ? [
      activeLiveJobRecord && activeLiveJobRecord.title,
      activeLiveJob.etaMinutes ? `ETA ${activeLiveJob.etaMinutes} min` : '',
      activeLiveJobRecord && activeLiveJobRecord.location || activeLiveJob.location,
    ].filter(Boolean).join(' · ')
    : '';
  const emergencyRequest = operations && operations.emergencyRequest;
  const latestAmcRequest = operations && operations.amc && operations.amc.latestRequest;
  const showEmergencyRequest = Boolean(
    emergencyRequest
    && !['cancelled', 'completed', 'closed'].includes(emergencyRequest.status),
  );
  const emergencyAccepted = Boolean(
    showEmergencyRequest
    && emergencyRequest.marketplacePartnerAssigned
    && ['accepted', 'in_progress'].includes(emergencyRequest.marketplaceJobStatus),
  );
  const emergencyPartnerName = emergencyRequest && emergencyRequest.assignedEngineerName
    ? emergencyRequest.assignedEngineerName
    : 'Emergency specialist';
  const emergencyRequestId = emergencyRequest ? emergencyRequest.id : null;
  const emergencyMapLocation = emergencyLive && emergencyLive.available
    ? emergencyLive.location
    : null;
  const emergencyDestination = useMemo(() => (
    emergencyLive && emergencyLive.available
      ? emergencyLive.site
      : (showEmergencyRequest && emergencyRequest.siteLatitude != null && emergencyRequest.siteLongitude != null
        ? { latitude: Number(emergencyRequest.siteLatitude), longitude: Number(emergencyRequest.siteLongitude) }
        : null)
  ), [emergencyLive, emergencyRequest, showEmergencyRequest]);
  const emergencyMapHtml = useMemo(() => buildLiveTrackMapHtml({
    apiKey: config.googleMapsApiKey,
    mapId: config.googleMapsMapId,
    origin: emergencyMapLocation,
    destination: emergencyDestination,
    fallbackCenter: emergencyDestination || emergencyMapLocation,
    label: emergencyRequest ? emergencyRequest.requestTitle || 'Emergency request' : 'Emergency request',
    stale: Boolean(emergencyLive && emergencyLive.stale),
    askRoutes: Boolean(emergencyMapLocation && emergencyDestination),
  }), [emergencyDestination, emergencyLive, emergencyMapLocation, emergencyRequest]);

  useEffect(() => {
    if (!showEmergencyRequest || !emergencyRequestId) return undefined;
    let active = true;
    const loadLive = async () => {
      try {
        const response = await customerApi.serviceLiveLocation(emergencyRequestId);
        if (active) setEmergencyLive(response);
      } catch (_locationError) {
        if (active) setEmergencyLive(null);
      }
    };
    loadLive();
    const timer = setInterval(loadLive, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [emergencyRequestId, showEmergencyRequest]);

  useEffect(() => {
    const targetHeight = emergencyAccepted && emergencyMapLocation ? 306 : 102;
    Animated.timing(emergencyCardHeight, {
      toValue: targetHeight,
      duration: 420,
      useNativeDriver: false,
    }).start();
  }, [emergencyAccepted, emergencyCardHeight, emergencyMapLocation]);

  useEffect(() => {
    if (!emergencyAccepted) {
      emergencyPulse.stopAnimation();
      emergencyPulse.setValue(0);
      return undefined;
    }
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(emergencyPulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(emergencyPulse, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [emergencyAccepted, emergencyPulse]);


  const openJobs = (initialTab = 'active') => navigation.navigate('Jobs', {
    screen: 'JobsList',
    params: { initialTab },
  });
  const openEmergencyTracking = () => {
    if (!emergencyRequest) return;
    navigation.navigate('EmergencyTracking', {
      requestId: emergencyRequest.id,
      jobId: `qs:${emergencyRequest.id}`,
      job: {
        id: `qs:${emergencyRequest.id}`,
        code: emergencyRequest.requestNumber,
        title: emergencyRequest.requestTitle || 'Emergency Service',
        status: emergencyRequest.status,
        statusLabel: emergencyRequest.statusLabel,
        trackingAvailable: emergencyAccepted,
        engineerName: emergencyRequest.assignedEngineerName || '',
        location: emergencyRequest.siteAddress || emergencyRequest.siteName || '',
      },
      location: emergencyRequest.siteAddress || emergencyRequest.siteName || '',
      issue: emergencyRequest.requestTitle || 'Emergency request',
    });
  };
  const openLiveJob = () => {
    const liveJob = operations && operations.liveJob;
    const job = liveJob
      ? liveJob.job || (liveJob.jobId
        ? (operations.jobs || []).find((item) => String(item.id) === String(liveJob.jobId))
        : null)
      : null;
    if (!job) {
      openJobs('active');
      return;
    }
    navigation.navigate('Jobs', {
      screen: 'JobTracking',
      params: {
        jobId: job.id,
        job: {
          ...job,
          etaMinutes: job.etaMinutes || liveJob.etaMinutes,
          location: job.location || liveJob.location || '',
        },
      },
    });
  };

  return (
    <View style={styles.screenRoot}>
    <Screen
      header={(
        <View
          style={[
            styles.dashboardHeader,
            {
              backgroundColor: colors.primary,
              paddingHorizontal: space.screen,
            },
          ]}
        >
          <View pointerEvents="none" style={styles.headerDecoration}>
            <View style={styles.headerGlowLarge} />
            <View style={styles.headerGlowSmall} />
            <View style={styles.headerGlowRing} />
          </View>
          <View style={styles.headerTitle}>
            <Text
              style={[styles.headerHeading, { color: colors.onAccent }]}
              accessibilityRole="header"
            >
              {user && firstNameOf(user.fullName || user.name)
                ? `${greetingLabel()}, ${firstNameOf(user.fullName || user.name)}`
                : `${greetingLabel()}, Welcome`}
            </Text>
            <Text style={[styles.headerSubheading, { color: colors.onAccent }]}>
              Your operations at a glance
            </Text>
          </View>
          <View style={[styles.headerActions, compactHeader && { gap: 5 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
              onPress={() => navigation.navigate('Notifications')}
              style={({ pressed }) => [
                styles.notificationButton,
                pressed && styles.headerActionPressed,
              ]}
            >
              <Glyph name="notifications-outline" color={colors.onAccent} size={16} />
              {unreadCount ? (
                <View style={[
                  styles.notificationBadge,
                  { backgroundColor: colors.danger, borderColor: colors.background },
                ]}>
                  <Text style={[styles.notificationBadgeText, { color: colors.onDanger }]}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            {!compactHeader ? (
              <View style={[styles.themeModeGroup, { borderColor: 'rgba(255,255,255,0.38)' }]}>
              {[
              { mode: 'light', glyph: 'sun', label: 'Light theme' },
              { mode: 'dark', glyph: 'moon', label: 'Dark theme' },
              ].map(({ mode, glyph, label }) => {
              const selected = scheme === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => setScheme(mode)}
                  style={({ pressed }) => [
                    styles.themeModeButton,
                    selected && { backgroundColor: '#FFFFFF' },
                    pressed && styles.headerActionPressed,
                  ]}
                >
                  <Glyph name={glyph} color={selected ? colors.primary : colors.onAccent} size={16} />
                </Pressable>
              );
              })}
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={user ? `Profile: ${user.fullName || user.name || 'Account'}` : 'Profile'}
              onPress={() => navigation.navigate('ProfileSettings')}
              style={({ pressed }) => [
                styles.profileButton,
                pressed && styles.headerActionPressed,
              ]}
            >
              <Avatar
                name={user && (user.fullName || user.name)}
                uri={avatarUri(user && user.avatarUrl)}
                size={34}
              />
              <View style={[styles.profileStatus, { backgroundColor: colors.accent }]} />
            </Pressable>
          </View>
        </View>
      )}
      headerScroll
      headerRevealAtTopOnly
      headerColor={colors.primary}
      onRefresh={retry}
      refreshing={refreshing}
      statusBarStyle={scheme === 'dark' ? 'light-content' : 'dark-content'}
      contentGap={space.section}
    >
      {error && snapshot ? <Banner message={error} tone="warning" /> : null}
      {snapshot && snapshot.__offline ? (
        <OfflineBanner onRetry={retry} />
      ) : null}
      {loading && !snapshot ? <SkeletonDashboard /> : null}
      {error && !snapshot ? (
        <ErrorState
          title="Something went wrong"
          message={error || 'We could not load the dashboard.'}
          onRetry={retry}
        />
      ) : null}

      {operations ? (
        <>
          {latestAmcRequest ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`AMC request ${latestAmcRequest.requestNumber || ''}, ${labelStatus(latestAmcRequest.status)}`}
              onPress={() => navigation.navigate('Amc', { screen: 'AmcList' })}
              style={[
                styles.amcStatusCard,
                { backgroundColor: colors.amcSurface, borderColor: colors.amc, borderRadius: radius.card },
              ]}
            >
              <View style={[styles.amcStatusIcon, { backgroundColor: colors.amc, borderRadius: radius.pill }]}>
                <Glyph name="cover" color={colors.onAccent} size={19} />
              </View>
              <View style={styles.flex}>
                <Text style={[type.label, { color: colors.amc }]}>AMC REQUEST</Text>
                <Text style={[type.heading, styles.amcStatusTitle, { color: colors.text }]} numberOfLines={1}>
                  {latestAmcRequest.requestNumber || 'New AMC request'}
                </Text>
                <Text style={[type.small, { color: colors.textSecondary }]} numberOfLines={1}>
                  {latestAmcRequest.serviceRequirement || 'Coverage request'} · {labelStatus(latestAmcRequest.status)}
                </Text>
              </View>
              <Glyph name="chevron" color={colors.amc} size={17} />
            </Pressable>
          ) : null}
          {showEmergencyRequest ? (
            <Animated.View
              style={[
                styles.emergencyStatusCard,
                {
                  height: emergencyCardHeight,
                  backgroundColor: emergencyAccepted ? colors.successSurface : colors.dangerSurface,
                  borderColor: emergencyAccepted ? colors.success : colors.danger,
                  borderRadius: radius.card,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={emergencyAccepted
                  ? `${emergencyPartnerName} accepted your emergency request`
                  : 'Emergency request waiting for a specialist'}
                onPress={openEmergencyTracking}
                style={styles.emergencyStatusHeader}
              >
                <Animated.View
                  style={[
                    styles.emergencyStatusIcon,
                    {
                      backgroundColor: emergencyAccepted ? colors.success : colors.danger,
                      borderRadius: radius.pill,
                      transform: [{
                        scale: emergencyPulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [1, 1.08],
                        }),
                      }],
                    },
                  ]}
                >
                  <Glyph
                    name={emergencyAccepted ? 'check' : 'bolt'}
                    color={emergencyAccepted ? colors.onAccent : colors.onDanger}
                    size={18}
                  />
                </Animated.View>
                <View style={styles.flex}>
                  <Text style={[type.label, { color: emergencyAccepted ? colors.success : colors.danger }]}>
                    {emergencyAccepted ? 'SPECIALIST ACCEPTED' : 'FINDING SPECIALIST'}
                  </Text>
                  <Text style={[type.heading, styles.emergencyStatusTitle, { color: colors.text }]} numberOfLines={1}>
                    {emergencyAccepted ? emergencyPartnerName : 'Your emergency request is active'}
                  </Text>
                  <Text style={[type.small, { color: colors.textSecondary }]} numberOfLines={1}>
                    {emergencyAccepted
                      ? emergencyRequest.requestNumber ? `Request ${emergencyRequest.requestNumber}` : 'Partner is on the way'
                      : 'Waiting for the nearest partner to accept'}
                  </Text>
                </View>
                <Glyph name="chevron" color={emergencyAccepted ? colors.success : colors.danger} size={17} />
              </Pressable>

              {emergencyAccepted && emergencyMapLocation && config.googleMapsApiKey && config.googleMapsMapId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open live emergency map"
                  onPress={openEmergencyTracking}
                  style={[styles.emergencyMapWrap, { borderRadius: radius.md }]}
                >
                  <WebView
                    source={{ html: emergencyMapHtml }}
                    originWhitelist={['*']}
                    javaScriptEnabled
                    domStorageEnabled
                    scrollEnabled={false}
                    nestedScrollEnabled={false}
                    style={styles.emergencyMap}
                  />
                  <View style={[styles.emergencyLiveBadge, { backgroundColor: colors.success, borderRadius: radius.pill }]}>
                    <View style={[styles.emergencyLiveDot, { backgroundColor: colors.surface }]} />
                    <Text style={[type.small, { color: colors.onAccent, fontWeight: '800' }]}>LIVE</Text>
                  </View>
                </Pressable>
              ) : null}
            </Animated.View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('Emergency')}
            style={[styles.emergencyStrip, { backgroundColor: colors.danger, borderRadius: radius.md }]}
          >
            <Glyph name="bolt" color={colors.onDanger} size={22} />
            <View style={styles.flex}>
              <Text style={[type.heading, { color: colors.onDanger }]}>Emergency Service</Text>
              <Text style={[type.small, { color: colors.onDanger }]}>Machine down? Request emergency service</Text>
            </View>
            <Glyph name="chevron" color={colors.onDanger} size={18} />
          </Pressable>

          {operations.recommendation ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={operations.recommendation.title}
              onPress={() => navigation.navigate('RepairCenter', {
                screen: 'RepairRecommendation',
                params: { recommendation: operations.recommendation },
              })}
              style={[styles.recommendedStrip, { backgroundColor: colors.warningSurface, borderColor: colors.warning, borderRadius: radius.pill }]}
            >
              <Glyph name="wrench" color={colors.warning} size={17} />
              <View style={styles.flex}>
                <Text style={[type.small, styles.recommendedText, { color: colors.warning }]}>
                  {operations.recommendation.title}
                </Text>
                {operations.recommendation.actorName ? (
                  <Text style={[type.small, { color: colors.warning }]}>
                    {operations.recommendation.actorName}
                  </Text>
                ) : null}
              </View>
              <Glyph name="chevron" color={colors.warning} size={15} />
            </Pressable>
          ) : null}

          {operations.liveJob ? (
            <View style={styles.alertStack}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={[operations.liveJob.title, activeLiveJobDetails].filter(Boolean).join('. ')}
                onPress={openLiveJob}
                style={[styles.alertStrip, { backgroundColor: colors.tealLight, borderRadius: radius.card }]}
              >
                <Glyph name="pin" color={colors.teal} size={18} />
                <View style={styles.flex}>
                  <Text style={type.heading}>{operations.liveJob.title}</Text>
                  <Text style={type.small}>
                    {activeLiveJobDetails || 'Tap to view live job location'}
                  </Text>
                </View>
                <Glyph name="chevron" color={colors.teal} size={16} />
              </Pressable>
            </View>
          ) : null}



          <View style={styles.actionsSection}>
            <SectionHeader title="Quick Actions" />
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('QuickServices', { screen: 'ServiceCategory' })}
              style={[styles.quickServiceCard, { backgroundColor: colors.primaryLight, borderColor: colors.primary, borderRadius: radius.card }]}
            >
              <View style={[styles.protectIcon, { backgroundColor: colors.primary, borderRadius: radius.md }]}>
                <Glyph name="pin" color={colors.onAccent} size={28} />
              </View>
              <View style={styles.protectCopy}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Quick Services</Text>
                <Text style={[styles.cardCaption, { color: colors.textSecondary }]}>
                  Book a service and view request updates
                </Text>
                <View style={styles.bookNow}>
                  <Text style={[type.label, { color: colors.primary }]}>Book now</Text>
                  <Glyph name="chevron" color={colors.primary} size={14} />
                </View>
              </View>
              <Glyph name="chevron" color={colors.primary} size={18} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Request AMC coverage"
              onPress={() => navigation.navigate('Amc', {
                screen: 'AmcRequest',
                params: { newRequest: true },
              })}
              style={[styles.protectCard, { backgroundColor: colors.primary, borderRadius: radius.card }]}
            >
              <View style={[styles.recommendBadge, { backgroundColor: colors.surface, borderRadius: radius.pill }]}>
                <Text style={[styles.badgeText, { color: colors.primary }]}>AMC COVERAGE</Text>
              </View>
              <View style={[styles.protectIcon, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
                <Glyph name="plant" color={colors.primary} size={28} />
              </View>
              <View style={styles.protectCopy}>
                <Text style={[styles.cardTitle, { color: colors.textOnPrimary }]}>AMC coverage for your plant</Text>
                <Text style={[styles.cardCaption, { color: colors.textOnPrimary }]}>
                  Request an AMC quote tailored to your equipment and coverage needs.
                </Text>
                <View style={styles.protectBenefits}>
                  <Text style={[styles.benefitBadge, { color: colors.textOnPrimary }]}>✓ Quote on request</Text>
                  <Text style={[styles.benefitBadge, { color: colors.textOnPrimary }]}>✓ Coverage options</Text>
                </View>
              </View>
              <Glyph name="chevron" color={colors.textOnPrimary} size={18} />
            </Pressable>

            <View style={[styles.actionCardRow, tabletLayout && styles.tabletActionCardRow]}>
              <MiniCard
                style={[styles.actionCell, styles.complianceCell]}
                glyph="document"
                tone="cert"
                title="Compliance"
                subtitle="Compliance records"
                onPress={() => navigation.navigate('Compliance')}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Expert')}
              style={[styles.promoCard, { backgroundColor: colors.primaryLight, borderColor: colors.primary, borderRadius: radius.card }]}
            >
              <View style={[styles.promoIcon, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
                <Glyph name="call" color={colors.primary} size={26} />
              </View>
              <View style={styles.promoCopy}>
                <View style={styles.promoTitleRow}>
                  <Text style={[styles.cardTitle, { color: colors.primary }]}>Talk to Expert</Text>
                  <View style={[styles.badgePill, { backgroundColor: colors.primary }]}>
                    <Text style={[styles.badgeText, { color: colors.onAccent }]}>FREE</Text>
                  </View>
                </View>
                <Text style={[styles.cardCaption, { color: colors.textSecondary }]}>
                  Not sure what to book? Our automation expert will guide you — completely free
                </Text>
                <Text style={[type.small, { color: colors.primary }]}>✓ Free consultation   ✓ No obligation</Text>
              </View>
              <Glyph name="chevron" color={colors.primary} size={17} />
            </Pressable>
          </View>



        </>
      ) : null}
    </Screen>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="AI Assistance. Ask Gravity Hub AI"
      onPress={() => navigation.navigate('HelpSupport')}
      style={({ pressed }) => [
        styles.aiAssistButton,
        {
          backgroundColor: 'transparent',
          borderColor: 'transparent',
          borderRadius: 999,
          shadowColor: 'transparent',
          width: 44,
          height: 44,
        },
        pressed && styles.aiAssistPressed,
      ]}
    >
      <View style={styles.aiAssistIcon}>
        <Glyph name="spark" color="#7C3AED" size={15} />
      </View>
    </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  themeModeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 2,
    borderWidth: 1,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  themeModeButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  dashboardHeader: {
    minHeight: 68,
    paddingTop: 9,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#472015',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 9,
  },
  headerDecoration: {
    ...StyleSheet.absoluteFillObject,
  },
  headerGlowLarge: {
    position: 'absolute',
    width: 188,
    height: 188,
    borderRadius: 94,
    right: -34,
    top: -124,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerGlowSmall: {
    position: 'absolute',
    width: 106,
    height: 106,
    borderRadius: 53,
    right: 104,
    bottom: -84,
    backgroundColor: 'rgba(128,35,20,0.10)',
  },
  headerGlowRing: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.13)',
    right: 58,
    bottom: -101,
  },
  headerTitle: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  headerHeading: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.55,
  },
  headerSubheading: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    opacity: 0.88,
  },
  notificationButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    backgroundColor: 'rgba(255,255,255,0.17)',
  },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationBadgeText: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '800',
  },
  profileButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.78)',
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  profileStatus: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  headerActionPressed: {
    opacity: 0.84,
    transform: [{ scale: 0.96 }],
  },
  aiAssistButton: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
    elevation: 0,
    backgroundColor: 'transparent',
    shadowColor: 'transparent',
  },
  aiAssistIcon: {
    width: 25,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 13,
    borderColor: '#60A5FA',
    backgroundColor: 'rgba(96,165,250,0.18)',
  },
  aiAssistPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  locationRow: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  locationPin: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertStack: {
    gap: 8,
  },
  alertStrip: {
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  locationText: {
    flex: 1,
  },
  emergencyStrip: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  amcStatusCard: {
    minHeight: 102,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
  },
  amcStatusIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amcStatusTitle: {
    marginTop: 1,
  },
  emergencyStatusCard: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  emergencyStatusHeader: {
    minHeight: 102,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emergencyStatusIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emergencyStatusTitle: {
    marginTop: 1,
  },
  emergencyMapWrap: {
    height: 184,
    marginHorizontal: 10,
    marginBottom: 10,
    overflow: 'hidden',
  },
  emergencyMap: {
    flex: 1,
  },
  emergencyLiveBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    height: 28,
    paddingHorizontal: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emergencyLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  recommendedStrip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
  },
  recommendedText: {
    flex: 1,
    fontWeight: '700',
  },
  actionsSection: {
    gap: 10,
  },
  quickServiceCard: {
    minHeight: 102,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  cardTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  cardCaption: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '400',
    opacity: 0.7,
  },
  liveBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  badgePill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 99,
  },
  protectCard: {
    minHeight: 102,
    padding: 12,
    paddingTop: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  cardTitleSection: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  bookNow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 1,
  },
  recommendBadge: {
    position: 'absolute',
    top: 8,
    right: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  protectIcon: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  protectCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  protectBenefits: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  benefitBadge: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
  },
  promoCard: {
    minHeight: 102,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
  },
  promoIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoCopy: {
    flex: 1,
    gap: 4,
  },
  promoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionCardRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabletActionCardRow: {
    gap: 12,
  },
  actionCell: {
    minWidth: 0,
    flexBasis: 0,
    minHeight: 96,
  },
  complianceCell: {
    flex: 1,
    flexBasis: '100%',
  },
  jobsSection: {
    gap: 10,
  },
});
