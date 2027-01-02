import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Animated, PanResponder, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from './AuthProvider';
import { useUserPreferences } from './UserPreferencesProvider';
import { apiService } from '../services/api';
import { acceptOpenJob, canAcceptJob, unseenOpenJobs } from '../screens/marketplace/jobFeed';

const SEEN_JOB_IDS_KEY = '@energyhub/newJobPopupSeenIds';
const POPUP_SECONDS = 10;

export interface PopupJob {
  id: number | string;
  referenceId?: string;
  title?: string;
  equipment?: string;
  description?: string;
  jobType?: string;
  urgency?: string;
  status?: string;
  offerState?: 'available' | 'unavailable';
  offerExpiresAt?: string | null;
  siteArea?: string;
  siteAddress?: string;
  basePay?: number;
  serviceCharge?: number;
  distanceKm?: number;
  estimatedDriveMinutes?: number;
  createdAt?: string;
  scheduledAt?: string;
}

interface PopupContextValue {
  setNavigationRef: (ref: any) => void;
}

const PopupContext = createContext<PopupContextValue | null>(null);

export const useNewJobPopup = () => useContext(PopupContext);

export const NewJobPopupProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user, previewRole } = useAuth();
  const activeRole = previewRole || user?.role;
  const navigationRef = useRef<any>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const [seenLoaded, setSeenLoaded] = useState(false);
  const queueRef = useRef<PopupJob[]>([]);
  const [queue, setQueue] = useState<PopupJob[]>([]);
  const [current, setCurrent] = useState<PopupJob | null>(null);

  const setNavigationRef = useCallback((ref: any) => {
    navigationRef.current = ref;
  }, []);

  const persistSeen = useCallback(async (nextSeen: Set<string>) => {
    try {
      const values = Array.from(nextSeen).slice(-500);
      await AsyncStorage.setItem(SEEN_JOB_IDS_KEY, JSON.stringify(values));
    } catch (_) {}
  }, []);

  const enqueueNewJobs = useCallback((jobs: PopupJob[]) => {
    const openJobs = jobs.filter((job) => job.status === 'open' && canAcceptJob(job));
    if (!initialized.current) {
      openJobs.forEach((job) => seenIds.current.add(String(job.id)));
      initialized.current = true;
      void persistSeen(seenIds.current);
      return;
    }

    const unseen = unseenOpenJobs(openJobs, seenIds.current);
    if (!unseen.length) return;
    unseen.forEach((job) => seenIds.current.add(String(job.id)));
    void persistSeen(seenIds.current);

    const nextQueue = [...queueRef.current];
    unseen.forEach((job) => {
      if (!nextQueue.some((item) => String(item.id) === String(job.id))
        && (!current || String(current.id) !== String(job.id))) {
        nextQueue.push(job);
      }
    });
    queueRef.current = nextQueue;
    setQueue(nextQueue);
  }, [current, persistSeen]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(SEEN_JOB_IDS_KEY)
      .then((saved) => {
        if (!mounted) return;
        try {
          const values = saved ? JSON.parse(saved) : [];
          if (Array.isArray(values)) seenIds.current = new Set(values.map(String));
        } catch (_) {
          seenIds.current = new Set();
        }
        setSeenLoaded(true);
      })
      .catch(() => setSeenLoaded(true));
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (isAuthenticated) return;
    queueRef.current = [];
    setQueue([]);
    setCurrent(null);
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || activeRole === 'admin' || !seenLoaded) return undefined;
    let appActive = AppState.currentState === 'active';

    const loadOpenJobs = async () => {
      if (!appActive) return;
      try {
        const response = await apiService.listOpenJobs();
        const jobs = (response.data || []) as PopupJob[];
        const openIds = new Set(jobs.filter((job) => job.status === 'open').map((job) => String(job.id)));

        setCurrent((active) => {
          if (active && !openIds.has(String(active.id))) return null;
          return active;
        });
        queueRef.current = queueRef.current.filter((job) => openIds.has(String(job.id)));
        setQueue(queueRef.current);
        enqueueNewJobs(jobs);
      } catch (_) {}
    };

    const appSubscription = AppState.addEventListener('change', (state) => {
      appActive = state === 'active';
      if (appActive) void loadOpenJobs();
    });
    void loadOpenJobs();
    const timer = setInterval(loadOpenJobs, 5000);
    return () => {
      appSubscription.remove();
      clearInterval(timer);
    };
  }, [activeRole, enqueueNewJobs, isAuthenticated, seenLoaded]);

  useEffect(() => {
    if (current || !queueRef.current.length) return;
    const [next, ...rest] = queueRef.current;
    queueRef.current = rest;
    setQueue(rest);
    setCurrent(next);
  }, [current, queue]);

  const closeCurrent = useCallback(() => {
    setCurrent(null);
  }, []);

  const removeJob = useCallback((jobId: number | string) => {
    setCurrent((active) => String(active?.id) === String(jobId) ? null : active);
    queueRef.current = queueRef.current.filter((job) => String(job.id) !== String(jobId));
    setQueue(queueRef.current);
  }, []);

  const contextValue = React.useMemo(() => ({ setNavigationRef }), [setNavigationRef]);

  return (
    <PopupContext.Provider value={contextValue}>
      {children}
      {current ? (
        <NewJobPopup
          key={String(current.id)}
          job={current}
          navigationRef={navigationRef}
          onDismiss={closeCurrent}
          onAccepted={(job) => removeJob(job.id)}
        />
      ) : null}
    </PopupContext.Provider>
  );
};

