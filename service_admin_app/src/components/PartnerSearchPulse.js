import { memo, useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Glyph } from './Glyph';

const STAGE = 212;
const RINGS = [
  {
    size: 176,
    scale: [0.78, 1.12],
    opacity: [0.55, 0.12],
    dots: [
      { angle: -142, duration: 720, delay: 0 },
      { angle: 38, duration: 980, delay: 280 },
    ],
  },
  {
    size: 128,
    scale: [1.08, 0.9],
    opacity: [0.28, 0.62],
    dots: [
      { angle: -28, duration: 860, delay: 460 },
      { angle: 154, duration: 1120, delay: 140 },
    ],
  },
  {
    size: 84,
    scale: [0.92, 1.06],
    opacity: [0.7, 0.35],
    dots: [
      { angle: 186, duration: 760, delay: 620 },
      { angle: 24, duration: 1040, delay: 340 },
    ],
  },
];

function placeDot(size, angle) {
  const radians = (angle * Math.PI) / 180;
  const radius = size / 2;
  return {
    left: radius + Math.cos(radians) * radius - 5,
    top: radius + Math.sin(radians) * radius - 5,
  };
}

const RadarDot = memo(function RadarDot({ dot, size, color, reduceMotion }) {
  const blink = useRef(new Animated.Value(0.22)).current;

  useEffect(() => {
    if (reduceMotion) {
      blink.setValue(0.9);
      return undefined;
    }
    const sequence = Animated.sequence([
      Animated.delay(dot.delay),
      Animated.loop(
        Animated.sequence([
          Animated.timing(blink, { toValue: 1, duration: dot.duration, useNativeDriver: true }),
          Animated.timing(blink, { toValue: 0.12, duration: dot.duration, useNativeDriver: true }),
        ]),
      ),
    ]);
    sequence.start();
    return () => sequence.stop();
  }, [blink, dot.delay, dot.duration, reduceMotion]);

  const point = placeDot(size, dot.angle);
  return (
    <Animated.View
      style={[
        styles.dot,
        {
          left: point.left,
          top: point.top,
          backgroundColor: color,
          opacity: blink,
          transform: [{
            scale: blink.interpolate({ inputRange: [0.12, 1], outputRange: [0.72, 1.18] }),
          }],
        },
      ]}
    />
  );
});

export function PartnerSearchPulse({ nearbyCount = 0 }) {
  const { colors, radius, type, reduceMotion } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.45);
      return undefined;
    }
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ]),
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, [pulse, reduceMotion]);

  return (
    <View
      style={[styles.card, {
        backgroundColor: colors.primaryLight,
        borderColor: colors.primary,
        borderRadius: radius.card,
      }]}
      accessibilityRole="text"
      accessibilityLabel="Searching for a specialist to accept this request"
    >
      <View style={styles.stage}>
        {RINGS.map((ring) => (
          <Animated.View
            key={ring.size}
            style={[
              styles.ringWrap,
              {
                width: ring.size,
                height: ring.size,
                left: (STAGE - ring.size) / 2,
                top: (STAGE - ring.size) / 2,
                transform: [{
                  scale: pulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: ring.scale,
                  }),
                }],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.ring,
                {
                  width: ring.size,
                  height: ring.size,
                  borderRadius: ring.size / 2,
                  borderColor: colors.primary,
                  opacity: pulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: ring.opacity,
                  }),
                },
              ]}
            />
            {ring.dots.map((dot) => (
              <RadarDot
                key={`${ring.size}-${dot.angle}`}
                dot={dot}
                size={ring.size}
                color={colors.primary}
                reduceMotion={reduceMotion}
              />
            ))}
          </Animated.View>
        ))}
        <View style={[styles.core, { backgroundColor: colors.surface }]}>
          <Glyph name="search" color={colors.primary} size={34} />
        </View>
      </View>
      <Text style={[type.heading, { color: colors.primary, textAlign: 'center' }]}>
        Searching for a specialist
      </Text>
      <Text style={[type.small, { textAlign: 'center' }]}>
        Nearby partners are being invited. The first specialist to accept will be assigned.
      </Text>
      {nearbyCount > 0 ? (
        <Text style={[type.muted, { textAlign: 'center' }]}>
          {nearbyCount} {nearbyCount === 1 ? 'partner is' : 'partners are'} nearby
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 20,
    overflow: 'visible',
  },
  stage: {
    width: STAGE,
    height: STAGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringWrap: {
    position: 'absolute',
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
  },
  dot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  core: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
