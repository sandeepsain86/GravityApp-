import { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export function PartnerAcceptedPopup({
  visible,
  partnerName,
  requestNumber,
  onOk,
}) {
  const { colors, type } = useTheme();
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return undefined;
    pop.setValue(0);
    const animation = Animated.spring(pop, {
      toValue: 1,
      useNativeDriver: true,
      friction: 6,
      tension: 90,
    });
    animation.start();
    return () => animation.stop();
  }, [pop, visible]);

  if (!visible) return null;

  const name = partnerName || 'An Energy Hub specialist';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onOk} statusBarTranslucent>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss specialist accepted popup"
        onPress={onOk}
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
      >
        <Pressable onPress={() => {}} style={styles.wrap}>
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                transform: [
                  { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
                ],
                opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              },
            ]}
          >
            <View style={[styles.glow, { backgroundColor: colors.success || '#16A34A' }]} />
            <View style={[styles.icon, { backgroundColor: colors.success || '#16A34A' }]}>
              <Text style={styles.tick}>✓</Text>
            </View>
            <Text style={[type.display, styles.title, { color: colors.text }]} accessibilityRole="header">
              Specialist accepted
            </Text>
            <Text style={[type.body, styles.message, { color: colors.textSecondary }]}>
              {name} accepted your request and will attend the selected site.
            </Text>
            {requestNumber ? (
              <View style={[styles.refPill, { backgroundColor: colors.primaryLight }]}>
                <Text style={[type.small, styles.refText, { color: colors.primary }]}>
                  Request ID · {requestNumber}
                </Text>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="OK"
              onPress={onOk}
              style={({ pressed }) => [
                styles.okButton,
                { backgroundColor: colors.primary },
                pressed && styles.okPressed,
              ]}
            >
              <Text style={[type.heading, styles.okText]}>OK</Text>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  wrap: {
    width: '100%',
    maxWidth: 420,
  },
  card: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 10,
  },
  glow: {
    position: 'absolute',
    top: 18,
    width: 86,
    height: 86,
    borderRadius: 43,
    opacity: 0.24,
  },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    shadowColor: '#16A34A',
    shadowOpacity: 0.7,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  tick: {
    color: '#FFFFFF',
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '900',
  },
  title: {
    textAlign: 'center',
    fontSize: 21,
  },
  message: {
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  refPill: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  refText: {
    fontWeight: '700',
  },
  okButton: {
    alignSelf: 'stretch',
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  okPressed: {
    opacity: 0.86,
  },
  okText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
