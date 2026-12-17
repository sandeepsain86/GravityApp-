import { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

function burstPieces(count) {
  const pieces = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const ring = index % 3;
    const distance = 92 + ring * 46;
    pieces.push({
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance * 0.92,
      size: 7 + (index % 4) * 2.2,
      round: index % 2 === 0,
      delay: (index % 5) * 55,
    });
  }
  return pieces;
}

const BURST = burstPieces(30);
const CONFETTI_COLORS = ['#16A34A', '#F59E0B', '#2563EB', '#EC4899', '#14B8A6', '#8B5CF6'];

/**
 * Celebration popup shown after a request / job is created successfully.
 * Only an OK button is provided — tapping it (or the backdrop) dismisses the popup.
 */
export function RequestSuccessPopup({
  visible,
  title = 'Request created!',
  message,
  reference,
  okLabel = 'OK',
  onOk,
}) {
  const { colors, type } = useTheme();
  const pop = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return undefined;
    pop.setValue(0);
    burst.setValue(0);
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
    ]);
    animation.start();
    return () => animation.stop();
  }, [burst, pop, visible]);

  if (!visible) return null;

  const burstOpacity = burst.interpolate({
    inputRange: [0, 0.12, 0.7, 1],
    outputRange: [0, 1, 1, 0],
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onOk} statusBarTranslucent>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss request created popup"
        onPress={onOk}
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
      >
        <Pressable onPress={() => {}} style={[styles.wrap]}>
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderStrong,
                borderRadius: 24,
                transform: [
                  {
                    scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }),
                  },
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
                        {
                          translateX: burst.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, piece.dx],
                          }),
                        },
                        {
                          translateY: burst.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, piece.dy],
                          }),
                        },
                        {
                          rotate: burst.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0deg', `${180 + index * 23}deg`],
                          }),
                        },
                        {
                          scale: burst.interpolate({
                            inputRange: [0, 0.3, 1],
                            outputRange: [0.4, 1, 0.3],
                          }),
                        },
                      ],
                    },
                  ]}
                />
              ))}
              <View style={[styles.tickRing, { backgroundColor: '#E6F9EE', borderColor: '#B7EFCE' }]}>
                <View style={[styles.tickCircle, { backgroundColor: colors.success || '#16A34A' }]}>
                  <Text style={styles.tickText}>✓</Text>
                </View>
              </View>
            </View>

            <Text style={[type.display, styles.title, { color: colors.text }]} accessibilityRole="header">
              {title}
            </Text>
            {message ? (
              <Text style={[type.body, styles.message, { color: colors.textSecondary }]}>{message}</Text>
            ) : null}
            {reference ? (
              <View style={[styles.refPill, { backgroundColor: colors.primaryLight, borderColor: colors.primarySoft }]}>
                <Text style={[type.small, styles.refText, { color: colors.primary }]} numberOfLines={1}>
                  {reference}
                </Text>
              </View>
            ) : null}

            <View style={styles.okWrap}>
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
            </View>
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
    paddingHorizontal: 22,
  },
  wrap: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
    elevation: 10,
  },
  artBox: {
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
    marginTop: 34,
  },
  burstPiece: {
    position: 'absolute',
  },
  tickRing: {
    position: 'absolute',
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#16A34A',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  tickText: {
    color: '#FFFFFF',
    fontSize: 40,
    lineHeight: 44,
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
    borderWidth: 1,
  },
  refText: {
    fontWeight: '700',
  },
  okWrap: {
    alignSelf: 'stretch',
    marginTop: 16,
  },
  okButton: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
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
