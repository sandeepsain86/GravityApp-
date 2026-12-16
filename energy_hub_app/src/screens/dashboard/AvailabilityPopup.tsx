import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '../../components/theme';

interface AvailabilityPopupProps {
  count: number;
  onViewJobs: () => void;
  onDismiss: () => void;
}

export function shouldDismissSwipe(dy: number): boolean {
  return dy < -40;
}

export const AvailabilityPopup: React.FC<AvailabilityPopupProps> = ({
  count,
  onViewJobs,
  onDismiss,
}) => {
  const translateY = useRef(new Animated.Value(-120)).current;
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      tension: 80,
      friction: 12,
    }).start();
    const timer = setTimeout(() => dismissRef.current(), 6000);
    return () => clearTimeout(timer);
  }, [translateY]);

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      gesture.dy < -8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_event, gesture) => {
      if (gesture.dy < 0) translateY.setValue(gesture.dy);
    },
    onPanResponderRelease: (_event, gesture) => {
      if (shouldDismissSwipe(gesture.dy)) {
        dismissRef.current();
        return;
      }
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
      }).start();
    },
  })).current;

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityLabel="Availability jobs popup"
      {...panResponder.panHandlers}
      style={[styles.popup, { transform: [{ translateY }] }]}
    >
      <View style={styles.copy}>
        <Text style={styles.title}>
          {count} {count === 1 ? 'job' : 'jobs'} available for you
        </Text>
        <Text style={styles.subtitle}>Matched to your approved skills and service area</Text>
        <Text style={styles.hint}>Swipe up to dismiss · closes in 6 seconds</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="View available jobs"
        onPress={onViewJobs}
        style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
      >
        <Text style={styles.actionText}>View jobs</Text>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  popup: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.mainText,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 8,
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  title: {
    color: theme.colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  subtitle: {
    color: '#E5E7EB',
    fontSize: 12,
  },
  hint: {
    color: '#CBD5E1',
    fontSize: 10,
  },
  action: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.white,
  },
  actionPressed: {
    opacity: 0.82,
  },
  actionText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
});
