import { useRef } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { BrandMark } from './BrandMark';
import { Glyph } from './Glyph';
import { FormNavigationProvider } from './forms/FormNavigation';

const HERO = require('../assets/hero-plant.jpg');
const WELCOME_HERO = require('../assets/welcome-industrial-hero.jpg');
const SKYLINE_BUILDINGS = require('../assets/skyline-buildings.png');

export function AuthCanvas({
  headline,
  kicker,
  detail,
  children,
  variant = 'sheet',
  footer = null,
  onBack,
}) {
  const insets = useSafeAreaInsets();
  const {
    height: windowHeight,
    width: windowWidth,
    fontScale,
  } = useWindowDimensions();
  const formScrollRef = useRef(null);
  const formScrollOffsetRef = useRef(0);
  const { colors, radius, scheme } = useTheme();
  const welcome = variant === 'welcome';
  const welcomeHeadline = (headline || 'Service\nAdmin').split('\n');
  const welcomeDetail = detail
    || 'Manage Services.\nBuild a Better Society.';
  const skylineHeight = Math.min((windowWidth - 44) / 3, windowHeight * 0.14);
  const welcomeButtonFontSize = Math.round(Math.max(17, Math.min(21, windowWidth * 0.05)));
  const welcomeButtonHeight = Math.max(
    Math.round(Math.max(54, Math.min(64, windowWidth * 0.15))),
    Math.ceil(welcomeButtonFontSize * fontScale * 1.4 + 24),
  );
  const welcomeSheetHeight = 17 + welcomeButtonHeight + 14 + 24
    + Math.ceil(20 * fontScale) + skylineHeight + Math.max(insets.bottom, 8);
  const welcomeHeadlineSize = Math.round(Math.max(36, Math.min(48, windowHeight * 0.06)));

  return (
    <View style={[styles.root, { backgroundColor: welcome ? colors.background : colors.deepSurface }]}>
      <StatusBar
        barStyle={welcome || scheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={welcome ? 'transparent' : colors.deepSurface}
        translucent={welcome}
      />
      {welcome ? (
        <View style={[styles.welcomeBackground, { backgroundColor: colors.background }]}>
          <View style={styles.welcomeHero}>
            <Image
              source={WELCOME_HERO}
              resizeMode="cover"
              style={StyleSheet.absoluteFillObject}
              accessible={false}
            />
            <View pointerEvents="none" style={[styles.welcomeVeil, { backgroundColor: colors.overlay }]} />
            <View
              style={[
                styles.welcomeContent,
                {
                  paddingTop: insets.top + 12,
                  paddingBottom: 20,
                },
              ]}
            >
              <View style={styles.welcomeTopRow}>
                {onBack ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                    onPress={onBack}
                    style={styles.welcomeBack}
                  >
                    <Glyph name="back" color={colors.onAccent} size={24} />
                  </Pressable>
                ) : <View style={styles.welcomeBackSpacer} />}
                <View style={styles.welcomeBrandRow}>
                  <BrandMark size="sm" />
                </View>
              </View>
              <View style={styles.welcomeCopy}>
                <View style={styles.welcomeOverlayCopy}>
                  <Text
                    style={[
                      styles.headline,
                      styles.welcomeHeadline,
                      {
                        color: colors.onAccent,
                        fontSize: welcomeHeadlineSize,
                        lineHeight: Math.round(welcomeHeadlineSize * 1.1),
                      },
                    ]}
                    accessibilityRole="header"
                  >
                    {welcomeHeadline[0]}
                    {welcomeHeadline.length > 1 ? (
                      <Text style={[styles.welcomeHeadlineAccent, { color: colors.accentText }]}>
                        {'\n'}
                        {welcomeHeadline.slice(1).join('\n')}
                      </Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.detail, styles.welcomeDetail, { color: colors.onAccent }]}>
                    {welcomeDetail}
                  </Text>
                </View>
              </View>
            </View>
          </View>
          <View
            style={[
              styles.welcomeSheet,
              {
                height: welcomeSheetHeight,
                paddingBottom: Math.max(insets.bottom, 8),
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <FormNavigationProvider bottomOffset={Math.max(insets.bottom, 8) + 8}>
              <View style={styles.welcomeActions}>{children}</View>
              <Skyline height={skylineHeight} />
            </FormNavigationProvider>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.hero}>
            <Image
              source={HERO}
              resizeMode="cover"
              style={StyleSheet.absoluteFillObject}
              accessible={false}
            />
            <View style={styles.veil} />
            <View style={[styles.heroInner, { paddingTop: insets.top + 12 }]}>
              <View style={styles.brandRow}>
                {onBack ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                    onPress={onBack}
                    style={styles.back}
                  >
                    <Glyph name="back" color={colors.text} size={22} />
                  </Pressable>
                ) : null}
                <BrandMark />
              </View>
              <View style={styles.heroCopy}>
                {kicker ? <Text style={[styles.kicker, { color: colors.primary }]}>{kicker}</Text> : null}
                {headline ? (
                  <Text style={[styles.headline, { color: colors.text }]} accessibilityRole="header">
                    {headline}
                  </Text>
                ) : null}
                {detail ? <Text style={[styles.detail, { color: colors.textSecondary }]}>{detail}</Text> : null}
              </View>
            </View>
          </View>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: colors.surface,
                  borderTopLeftRadius: radius.sheet,
                  borderTopRightRadius: radius.sheet,
                  paddingBottom: footer ? 8 : Math.max(insets.bottom, 16) + 8,
                },
              ]}
            >
              <FormNavigationProvider
                scrollRef={formScrollRef}
                scrollOffsetRef={formScrollOffsetRef}
                bottomOffset={Math.max(insets.bottom, 16) + (footer ? 72 : 16)}
              >
                <ScrollView
                  ref={formScrollRef}
                  onScroll={(event) => {
                    formScrollOffsetRef.current = Math.max(0, event.nativeEvent.contentOffset.y);
                  }}
                  scrollEventThrottle={16}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  bounces={false}
                  contentContainerStyle={styles.sheetBody}
                >
                  {children}
                </ScrollView>
                {footer ? (
                  <View style={{ paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 16) }}>
                    {footer}
                  </View>
                ) : null}
              </FormNavigationProvider>
            </View>
          </KeyboardAvoidingView>
        </>
      )}
    </View>
  );
}

