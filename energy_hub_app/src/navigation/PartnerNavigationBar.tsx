import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { NavGlyph, NavGlyphName } from '../components/NavGlyph';
import { registerThemeStyles, theme } from '../components/theme';
import { useUserPreferences } from '../providers/UserPreferencesProvider';

type PartnerTab = {
  label: string;
  icon: NavGlyphName;
  route: string;
  params?: Record<string, string>;
};

const profileTab: PartnerTab = { label: 'Profile', icon: 'profile', route: 'PartnerProfile' };

const tabsByRole: Record<string, PartnerTab[]> = {
  service_partner: [
    { label: 'Home', icon: 'home', route: 'Home' },
    { label: 'New Jobs', icon: 'jobs', route: 'Jobs', params: { mode: 'open' } },
    { label: 'Active', icon: 'active', route: 'Jobs', params: { mode: 'mine' } },
    { label: 'Earnings', icon: 'earnings', route: 'Earnings' },
    profileTab,
  ],
  repairing_partner: [
    { label: 'Home', icon: 'home', route: 'Home' },
    { label: 'New Jobs', icon: 'jobs', route: 'Workshop', params: { mode: 'repair', tab: 'requests' } },
    { label: 'Workshop', icon: 'workshop', route: 'Workshop', params: { mode: 'repair', tab: 'queue' } },
    { label: 'Incoming', icon: 'incoming', route: 'IncomingHardware' },
    { label: 'Earnings', icon: 'earnings', route: 'Earnings' },
    profileTab,
  ],
  panel_maker: [
    { label: 'Home', icon: 'home', route: 'Home' },
    { label: 'New Requests', icon: 'jobs', route: 'Workshop', params: { mode: 'panel', tab: 'requests' } },
    { label: 'Queue', icon: 'queue', route: 'Workshop', params: { mode: 'panel', tab: 'queue' } },
    { label: 'Earnings', icon: 'earnings', route: 'Earnings' },
    profileTab,
  ],
  supplier: [
    { label: 'Home', icon: 'home', route: 'Home' },
    { label: 'Catalog', icon: 'catalog', route: 'SupplierCatalog' },
    { label: 'Earnings', icon: 'earnings', route: 'Earnings' },
    profileTab,
  ],
  admin: [
    { label: 'Home', icon: 'home', route: 'AdminSchedule' },
    { label: 'Schedule', icon: 'schedule', route: 'AdminSchedule' },
    profileTab,
  ],
};

interface PartnerNavigationBarProps {
  currentRouteName?: string;
  currentRouteParams?: object;
  role?: string;
  onPressTab: (route: string, params?: Record<string, string>) => void;
}

