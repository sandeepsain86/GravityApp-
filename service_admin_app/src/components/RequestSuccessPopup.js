import { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';

function burstPieces(count) {
  const pieces = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const ring = index % 3;
    const distance = 46 + ring * 16;
    pieces.push({
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance * 0.92,
      size: 5 + (index % 4) * 2,
      round: index % 2 === 0,
    });
  }
  return pieces;
}

const BURST = burstPieces(18);
const CONFETTI_COLORS = ['#16A34A', '#F59E0B', '#2563EB', '#EC4899', '#14B8A6', '#8B5CF6'];

export function RequestSuccessPopup({
  visible,
  title = 'Request created!',
  message,
  reference,
  okLabel = 'OK',
  onOk,
}) {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pop = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const compact = width < 360;

  useEffect(() => {
    if (!visible) return undefined;
    pop.setValue(0);
    burst.setValue(0);
    glow.setValue(0);
    const animation = Animated.parallel([
      Animated.spring(pop, {
        toValue: 1,
        useNativeDriver: true,
        friction: 6,
        tension: 95,
      }),
      Animated.timing(burst, {
        toValue: 1,
        duration: 1100,
        delay: 120,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glow, { toValue: 1, duration: 900, useNativeDriver: true }),
          Animated.timing(glow, { toValue: 0, duration: 900, useNativeDriver: true }),
        ]),
      ),
    ]);
    animation.start();
    return () => animation.stop();
  }, [burst, glow, pop, visible]);

  if (!visible) return null;

  const burstOpacity = burst.interpolate({
    inputRange: [0, 0.12, 0.7, 1],
    outputRange: [0, 1, 1, 0],
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onOk} statusBarTranslucent>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss request popup"
        onPress={onOk}
        style={[
          styles.backdrop,
          {
            backgroundColor: colors.overlay,
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <Pressable onPress={() => {}} style={styles.wrap}>
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.card,
              compact && styles.cardCompact,
              {
                backgroundColor: colors.surface,
                transform: [
                  { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
                ],
                opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              },
            ]}
          >
            <View style={styles.artBox} pointerEvents="none">
              {BURST.map((piece, index) => (
                <Animated.View
                  key={index}
                  style={[
                    styles.burstPiece,
                    {
                      backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
                      width: piece.size,
                      height: piece.round ? piece.size : piece.size * 1.7,
                      borderRadius: piece.round ? piece.size / 2 : 2,
                      opacity: burstOpacity,
                      transform: [
                        { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, piece.dx] }) },
                        { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, piece.dy] }) },
                        { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${180 + index * 23}deg`] }) },
                        { scale: burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1, 0.3] }) },
                      ],
                    },
                  ]}
                />
              ))}
              <Animated.View
                style={[
                  styles.tickGlow,
                  {
                    backgroundColor: colors.success || '#16A34A',
                    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.16, 0.32] }),
                    transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }],
                  },
                ]}
              />
              <View style={[styles.tickCircle, { backgroundColor: colors.success || '#16A34A' }]}>
                <Text style={styles.tickText}>✓</Text>
              </View>
            </View>

            <Text style={[type.display, styles.title, { color: colors.text }]} accessibilityRole="header">
              {title}
            </Text>
            {message ? (
              <Text style={[type.body, styles.message, { color: colors.textSecondary }]}>{message}</Text>
            ) : null}

            {reference ? (
              <View style={[styles.refCard, { backgroundColor: colors.primaryLight }]}>
                <Text style={[type.small, styles.refText, { color: colors.primary }]} numberOfLines={1}>
                  {reference}
                </Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={okLabel}
              onPress={onOk}
              style={({ pressed }) => [
                styles.okButton,
                { backgroundColor: colors.success || '#16A34A' },
                pressed && styles.okPressed,
              ]}
            >
              <Text style={[type.heading, styles.okText]}>{okLabel}</Text>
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
    paddingBottom: 20,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
    elevation: 10,
  },
  cardCompact: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 16,
  },
  artBox: {
    width: 128,
    height: 128,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  burstPiece: {
    position: 'absolute',
  },
  tickGlow: {
    position: 'absolute',
    width: 88,
    height: 88,
    borderRadius: 44,
  },
  tickCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#16A34A',
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  tickText: {
    color: '#FFFFFF',
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '900',
  },
  title: {
    textAlign: 'center',
    fontSize: 22,
    marginTop: 2,
  },
  message: {
    width: '100%',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 22,
  },
  refCard: {
    alignSelf: 'stretch',
    marginTop: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  refText: {
    fontWeight: '700',
    textAlign: 'center',
  },
  okButton: {
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingHorizontal: 16,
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