function Skyline({ height }) {
  return (
    <Image
      source={SKYLINE_BUILDINGS}
      resizeMode="contain"
      accessible={false}
      pointerEvents="none"
      style={[styles.skyline, { height }]}
    />
  );
}

export function AuthSwitch({ lead, action, onPress }) {
  const { colors, type } = useTheme();
  return (
    <Text style={[type.body, styles.switchLine, { color: colors.textSecondary }]}>
      {lead}{' '}
      <Text
        accessibilityRole="link"
        onPress={onPress}
        style={[styles.switchAction, { color: colors.accentText }]}
      >
        {action}
      </Text>
    </Text>
  );
}

export function AuthSocial({ onApple, onGoogle, disabled = false }) {
  const { colors, radius, type } = useTheme();
  return (
    <View style={styles.social}>
      <View style={styles.orRow}>
        <View style={[styles.orLine, { backgroundColor: colors.border }]} />
        <Text style={[type.small, { color: colors.textTertiary }]}>Or continue with</Text>
        <View style={[styles.orLine, { backgroundColor: colors.border }]} />
      </View>
      <View style={styles.socialRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Apple"
          disabled={disabled}
          onPress={onApple}
          style={[styles.brandButton, { backgroundColor: colors.primary, borderRadius: radius.button, opacity: disabled ? 0.45 : 1 }]}
        >
          <Text style={[styles.mark, { color: colors.onAccent }]}>A</Text>
          <Text style={[type.button, { color: colors.onAccent }]}>Apple</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          disabled={disabled}
          onPress={onGoogle}
          style={[
            styles.lightButton,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
              borderRadius: radius.button,
              opacity: disabled ? 0.45 : 1,
            },
          ]}
        >
          <Text style={[styles.mark, { color: colors.text }]}>G</Text>
          <Text style={[type.button, { color: colors.text }]}>Google</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function FieldIcon({ name }) {
  const { colors } = useTheme();
  return (
    <View style={styles.fieldIcon}>
      <Glyph name={name} color={colors.textTertiary} size={18} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  hero: {
    minHeight: 250,
  },
  welcomeContent: {
    flex: 1,
    paddingHorizontal: 24,
    paddingBottom: 18,
  },
  welcomeBackground: {
    flex: 1,
    backgroundColor: '#071A36',
  },
  welcomeHero: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    overflow: 'hidden',
  },
  welcomeBack: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeBackSpacer: {
    width: 44,
    height: 44,
  },
  welcomeVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 24, 39, 0.58)',
    zIndex: 1,
  },
  welcomeTopRow: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  welcomeBrandRow: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.48)',
    backgroundColor: 'rgba(7, 31, 53, 0.72)',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  welcomeCopy: {
    flex: 1,
    width: '100%',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeOverlayCopy: {
    width: '100%',
    maxWidth: 350,
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.34)',
    backgroundColor: 'rgba(7, 31, 53, 0.74)',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 22,
    elevation: 10,
  },
  welcomeHeadline: {
    fontSize: 48,
    lineHeight: 52,
    width: '100%',
    marginTop: 0,
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.25)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 5,
  },
  welcomeHeadlineAccent: {
    color: '#47B9FF',
  },
  welcomeDetail: {
    fontSize: 18,
    lineHeight: 27,
    maxWidth: 320,
    fontWeight: '500',
    opacity: 1,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  welcomeSheet: {
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.42)',
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    paddingTop: 16,
    paddingHorizontal: 22,
    backgroundColor: 'rgba(7, 31, 53, 0.96)',
    shadowColor: '#43E6F5',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
  },
  welcomeActions: {
    width: '100%',
    gap: 14,
  },
  skyline: {
    width: '100%',
  },
  veil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  back: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInner: {
    paddingHorizontal: 24,
    paddingBottom: 48,
    minHeight: 260,
    justifyContent: 'space-between',
  },
  headline: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    maxWidth: 300,
    marginTop: 24,
  },
  heroCopy: {
    gap: 12,
    paddingBottom: 8,
  },
  kicker: {
    fontSize: 11,
    letterSpacing: 1.6,
    fontWeight: '700',
    opacity: 0.86,
  },
  headlinePhoto: {
    fontSize: 34,
    lineHeight: 40,
    maxWidth: 320,
  },
  detail: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    maxWidth: 320,
    opacity: 0.92,
  },
  sheet: {
    flex: 1,
    marginTop: -28,
  },
  sheetBody: {
    paddingHorizontal: 24,
    paddingTop: 28,
    gap: 16,
  },
  switchLine: {
    textAlign: 'center',
  },
  switchAction: {
    fontWeight: '700',
  },
  social: {
    gap: 12,
    marginTop: 4,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  orLine: {
    flex: 1,
    height: 1,
  },
  socialRow: {
    flexDirection: 'row',
    gap: 12,
  },
  brandButton: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  lightButton: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
  },
  mark: {
    fontSize: 16,
    fontWeight: '700',
  },
  fieldIcon: {
    marginRight: 8,
  },
});
