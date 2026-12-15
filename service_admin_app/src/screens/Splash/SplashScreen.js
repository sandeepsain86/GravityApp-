import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AtomLoader } from '../../components/AtomLoader';
import { Button } from '../../components/Button';
import { useTheme } from '../../theme/ThemeContext';

export function SplashScreen({ message, onRetry }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const entrance = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    Animated.timing(entrance, {
      toValue: 1,
      duration: reduceMotion ? 1 : 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [entrance, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      glow.setValue(0.7);
      float.setValue(0);
      return undefined;
    }
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    glowLoop.start();
    floatLoop.start();
    return () => {
      glowLoop.stop();
      floatLoop.stop();
    };
  }, [float, glow, reduceMotion]);

  const stageStyle = {
    opacity: entrance,
    transform: [{
      translateY: entrance.interpolate({
        inputRange: [0, 1],
        outputRange: [24, 0],
      }),
    }],
  };
  const sealFloat = float.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -8],
  });
  const glowScale = glow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.04],
  });
  const compact = width < 360;
  const sealSize = compact ? 178 : 184;

  return (
    <View style={[
      styles.root,
      { paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: colors.background },
    ]}>
      <View style={styles.deepGlow} />
      <View style={styles.orbOne} />
      <View style={styles.orbTwo} />
      <View style={styles.waveArcOne} />
      <View style={styles.waveArcTwo} />
      <View style={styles.topReflection} />

      <Animated.View style={[styles.content, stageStyle]}>
        <Animated.View
          style={[
            styles.sealWrap,
            {
              width: sealSize,
              height: sealSize,
              borderRadius: sealSize / 2,
              transform: [{ translateY: sealFloat }, { scale: glowScale }],
            },
          ]}
        >
          <View style={[
            styles.brandSeal,
            {
              width: sealSize,
              height: sealSize,
              borderRadius: sealSize / 2,
            },
          ]}>
            <View style={styles.sealHighlight} />
            <View style={[
              styles.sealInner,
              {
                width: sealSize - 18,
                height: sealSize - 18,
                borderRadius: (sealSize - 18) / 2,
              },
            ]}>
              <AtomLoader
                showText={false}
                duration={9000}
                ringColors={[colors.accentText, colors.accent, colors.primary, colors.textSecondary]}
              />
            </View>
          </View>
        </Animated.View>

        <View style={styles.wordmark}>
          <Text style={styles.gravity}>GRAVITY</Text>
          <Text style={styles.hub}>HUB</Text>
        </View>
        <View style={[
          styles.statusPill,
          message ? styles.statusPillError : null,
        ]}>
          <Animated.View style={[
            styles.statusDot,
            message ? styles.statusDotError : null,
            {
              opacity: glow.interpolate({
                inputRange: [0, 1],
                outputRange: [0.55, 1],
              }),
            },
          ]} />
          <Text style={styles.statusText}>
            {message ? 'CONNECTION ISSUE' : 'INITIALIZING SYSTEM'}
          </Text>
        </View>
        {message ? (
          <View style={styles.messageGlass}>
            <Text style={styles.message}>{message}</Text>
          </View>
        ) : null}
      </Animated.View>

      {onRetry ? (
        <View style={styles.retryWrap}>
          <Button title="Try again" onPress={onRetry} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 24,
    backgroundColor: '#061827',
  },
  content: {
    alignItems: 'center',
  },
  deepGlow: {
    position: 'absolute',
    width: 420,
    height: 420,
    borderRadius: 210,
    top: '18%',
    alignSelf: 'center',
    backgroundColor: 'rgba(18, 100, 216, 0.10)',
  },
  orbOne: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    top: -150,
    right: -155,
    backgroundColor: 'rgba(25, 167, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.10)',
  },
  orbTwo: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    bottom: -170,
    left: -150,
    backgroundColor: 'rgba(67, 230, 245, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(67, 230, 245, 0.12)',
  },
  waveArcOne: {
    position: 'absolute',
    width: 520,
    height: 520,
    borderRadius: 260,
    top: '31%',
    right: -310,
    borderWidth: 1,
    borderColor: 'rgba(67, 230, 245, 0.11)',
  },
  waveArcTwo: {
    position: 'absolute',
    width: 390,
    height: 390,
    borderRadius: 195,
    bottom: -245,
    left: -205,
    borderWidth: 1,
    borderColor: 'rgba(25, 167, 255, 0.13)',
  },
  topReflection: {
    position: 'absolute',
    width: 130,
    height: 1,
    top: 74,
    alignSelf: 'center',
    backgroundColor: 'rgba(184, 244, 255, 0.18)',
  },
  sealWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.38,
    shadowRadius: 30,
    elevation: 12,
  },
  brandSeal: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(184, 244, 255, 0.42)',
    backgroundColor: 'rgba(13, 54, 83, 0.48)',
    overflow: 'hidden',
  },
  sealHighlight: {
    position: 'absolute',
    width: 90,
    height: 38,
    top: 10,
    borderRadius: 30,
    backgroundColor: 'rgba(184, 244, 255, 0.07)',
    transform: [{ rotate: '-18deg' }],
  },
  sealInner: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(67, 230, 245, 0.32)',
    backgroundColor: 'rgba(7, 31, 53, 0.58)',
  },
  wordmark: {
    alignItems: 'center',
    marginTop: 22,
  },
  gravity: {
    color: '#F7FCFF',
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '700',
    letterSpacing: 7,
  },
  hub: {
    color: '#43E6F5',
    fontSize: 48,
    lineHeight: 54,
    fontWeight: '800',
    letterSpacing: 9,
    textShadowColor: 'rgba(67, 230, 245, 0.48)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
  },
  statusPillError: {
    borderColor: 'rgba(184, 244, 255, 0.24)',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 8,
    backgroundColor: '#43E6F5',
    shadowColor: '#43E6F5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  statusDotError: {
    backgroundColor: '#19A7FF',
  },
  statusText: {
    color: '#B8F4FF',
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1.8,
  },
  messageGlass: {
    maxWidth: 340,
    marginTop: 18,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.20)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  message: {
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
    color: '#D5F7FF',
  },
  retryWrap: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 28,
  },
});