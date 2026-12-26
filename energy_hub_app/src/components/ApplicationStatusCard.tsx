import { useUserPreferences } from '../providers/UserPreferencesProvider';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, Text } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { theme } from './theme';
import { StatusBadge } from './StatusBadge';

interface ApplicationStatusCardProps {
  status: string;
  message?: string;
  reason?: string;
}

export const ApplicationStatusCard: React.FC<ApplicationStatusCardProps> = ({
  status,
  message,
  reason,
}) => {
  useUserPreferences();
  const spin = useRef(new Animated.Value(0)).current;
  const pending = status === 'under_review' || status === 'pending';

  useEffect(() => {
    if (!pending) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    spin.setValue(0);
    const animation = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [pending, spin]);

  const spinStyle = pending
    ? {
        transform: [{
          rotate: spin.interpolate({
            inputRange: [0, 1],
            outputRange: ['0deg', '360deg'],
          }),
        }],
      }
    : undefined;

  const styles = StyleSheet.create({
    container: {
      backgroundColor: theme.colors.white,
      borderRadius: theme.borderRadius.lg,
      padding: theme.spacing.lg,
      marginHorizontal: theme.spacing.lg,
      marginVertical: theme.spacing.sm,
      alignItems: 'center',
    },
    icon: {
      fontSize: 48,
      marginBottom: theme.spacing.md,
    },
    badge: {
      marginBottom: theme.spacing.md,
    },
    message: {
      color: '#111827',
      fontSize: 16,
      fontWeight: '800' as const,
      textAlign: 'center',
      marginBottom: theme.spacing.sm,
    },
    reason: {
      color: '#111827',
      fontSize: 14,
      fontWeight: '700' as const,
      textAlign: 'center',
    },
  });

  const getIcon = () => {
    switch (status) {
      case 'approved': return '✅';
      case 'rejected': return '❌';
      case 'suspended': return '🚫';
      case 'under_review': return '⌛';
      case 'needs_information': return 'ℹ️';
      default: return '⌛';
    }
  };

  return (
    <View style={styles.container}>
      {pending ? (
        <Animated.View style={[styles.icon, spinStyle]}>
          <Ionicons name="hourglass-outline" size={48} color={theme.colors.warningDark} />
        </Animated.View>
      ) : (
        <Text style={styles.icon}>{getIcon()}</Text>
      )}
      <StatusBadge status={status} />
      {message && <Text style={styles.message}>{message}</Text>}
      {reason && <Text style={styles.reason}>{reason}</Text>}
    </View>
  );
};