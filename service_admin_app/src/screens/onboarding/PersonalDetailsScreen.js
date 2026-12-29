import { useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppBar } from '../../components/AppBar';
import { Banner } from '../../components/Banner';
import { BrandMark } from '../../components/BrandMark';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { useTheme } from '../../theme/ThemeContext';
import { getErrorMessage } from '../../utils/errors';
import { pickProfilePhoto } from '../../utils/pickPhoto';
import { profileApi } from '../../api/resources';
import { useAuth } from '../../hooks/useAuth';
import { saveProfileAndRefresh } from '../../flows/saveProfile';

const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u;

function cleanName(value) {
  return String(value || '').replace(/[^\p{L}\p{M}\s.'’-]/gu, '');
}

function validName(value) {
  const text = String(value || '').trim();
  return text.length >= 2 && text.length <= 120 && NAME_PATTERN.test(text);
}

export function PersonalDetailsScreen() {
  const navigation = useNavigation();
  const { applyAccount, refreshAccount } = useAuth();
  const { colors, type, radius } = useTheme();
  const [photo, setPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const firstRef = useRef(null);
  const middleRef = useRef(null);
  const lastRef = useRef(null);

  async function onTakePhoto() {
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const image = await pickProfilePhoto(true);
      if (!image) return;
      setPhoto(image);
    } catch (err) {
      setPhotoError(getErrorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  }

  async function onSubmit() {
    if (saving) return;
    setFieldError('');
    setError('');
    if (!validName(firstName)) {
      setFieldError('Enter a valid first name (letters only, at least 2 characters).');
      firstRef.current && firstRef.current.focus();
      return;
    }
    if (middleName.trim() && !validName(middleName)) {
      setFieldError('Enter a valid middle name (letters only).');
      middleRef.current && middleRef.current.focus();
      return;
    }
    if (!validName(lastName)) {
      setFieldError('Enter a valid last name (letters only, at least 2 characters).');
      lastRef.current && lastRef.current.focus();
      return;
    }
    if (!photo) {
      Alert.alert(
        'Add your profile photo',
        'A profile photo is required so our team can verify your account. Take a photo with your camera to continue.',
        [
          { text: 'Take photo', onPress: onTakePhoto },
          { text: 'Later', style: 'cancel' },
        ],
      );
      return;
    }
    setSaving(true);
    try {
      const fullName = [firstName, middleName, lastName].map((part) => part.trim()).filter(Boolean).join(' ');
      // Photo first so the avatar is already set when the profile is saved.
      try {
        await profileApi.avatar({ image: photo });
      } catch (_avatarError) {
        // The photo stays a local preview; the profile can still be saved.
      }
      // Save the profile right here and go straight to the dashboard.
      // Remaining details (company, sites, full profile) are collected in the
      // profile-pending popup on the dashboard — not as separate onboarding screens.
      const account = await saveProfileAndRefresh({
        saveProfile: () => profileApi.create({ fullName }),
        refreshAccount,
        applyAccount,
      });
      navigation.navigate('Dashboard');
      return account;
    } catch (err) {
      setError(err && err.message ? err.message : 'Could not save your profile. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      header={<AppBar title="Your Profile" />}
      footer={<Button title="Submit ›" onPress={onSubmit} />}
    >
      <View style={[styles.heroCard, { backgroundColor: colors.primaryLight, borderColor: colors.border }]}>
        <View style={[styles.brandSeal, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <BrandMark size="sm" />
        </View>
        <View style={styles.heroCopy}>
          <Text style={[styles.eyebrow, { color: colors.accentText }]}>PERSONAL DETAILS</Text>
          <Text style={type.display} accessibilityRole="header">About you</Text>
          <Text style={styles.heroDetail}>
            Add a profile photo and your name. You can update everything later in Profile &amp; settings.
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={photo ? 'Change profile photo' : 'Take profile photo'}
        onPress={onTakePhoto}
        disabled={photoBusy}
        style={[styles.photoHit, photoBusy && styles.photoBusy]}
      >
        {photo ? (
          <Image source={{ uri: photo }} style={styles.photoImage} />
        ) : (
          <>
            <Text style={styles.photoGlyph}>📷</Text>
            <Text style={[styles.photoHint, { color: colors.textSecondary }]}>
              Tap to take a photo with your camera
            </Text>
          </>
        )}
      </Pressable>
      <Banner message={photoError} />

      <Text style={[styles.fieldLabel, { color: colors.text }]}>First Name *</Text>
      <TextInput
        ref={firstRef}
        value={firstName}
        onChangeText={(value) => {
          setFirstName(cleanName(value));
          setFieldError('');
        }}
        placeholder="First name"
        placeholderTextColor={colors.placeholder}
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        onSubmitEditing={() => middleRef.current && middleRef.current.focus()}
        style={[styles.input, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text, borderRadius: radius.input }]}
      />

      <Text style={[styles.fieldLabel, { color: colors.text }]}>Middle Name</Text>
      <TextInput
        ref={middleRef}
        value={middleName}
        onChangeText={(value) => {
          setMiddleName(cleanName(value));
          setFieldError('');
        }}
        placeholder="Middle name (optional)"
        placeholderTextColor={colors.placeholder}
        autoCapitalize="words"
        returnKeyType="next"
        onSubmitEditing={() => lastRef.current && lastRef.current.focus()}
        style={[styles.input, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text, borderRadius: radius.input }]}
      />

      <Text style={[styles.fieldLabel, { color: colors.text }]}>Last Name *</Text>
      <TextInput
        ref={lastRef}
        value={lastName}
        onChangeText={(value) => {
          setLastName(cleanName(value));
          setFieldError('');
        }}
        placeholder="Last name"
        autoCapitalize="words"
        autoComplete="family-name"
        textContentType="familyName"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        style={[styles.input, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text, borderRadius: radius.input }]}
        placeholderTextColor={colors.placeholder}
      />
      {fieldError ? (
        <Text style={[styles.fieldError, { color: colors.danger }]} accessibilityLiveRegion="polite">
          {fieldError}
        </Text>
      ) : null}
      <Banner message={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    minHeight: 108,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 22,
    borderWidth: 1,
  },
  brandSeal: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  heroCopy: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  heroDetail: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  photoHit: {
    alignSelf: 'center',
    width: 128,
    height: 128,
    borderRadius: 64,
    marginTop: 8,
    marginBottom: 4,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    gap: 6,
  },
  photoBusy: {
    opacity: 0.6,
  },
  photoImage: {
    width: 128,
    height: 128,
    borderRadius: 64,
  },
  photoGlyph: {
    fontSize: 44,
  },
  photoHint: {
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 6,
  },
  fieldInput: {
    minHeight: 54,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  fieldError: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    marginTop: 6,
  },
  fieldSpacing: {
    marginTop: 12,
    marginBottom: 6,
  },
});