interface NewJobPopupProps {
  job: PopupJob;
  navigationRef: React.MutableRefObject<any>;
  onDismiss: () => void;
  onAccepted: (job: PopupJob) => void;
}

const NewJobPopup: React.FC<NewJobPopupProps> = ({
  job,
  navigationRef,
  onDismiss,
  onAccepted,
}) => {
  const insets = useSafeAreaInsets();
  const { colors } = useUserPreferences();
  const translateY = useRef(new Animated.Value(-220)).current;
  const bellShake = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(1)).current;
  const acceptedScale = useRef(new Animated.Value(0)).current;
  const dismissRef = useRef(onDismiss);
  const [seconds, setSeconds] = useState(POPUP_SECONDS);
  const [accepted, setAccepted] = useState(false);
  const [accepting, setAccepting] = useState(false);
  dismissRef.current = onDismiss;

  const slideOut = useCallback((after?: () => void) => {
    Animated.timing(translateY, {
      toValue: -220,
      duration: 220,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) after?.();
    });
  }, [translateY]);

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      tension: 72,
      friction: 10,
    }).start();

    Animated.sequence([
      Animated.timing(bellShake, { toValue: 1, duration: 70, useNativeDriver: true }),
      Animated.timing(bellShake, { toValue: -1, duration: 140, useNativeDriver: true }),
      Animated.timing(bellShake, { toValue: 0, duration: 70, useNativeDriver: true }),
      Animated.delay(180),
      Animated.timing(bellShake, { toValue: 1, duration: 70, useNativeDriver: true }),
      Animated.timing(bellShake, { toValue: -1, duration: 140, useNativeDriver: true }),
      Animated.timing(bellShake, { toValue: 0, duration: 70, useNativeDriver: true }),
    ]).start();

    Animated.timing(progress, {
      toValue: 0,
      duration: POPUP_SECONDS * 1000,
      useNativeDriver: true,
    }).start();

    try { Vibration.vibrate(35); } catch (_) {}

    const started = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setSeconds(Math.max(0, POPUP_SECONDS - elapsed));
    }, 250);
    const timeout = setTimeout(() => slideOut(dismissRef.current), POPUP_SECONDS * 1000);

    return () => {
      clearInterval(timer);
      clearTimeout(timeout);
    };
  }, [bellShake, progress, slideOut, translateY]);

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      gesture.dy < -8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_event, gesture) => {
      if (gesture.dy < 0) translateY.setValue(gesture.dy);
    },
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy < -40) slideOut(dismissRef.current);
      else Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
    },
  })).current;

  const handleView = () => {
    slideOut(() => {
      dismissRef.current();
      if (navigationRef.current?.isReady()) {
        navigationRef.current.navigate(job.jobType === 'delivery' ? 'Delivery' : 'JobDetail', {
          jobId: job.id,
          job,
        });
      }
    });
  };

  const handleAccept = async () => {
    if (accepting) return;
    setAccepting(true);
    try {
      const response = await acceptOpenJob(job);
      const acceptedJob = { ...job, ...(response.data || {}), status: response.data?.status || 'accepted' };
      setAccepted(true);
      Animated.spring(acceptedScale, {
        toValue: 1,
        useNativeDriver: true,
        tension: 130,
        friction: 6,
      }).start();
      setTimeout(() => {
        slideOut(() => {
          onAccepted(job);
          if (navigationRef.current?.isReady()) {
            if (job.jobType === 'delivery') {
              navigationRef.current.navigate('Delivery', { jobId: job.id, job: acceptedJob });
            } else if (job.jobType === 'repair' || job.jobType === 'panel') {
              navigationRef.current.navigate('WorkshopJobDetail', {
                jobId: job.id,
                job: acceptedJob,
                mode: job.jobType === 'panel' ? 'panel' : 'repair',
              });
            } else {
              navigationRef.current.navigate('JobDetail', { jobId: job.id, job: acceptedJob });
            }
          }
        });
      }, 650);
    } catch (_) {
      setAccepting(false);
    }
  };

  const urgent = seconds <= 3;
  const serviceName = job.title || job.equipment || job.referenceId || 'New service job';
  const place = job.siteArea || job.siteAddress || 'Location pending';
  const price = Number(job.serviceCharge || job.basePay || 0);
  const priceText = price > 0 ? `Earn ₹${price.toLocaleString('en-IN')}` : 'Earning after review';
  const timeText = job.scheduledAt
    ? new Date(job.scheduledAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : job.createdAt
      ? new Date(job.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : 'Just now';
  const bellRotation = bellShake.interpolate({ inputRange: [-1, 1], outputRange: ['-12deg', '12deg'] });
  const progressScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  const styles = buildStyles(colors);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityLabel={`New job popup: ${serviceName}`}
      {...panResponder.panHandlers}
      style={[
        styles.popup,
        { top: insets.top + 58, transform: [{ translateY }] },
      ]}
    >
      <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
        <Animated.View
          style={[
            styles.progressFill,
            {
              backgroundColor: urgent ? colors.warning : colors.primary,
              transform: [{ scaleX: progressScale }],
            },
          ]}
        />
      </View>
      <View style={styles.headerRow}>
        <Animated.View style={{ transform: [{ rotate: bellRotation }] }}>
          <View style={[styles.bell, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="notifications" size={19} color={colors.primary} />
          </View>
        </Animated.View>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, { color: colors.mainText }]} numberOfLines={1}>{serviceName}</Text>
          <Text style={[styles.location, { color: colors.secondaryText }]} numberOfLines={1}>{place}</Text>
        </View>
        <View style={[styles.countdown, { backgroundColor: urgent ? colors.warningLight : colors.primaryLight }]}>
          <Text style={[styles.countdownText, { color: urgent ? colors.warningDark : colors.primary }]}>{seconds}s</Text>
        </View>
      </View>
      <View style={styles.metaRow}>
        <View style={styles.metaItem}>
          <Ionicons name="cash-outline" size={15} color={colors.success} />
          <Text style={[styles.metaText, { color: colors.mainText }]}>{priceText}</Text>
        </View>
        {job.distanceKm ? (
          <View style={styles.metaItem}>
            <Ionicons name="navigate-outline" size={15} color={colors.primary} />
            <Text style={[styles.metaText, { color: colors.mainText }]}>{job.distanceKm} km</Text>
          </View>
        ) : null}
        <View style={styles.metaItem}>
          <Ionicons name="time-outline" size={15} color={colors.secondaryText} />
          <Text style={[styles.metaText, { color: colors.secondaryText }]}>{timeText}</Text>
        </View>
      </View>
      {accepted ? (
        <View style={styles.acceptedRow}>
          <Animated.View style={{ transform: [{ scale: acceptedScale }] }}>
            <Ionicons name="checkmark-circle" size={30} color={colors.success} />
          </Animated.View>
        </View>
      ) : (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View job details"
            disabled={accepting}
            onPress={handleView}
            style={({ pressed }) => [
              styles.secondaryAction,
              { borderColor: colors.borderStrong, backgroundColor: colors.surface },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.secondaryText, { color: colors.primary }]}>View Details</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Accept job"
            disabled={accepting}
            onPress={() => void handleAccept()}
            style={({ pressed }) => [
              styles.acceptAction,
              { backgroundColor: colors.primaryAction || colors.primary },
              pressed && styles.pressed,
              accepting && styles.disabled,
            ]}
          >
            <Text style={[styles.acceptText, { color: colors.onBrand }]}>
              {accepting ? 'Accepting...' : 'Accept'}
            </Text>
          </Pressable>
        </View>
      )}
    </Animated.View>
  );
};

const buildStyles = (colors: any) => StyleSheet.create({
  popup: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 999,
    borderRadius: 18,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingTop: 0,
    paddingHorizontal: 12,
    paddingBottom: 12,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 12,
  },
  progressTrack: {
    height: 4,
    marginHorizontal: -12,
    marginBottom: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    width: '100%',
    transformOrigin: 'left',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  bell: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
  },
  location: {
    marginTop: 1,
    fontSize: 12,
  },
  countdown: {
    minWidth: 42,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownText: {
    fontSize: 12,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 9,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  secondaryAction: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontSize: 13,
    fontWeight: '800',
  },
  acceptAction: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: {
    fontSize: 13,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.7,
  },
  acceptedRow: {
    height: 42,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
