import { useEffect, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { AuthCanvas } from '../../../components/AuthCanvas';
import { Glyph } from '../../../components/Glyph';
import { useTheme } from '../../../theme/ThemeContext';

export function WelcomeScreen() {
  const navigation = useNavigation();
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const { reduceMotion } = useTheme();
  const entrance = useRef(new Animated.Value(0)).current;
  const buttonFontSize = Math.round(Math.max(17, Math.min(21, screenWidth * 0.05)));
  const buttonHeight = Math.max(
    Math.round(Math.max(54, Math.min(64, screenWidth * 0.15))),
    Math.ceil(buttonFontSize * fontScale * 1.4 + 24),
  );

  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return;
    }
    Animated.timing(entrance, {
      toValue: 1,
      duration: 520,
      useNativeDriver: true,
    }).start();
  }, [entrance, reduceMotion]);

  const actionsStyle = {
    opacity: entrance,
    transform: [{
      translateY: entrance.interpolate({
        inputRange: [0, 1],
        outputRange: [14, 0],
      }),
    }],
  };

  return (
    <AuthCanvas
      variant="welcome"
      headline={'Service\nAdmin'}
      detail={'Manage Services.\nBuild a Better Society.'}
    >
      <Animated.View style={[styles.actions, actionsStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Get Started"
          accessibilityHint="Begin account registration"
          onPress={() => navigation.navigate('Register')}
          style={({ pressed }) => [
            styles.getStarted,
            {
              minHeight: buttonHeight,
              transform: [{ scale: pressed ? 0.985 : 1 }],
              opacity: pressed ? 0.92 : 1,
            },
          ]}
        >
          <View pointerEvents="none" style={styles.gradientStops}>
            {['#19A7FF', '#1264D8', '#155EDF'].map((color) => (
              <View key={color} style={[styles.gradientStop, { backgroundColor: color }]} />
            ))}
          </View>
          <Text style={[styles.getStartedText, { fontSize: buttonFontSize }]}>
            <Glyph name="arrow-forward" color="#FFFFFF" size={26 * fontScale} />
            {'  Get Started'}
          </Text>
        </Pressable>
        <View style={styles.signInContainer}>
          <View style={styles.divider} />
          <Text style={styles.signInText}>
            Already registered?{' '}
            <Text
              accessibilityRole="link"
              onPress={() => navigation.navigate('Login')}
              style={styles.signInAction}
            >
              Sign In
            </Text>
          </Text>
          <View style={styles.divider} />
        </View>
      </Animated.View>
    </AuthCanvas>
  );
}

const styles = StyleSheet.create({
  actions: {
    width: '100%',
    gap: 14,
  },
  getStarted: {
    position: 'relative',
    overflow: 'hidden',
    width: '100%',
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'stretch',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.58)',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.46,
    shadowRadius: 18,
    elevation: 10,
  },
  gradientStops: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  gradientStop: {
    flex: 1,
  },
  getStartedText: {
    width: '100%',
    color: '#FFFFFF',
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
    includeFontPadding: false,
  },
  signInContainer: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 2,
  },
  signInText: {
    color: '#B8D5E8',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  signInAction: {
    color: '#43E6F5',
    fontWeight: '800',
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(184, 244, 255, 0.18)',
  },
});
