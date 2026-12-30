import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../../components/AppButton';
import { AppTextInput } from '../../components/AppTextInput';
import { AuthHero } from '../../components/AuthHero';
import { ErrorMessage } from '../../components/ErrorMessage';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { theme } from '../../components/theme';
import { useAuth } from '../../providers/AuthProvider';
import { useRegistration } from '../../providers/RegistrationProvider';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import { launchCameraAsync } from '../../services/imagePicker';
import { readFileAsBase64 } from '../../services/fileStorage';
import { apiService } from '../../services/api';
import { sanitizeNameInput } from '../../utils/nameInput';

interface UserProfileSetupScreenProps {
  route: {
    params: {
      registrationId: string;
      mobile: string;
      partnerRole?: 'service_partner';
    };
  };
  navigation: any;
}

export const UserProfileSetupScreen: React.FC<UserProfileSetupScreenProps> = ({ route, navigation }) => {
  const { registrationId, mobile, partnerRole } = route.params;
  const { user, login } = useAuth();
  const { saveDraft } = useRegistration();
  const { setAvatarUri } = useUserPreferences();
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const choosePhoto = async () => {
    setError('');
    try {
      const result = await launchCameraAsync({ quality: 0.7, includeBase64: true });
      const asset = result.assets?.[0];
      if (!result.canceled && asset?.uri) {
        setProfilePhoto(asset.uri);
      }
    } catch (pickerError) {
      setError(pickerError instanceof Error ? pickerError.message : 'Could not take a profile photo.');
    }
  };

  const submit = async () => {
    const first = sanitizeNameInput(firstName).trim();
    const middle = sanitizeNameInput(middleName).trim();
    const last = sanitizeNameInput(lastName).trim();
    if (!profilePhoto) {
      setError('Take a profile photo to continue.');
      return;
    }
    if (!first || !last) {
      setError('First name and last name are required.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const fullName = [first, middle, last].filter(Boolean).join(' ');
      const encodedPhoto = await readFileAsBase64(profilePhoto);
      if (!encodedPhoto) throw new Error('Could not read your profile photo. Take it again.');
      const profilePhotoDataUrl = `data:image/jpeg;base64,${encodedPhoto}`;
      await apiService.updatePartnerProfile({
        fullName,
        profilePhoto: profilePhotoDataUrl,
      });
      await saveDraft({
        registrationId,
        mobile,
        partnerRole,
        currentStep: 1,
        personalDetails: {
          fullName,
          profilePhoto,
          dateOfBirth: '',
          address: '',
          emergencyContact: '',
        },
      });
      await setAvatarUri(profilePhotoDataUrl);
      await login(user?.token || '', {
        id: user?.id || '',
        mobile: user?.mobile || mobile,
        email: user?.email || '',
        role: user?.role,
        status: user?.status || 'pending',
        token: user?.token || '',
        refreshToken: user?.refreshToken || '',
        fullName: first,
      }, { name: 'Home' });
      navigation.replace('Home');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not save your profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LoadingOverlay visible={loading} text="Opening dashboard..." />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <AuthHero title="Your profile" subtitle="Take a profile photo and enter your name. You can complete the remaining application details from the dashboard." />
          <View style={styles.card}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={profilePhoto ? 'Retake profile photo' : 'Take profile photo'} onPress={choosePhoto} style={styles.photoButton}>
              {profilePhoto ? (
                <Image source={{ uri: profilePhoto }} style={styles.photo} />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Ionicons name="camera-outline" size={34} color={theme.colors.primary} />
                </View>
              )}
              <Text style={styles.photoText}>{profilePhoto ? 'Retake profile photo' : 'Take profile photo'}</Text>
            </TouchableOpacity>
            <AppTextInput label="First name" value={firstName} onChangeText={(value) => setFirstName(sanitizeNameInput(value))} placeholder="e.g. Rohit" autoCapitalize="words" />
            <AppTextInput label="Middle name (optional)" value={middleName} onChangeText={(value) => setMiddleName(sanitizeNameInput(value))} placeholder="e.g. Kumar" autoCapitalize="words" />
            <AppTextInput label="Last name" value={lastName} onChangeText={(value) => setLastName(sanitizeNameInput(value))} placeholder="e.g. Saini" autoCapitalize="words" />
            {error ? <ErrorMessage message={error} /> : null}
            <AppButton title="Submit & open dashboard" onPress={submit} loading={loading} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.authCanvas },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: theme.spacing.xl },
  card: { backgroundColor: theme.colors.mainCard, borderRadius: 24, padding: theme.spacing.xl, marginHorizontal: theme.spacing.md, marginTop: -18, ...theme.elevation.card },
  photoButton: { alignItems: 'center', marginBottom: theme.spacing.lg },
  photo: { width: 120, height: 120, borderRadius: 60 },
  photoPlaceholder: { width: 120, height: 120, borderRadius: 60, backgroundColor: theme.colors.primaryLight, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: theme.colors.primary, borderStyle: 'dashed' },
  photoText: { color: theme.colors.primary, fontSize: 13, fontWeight: '700', marginTop: 8 },
});
