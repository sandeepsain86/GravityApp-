import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Glyph } from '../Glyph';

const CONFETTI_COLORS = ['#155EEF', '#17834B', '#E5A317', '#087E9B', '#C62836', '#1477D4'];

// Small paper-scrap confetti ("fare wale kagaz ke chhote tukde"):
// each piece bursts outward from the check bubble, tumbles (rotation +
// sideways sway + gravity fall), then fades out — like a party popper.
function ConfettiBurst({ progress }) {
  const pieces = useMemo(() => Array.from({ length: 18 }, (_item, index) => {
    // Spread angles across an upward fan (-160° to -20°), like a popper.
    const angleDeg = -160 + (index / 17) * 140;
    const angle = (angleDeg * Math.PI) / 180;
    return {
      index,
      angle,
      distance: 110 + (index % 4) * 30,
      drift: ((index % 5) - 2) * 22,
      rise: 40 + (index % 3) * 24,
      size: index % 3 === 0 ? { w: 12, h: 7 } : { w: 7, h: 12 },
      spin: index % 2 ? '360deg' : '-360deg',
      tilt: index % 2 ? '30deg' : '-45deg',
      delay: (index % 4) * 40,
    };
  }), []);

  return pieces.map((piece) => (
    <Animated.View
      key={piece.index}
      pointerEvents="none"
      style={[
        styles.confetti,
        {
          backgroundColor: CONFETTI_COLORS[piece.index % CONFETTI_COLORS.length],
          width: piece.size.w,
          height: piece.size.h,
          opacity: progress.interpolate({
            inputRange: [0, 0.15, 0.7, 1],
            outputRange: [0, 1, 0.85, 0],
          }),
          transform: [
            // Pop outward from the bubble…
            {
              translateX: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, Math.cos(piece.angle) * piece.distance + piece.drift],
              }),
            },
            // …up and then falling with gravity…
            {
              translateY: progress.interpolate({
                inputRange: [0, 0.35, 1],
                outputRange: [0, -piece.rise, Math.sin(piece.angle) * piece.distance * 0.6 + 90],
                extrapolate: 'clamp',
              }),
            },
            // …tumbling like a paper scrap.
            { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', piece.spin] }) },
            { rotateX: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', piece.tilt] }) },
          ],
        },
      ]}
    />
  ));
}

export function SuccessPopup({ visible, title = 'Successfully submitted!', message, onClose }) {
  const { colors, radius, type } = useTheme();
  const backdrop = useRef(new Animated.Value(0)).current;
  const dialog = useRef(new Animated.Value(0.85)).current;
  const check = useRef(new Animated.Value(0)).current;
  const bubble = useRef(new Animated.Value(0)).current;
  const confetti = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      backdrop.setValue(0);
      dialog.setValue(0.85);
      check.setValue(0);
      bubble.setValue(0);
      confetti.setValue(0);
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(dialog, { toValue: 1, friction: 6, tension: 120, useNativeDriver: true }),
        // Bubble pops in first…
        Animated.sequence([
          Animated.timing(bubble, { toValue: 0.6, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.spring(bubble, { toValue: 1, friction: 4, tension: 130, useNativeDriver: true }),
        ]),
        // …then the tick draws itself on…
        Animated.sequence([
          Animated.timing(check, { toValue: 0.001, duration: 260, useNativeDriver: true }),
          Animated.timing(check, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
        // …and paper confetti rains right after the tick lands.
        Animated.sequence([
          Animated.timing(confetti, { toValue: 0.001, duration: 280, useNativeDriver: true }),
          Animated.timing(confetti, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 0, duration: 150, useNativeDriver: true }),
        Animated.timing(dialog, { toValue: 0.9, duration: 150, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
  }, [visible, mounted, backdrop, dialog, check, bubble, confetti]);

  if (!mounted) return null;

  // The tick is clipped by the bubble (overflow hidden) and slides in like a stroke.
  const checkScale = check.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onClose}>
      <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
        <Pressable style={styles.backdropPress} onPress={onClose} accessibilityLabel="Close success popup" />
        <Animated.View
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.modal,
              opacity: dialog,
              transform: [{ scale: dialog }],
            },
          ]}
        >
          {/* Bubble sits half above the card's top edge, check pops inside it. */}
          <View style={styles.bubbleAnchor}>
            <Animated.View
              style={[
                styles.checkBubble,
                {
                  backgroundColor: colors.success,
                  borderColor: colors.surface,
                  transform: [{ scale: bubble }],
                  opacity: bubble.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1] }),
                },
              ]}
            >
              <View style={styles.checkClip}>
                <Animated.View style={{ transform: [{ scale: checkScale }], opacity: check }}>
                  <Glyph name="check" color="#FFFFFF" size={36} />
                </Animated.View>
              </View>
              <ConfettiBurst progress={confetti} />
            </Animated.View>
          </View>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>
          {message ? <Text style={[type.small, styles.message, { color: colors.textSecondary }]}>{message}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="OK"
            onPress={onClose}
            style={({ pressed }) => [styles.okButton, {
              backgroundColor: colors.primary,
              borderRadius: radius.button,
              opacity: pressed ? 0.85 : 1,
            }]}
          >
            <Text style={[type.button, { color: colors.onAccent }]}>OK</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  backdropPress: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  dialog: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    gap: 10,
    padding: 22,
    paddingTop: 44,
  },
  bubbleAnchor: {
    position: 'absolute',
    top: -40,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  checkBubble: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 40,
    borderWidth: 4,
    shadowColor: '#17834B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 8,
    overflow: 'visible',
  },
  checkClip: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  confetti: {
    position: 'absolute',
    top: 34,
    left: 34,
    borderRadius: 2,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
  },
  okButton: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 6,
  },
});