const DOCK_MARGIN = 11;
const DOCK_PADDING = 4;
const BUBBLE_SIZE = 44;
const BUBBLE_LIFT = 27;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const PartnerNavigationBar: React.FC<PartnerNavigationBarProps> = ({
  currentRouteName,
  currentRouteParams,
  role = 'service_partner',
  onPressTab,
}) => {
  const { colors, appearance } = useUserPreferences();
  // Legacy role-specific screens remain in the app for backward compatibility,
  // but only Service Partner navigation is exposed to users.
  const hiddenPartnerRoles = ['repairing_partner', 'panel_maker', 'supplier'];
  const visibleRole = hiddenPartnerRoles.includes(role) ? 'service_partner' : role;
  const tabs = tabsByRole[visibleRole] || tabsByRole.service_partner;
  const tabCount = tabs.length;

  const selectedIndex = tabs.findIndex((tab) => (
    currentRouteName === tab.route
    && (!tab.params || Object.entries(tab.params).every(([key, value]) => (
      currentRouteParams && key in currentRouteParams && currentRouteParams[key as keyof typeof currentRouteParams] === value
    )))
  ));

  const [windowWidth, setWindowWidth] = useState(() => Dimensions.get('window').width);
  const [dockWidth, setDockWidth] = useState(0);

  useEffect(() => {
    const subscription = Dimensions.addEventListener?.('change', ({ window }) => {
      if (window?.width) setWindowWidth(window.width);
    });
    return () => subscription?.remove?.();
  }, []);

  const measuredWidth = dockWidth > 0 ? dockWidth : Math.max(0, windowWidth - DOCK_MARGIN * 2);
  const innerWidth = Math.max(0, measuredWidth - DOCK_PADDING * 2);
  const tabWidth = innerWidth / Math.max(1, tabCount);
  const dockHeight = clamp(windowWidth * 0.17, 58, 70);

  /*
   * Each tab keeps its own (translateY, scale, ringOpacity, ringScale) Animated.Value bundle.
   * A single ref array keeps the hook list flat and survives any role change.
   */
  const bubbleRef = useRef(
    tabs.map((_, index) => ({
      translateY: new Animated.Value(index === selectedIndex ? -BUBBLE_LIFT : 0),
      scale: new Animated.Value(index === selectedIndex ? 1 : 1),
      ringOpacity: new Animated.Value(index === selectedIndex ? 1 : 0),
      ringScale: new Animated.Value(index === selectedIndex ? 1 : 0.7),
    })),
  );
  const bubbles = bubbleRef.current;
  // Fallback bundle if a role tab list ever renders more entries than we initialized for.
  const fallbackBubble = useRef({
    translateY: new Animated.Value(0),
    scale: new Animated.Value(1),
    ringOpacity: new Animated.Value(0),
    ringScale: new Animated.Value(0.7),
  }).current;
  // Soft pill that glides underneath the selected tab.
  const indicatorX = useRef(new Animated.Value(Math.max(0, selectedIndex) * tabWidth)).current;
  const previousIndex = useRef(selectedIndex);
  const [ready, setReady] = useState(false);

  // Small settle delay so the selected tab does not pop on first mount.
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 260);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (tabWidth <= 0) return;
    const activeIndex = Math.max(0, selectedIndex);

    const targetX = activeIndex * tabWidth;
    const changed = previousIndex.current !== activeIndex;

    // Keep the pill parked under the active tab while the dock settles in (no mount pop).
    if (!ready) {
      indicatorX.setValue(targetX);
    } else if (changed) {
      Animated.spring(indicatorX, {
        toValue: targetX,
        friction: 7,
        tension: 90,
        useNativeDriver: true,
      }).start();
    }

    tabs.forEach((_, index) => {
      const selected = index === activeIndex;
      const meta = bubbles[index];
      if (!meta) return;

      if (selected && changed) {
        // Pop out: spring the icon up into the floating bubble and swell the ring behind it.
        Animated.parallel([
          Animated.spring(meta.translateY, {
            toValue: -BUBBLE_LIFT,
            friction: 4.4,
            tension: 120,
            useNativeDriver: true,
          }),
          Animated.spring(meta.scale, {
            toValue: 1,
            friction: 4,
            tension: 130,
            useNativeDriver: true,
          }),
          Animated.timing(meta.ringOpacity, {
            toValue: 1,
            duration: 150,
            useNativeDriver: true,
          }),
          Animated.spring(meta.ringScale, {
            toValue: 1,
            friction: 4.6,
            tension: 120,
            useNativeDriver: true,
          }),
        ]).start();
      } else if (!selected && changed) {
        // Settle back into the dock with a soft spring bounce.
        Animated.parallel([
          Animated.spring(meta.translateY, {
            toValue: 0,
            friction: 5.2,
            tension: 110,
            useNativeDriver: true,
          }),
          Animated.spring(meta.scale, {
            toValue: 1,
            friction: 5,
            tension: 110,
            useNativeDriver: true,
          }),
          Animated.timing(meta.ringOpacity, {
            toValue: 0,
            duration: 140,
            useNativeDriver: true,
          }),
          Animated.timing(meta.ringScale, {
            toValue: 0.7,
            duration: 140,
            useNativeDriver: true,
          }),
        ]).start();
      } else if (selected) {
        // Even when the dock only just measured its width, make sure the active tab is parked
        // in its popped state without replaying the transition.
        meta.translateY.setValue(-BUBBLE_LIFT);
        meta.scale.setValue(1);
        meta.ringOpacity.setValue(1);
        meta.ringScale.setValue(1);
      }
    });
    previousIndex.current = activeIndex;
  }, [selectedIndex, tabWidth, ready, tabs, bubbles, indicatorX]);

  const dark = appearance === 'dark';
  const dockBackground = dark ? '#071F35F0' : colors.surface;
  const dockBorder = dark ? 'rgba(184, 244, 255, 0.28)' : colors.borderStrong;
  const activeWash = dark ? 'rgba(25, 167, 255, 0.20)' : colors.primaryLight;
  const glow = dark ? '#43E6F5' : colors.primary;
  const inactiveColor = dark ? '#94BACB' : colors.secondaryText;
  const idleTextColor = dark ? '#94BACB' : colors.secondaryText;

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View style={styles.dockWrap}>
        <View
          style={[
            styles.card,
            {
              height: dockHeight,
              backgroundColor: dockBackground,
              borderColor: dockBorder,
              shadowColor: glow,
            },
          ]}
          onLayout={(event) => {
            const next = event.nativeEvent.layout.width;
            if (next > 0 && Math.abs(next - dockWidth) > 0.5) setDockWidth(next);
          }}
        >
          <View
            pointerEvents="none"
            style={[
              styles.topSheen,
              { backgroundColor: dark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.9)' },
            ]}
          />

          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.pill,
                {
                  width: tabWidth,
                  backgroundColor: activeWash,
                  borderColor: dark ? 'rgba(67, 230, 245, 0.22)' : 'rgba(21, 94, 239, 0.10)',
                  transform: [{ translateX: indicatorX }],
                },
              ]}
            />
          ) : null}

          {tabs.map((tab, index) => {
            const selected = index === Math.max(0, selectedIndex);
            const color = selected ? colors.primary : inactiveColor;
            const meta = bubbles[index] ?? fallbackBubble;

            return (
              <Pressable
                key={tab.label}
                accessibilityRole="button"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected }}
                onPress={() => onPressTab(tab.route, tab.params)}
                style={styles.tab}
                hitSlop={{ top: 14, bottom: 6, left: 4, right: 4 }}
              >
                <View style={styles.iconSlot}>
                  {/* Single icon: it is the same node that lifts into the floating bubble,
                      so the "pop out" and "settle back" moments never show a duplicate. */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.iconWrap,
                      {
                        transform: [
                          { translateY: meta.translateY },
                          { scale: meta.scale },
                        ],
                      },
                    ]}
                  >
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.bubbleBackdrop,
                        {
                          backgroundColor: dockBackground,
                          borderColor: glow,
                          shadowColor: glow,
                          opacity: meta.ringOpacity,
                          transform: [{ scale: meta.ringScale }],
                        },
                      ]}
                    />
                    <NavGlyph name={tab.icon} color={color} />
                  </Animated.View>
                </View>

                <Text
                  style={[
                    styles.label,
                    { color: selected ? colors.primary : idleTextColor },
                    selected && styles.labelSelected,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
};

export const PartnerHeaderIcon: React.FC<{ name: 'bell'; color: string }> = ({ color }) => (
  <Ionicons name="notifications-outline" size={22} color={color} />
);

const build_styles = () => StyleSheet.create({
  safeArea: {
    backgroundColor: theme.colors.background,
  },
  dockWrap: {
    paddingHorizontal: DOCK_MARGIN,
    paddingTop: 4,
    paddingBottom: 4,
    overflow: 'visible',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 26,
    paddingHorizontal: DOCK_PADDING,
    paddingVertical: DOCK_PADDING,
    overflow: 'visible',
    ...Platform.select({
      android: { elevation: 14 },
      default: {
        shadowOffset: { width: 0, height: 9 },
        shadowOpacity: 0.24,
        shadowRadius: 18,
      },
    }),
  },
  topSheen: {
    position: 'absolute',
    top: 4,
    left: 26,
    right: 26,
    height: 1,
    borderRadius: 1,
  },
  pill: {
    position: 'absolute',
    left: DOCK_PADDING,
    top: DOCK_PADDING,
    bottom: DOCK_PADDING,
    borderRadius: 22,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSlot: {
    width: 38,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleBackdrop: {
    position: 'absolute',
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    borderWidth: 1.5,
    elevation: 8,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 10,
  },
  label: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: -1,
  },
  labelSelected: {
    fontWeight: '800',
  },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });
