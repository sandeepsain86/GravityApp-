import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { companyApi, profileApi } from '../../api/resources';
import { AppBar } from '../../components/AppBar';
import { Glyph } from '../../components/Glyph';
import { ProfileForm } from '../../components/forms/ProfileForm';
import { TextField } from '../../components/TextField';
import { ProgressHeader } from '../../components/ProgressHeader';
import { Screen } from '../../components/Screen';
import { Avatar } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { ImagePreviewModal } from '../../components/ui/PhotoPreviewGrid';
import { ListItem } from '../../components/ui/ListItem';
import { Button } from '../../components/Button';
import { Banner } from '../../components/Banner';
import { ONBOARDING } from '../../constants/onboarding';
import { roleLabel } from '../../constants/catalog';
import { useCatalog } from '../../flows/useCatalog';
import { useCompanySites } from '../../flows/useCompanySites';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../theme/ThemeContext';
import { avatarUri } from '../../utils/avatar';
import { getErrorMessage } from '../../utils/errors';
import { pickProfilePhoto } from '../../utils/pickPhoto';
import { saveProfileAndRefresh } from '../../flows/saveProfile';

function readCompanies(data) {
  const companies = data && data.companies;
  if (companies == null) return { companies: [], invalid: false };
  if (!Array.isArray(companies)) return { companies: [], invalid: true };

  const validCompanies = companies.filter((item) => item
    && typeof item === 'object'
    && !Array.isArray(item)
    && (typeof item.id === 'string' || typeof item.id === 'number')
    && typeof item.companyName === 'string');
  return { companies: validCompanies, invalid: validCompanies.length !== companies.length };
}

export function ProfileScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const settings = route.name === 'ProfileSettings';
  const prefillName = route.params && route.params.fullName ? String(route.params.fullName) : '';
  const {
    user,
    company,
    onboardingStatus,
    refreshAccount,
    applyAccount,
    logout,
    newCompanyRegistration,
    verifyEmail,
    resendVerification,
  } = useAuth();
  const { colors, space, type, scheme } = useTheme();
  useCatalog('account_role');
  const { sites, error: sitesError } = useCompanySites();
  const [photoError, setPhotoError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoPreviewVisible, setPhotoPreviewVisible] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [companyError, setCompanyError] = useState('');
  const [switchingCompany, setSwitchingCompany] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [emailActionBusy, setEmailActionBusy] = useState(false);
  const [emailActionError, setEmailActionError] = useState('');
  const [emailActionMessage, setEmailActionMessage] = useState('');

  useEffect(() => {
    if (!settings) return undefined;
    let active = true;
    companyApi.mine()
      .then((data) => {
        if (active) {
          const result = readCompanies(data);
          setCompanies(result.companies);
          if (result.invalid) {
            setCompanyError('Could not show all companies because the server returned invalid company data.');
          }
        }
      })
      .catch((error) => {
        if (active) setCompanyError(getErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [settings]);

  async function onSubmit({ fullName, email, role, secondaryPhone }) {
    const body = { fullName, role, secondaryPhone };
    if (email) body.email = email.toLowerCase();
    const account = await saveProfileAndRefresh({
      saveProfile: () => (settings ? profileApi.update(body) : profileApi.create(body)),
      refreshAccount,
      applyAccount,
    });

    if (settings) {
      setEditingProfile(false);
      return;
    }
    if (!settings) {
      const complete = account.onboardingStatus === ONBOARDING.ONBOARDING_COMPLETED;
      if (complete) {
        if (newCompanyRegistration) navigation.navigate('OnboardingComplete');
        return;
      }
      navigation.navigate('CompanyDetails');
    }
  }

  async function selectCompany(nextCompany) {
    setSwitchingCompany(nextCompany.id);
    setCompanyError('');
    try {
      await companyApi.select(nextCompany.id);
      await refreshAccount();
      const data = await companyApi.mine();
      const result = readCompanies(data);
      setCompanies(result.companies);
      if (result.invalid) {
        setCompanyError('Could not show all companies because the server returned invalid company data.');
      }
    } catch (error) {
      setCompanyError(getErrorMessage(error));
    } finally {
      setSwitchingCompany('');
    }
  }

  async function onPickPhoto() {
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const image = await pickProfilePhoto();
      if (!image) return;
      await profileApi.avatar({ image });
      await refreshAccount();
    } catch (err) {
      setPhotoError(getErrorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  }

  async function onVerifyEmail() {
    const otp = emailOtp.trim();
    if (!/^\d{6}$/.test(otp)) {
      setEmailActionError('Enter the complete 6-digit verification code from your email.');
      return;
    }
    setEmailActionBusy(true);
    setEmailActionError('');
    setEmailActionMessage('');
    try {
      await verifyEmail(otp);
      setEmailOtp('');
      setEmailActionMessage('Your email has been verified.');
    } catch (error) {
      setEmailActionError(getErrorMessage(error));
    } finally {
      setEmailActionBusy(false);
    }
  }

  async function onResendVerification() {
    setEmailActionBusy(true);
    setEmailActionError('');
    setEmailActionMessage('');
    try {
      const result = await resendVerification();
      setEmailOtp('');
      if (result && result.alreadyVerified) {
        await refreshAccount();
      }
      setEmailActionMessage(result?.message || 'A new 6-digit verification code has been sent to your email.');
    } catch (error) {
      setEmailActionError(getErrorMessage(error));
    } finally {
      setEmailActionBusy(false);
    }
  }

  const fullName = prefillName || (user && (user.fullName || user.name)) || '';
  const phone = user && user.phone ? user.phone : '';
  const photo = avatarUri(user && user.avatarUrl);

  if (settings) {
    const contact = [phone, user && user.email].filter(Boolean).join(' · ');

    return (
      <Screen
        header={(
          <View style={[styles.profileHeader, { backgroundColor: colors.deepSurface, borderBottomColor: colors.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => navigation.goBack()}
              hitSlop={8}
              style={[styles.headerBack, { backgroundColor: colors.primary }]}
            >
              <Glyph name="back" color={colors.onAccent} size={20} />
            </Pressable>
            <View style={styles.headerCopy}>
              <Text style={[styles.headerEyebrow, { color: colors.primarySoft }]}>
                {company ? company.companyName : 'ACCOUNT CENTER'}
              </Text>
              <Text style={[type.heading, { color: colors.onDeepSurface }]}>
                {fullName || 'Profile & settings'}
              </Text>
            </View>
            <Glyph name="user" color={colors.primarySoft} size={24} />
          </View>
        )}
        headerColor={colors.background}
        statusBarStyle={scheme === 'dark' ? 'light-content' : 'dark-content'}
        contentGap={space.lg * 0.7}
      >
        <ImagePreviewModal
          visible={photoPreviewVisible}
          uri={photo}
          title={fullName ? `${fullName}'s profile photo` : 'Profile photo'}
          onClose={() => setPhotoPreviewVisible(false)}
        />
        <Card style={[styles.heroCard, { backgroundColor: colors.deepSurface, borderColor: colors.deepSurface }]}> 
          <View style={styles.photoWrap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={photo ? 'Preview profile photo' : 'Add profile photo'}
              onPress={() => (photo ? setPhotoPreviewVisible(true) : onPickPhoto())}
              disabled={photoBusy}
            >
              <Avatar name={fullName || 'You'} uri={photo} size={60} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              onPress={onPickPhoto}
              disabled={photoBusy}
              hitSlop={8}
              style={[styles.camera, { backgroundColor: colors.primary }]}
            >
              <Glyph name="camera" color={colors.textOnPrimary} size={16} />
            </Pressable>
          </View>
          <View style={styles.heroCopy}>
            <Text style={[type.display, { color: colors.onDeepSurface }]} accessibilityRole="header">
              {fullName || 'Your profile'}
            </Text>
            <Text style={[type.muted, { color: colors.primarySoft }]}>
              {roleLabel(user && user.role)}
            </Text>
            {user && user.email && !user.emailVerified ? (
              <Text style={[styles.pendingTag, { color: colors.warning, backgroundColor: colors.warningSurface }]}>
                Email verification pending
              </Text>
            ) : null}
          </View>
        </Card>
        {user && user.email && !user.emailVerified ? (
          <Card style={[styles.verificationCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[type.heading, { color: colors.text }]}>Verify your email</Text>
            <Text style={[type.small, { color: colors.textSecondary }]}>
              We sent a 6-digit verification code to {user.email}. Enter the code here to confirm your email.
            </Text>
            <TextField
              label="Email verification OTP"
              value={emailOtp}
              onChangeText={(value) => {
                setEmailOtp(value.replace(/\D/g, '').slice(0, 6));
                setEmailActionError('');
                setEmailActionMessage('');
              }}
              placeholder="Enter the 6-digit OTP"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="off"
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={6}
            />
            <Banner message={emailActionError} />
            <Button
              title="Verify email"
              onPress={onVerifyEmail}
              loading={emailActionBusy}
              disabled={!emailOtp.trim()}
            />
            <Button
              title="Resend verification email"
              onPress={onResendVerification}
              variant="outline"
              disabled={emailActionBusy}
            />
          </Card>
        ) : null}
        {emailActionMessage ? <Banner message={emailActionMessage} tone="success" /> : null}
        <Banner message={photoError} />
        <Banner message={companyError} />
        <Banner message={company && company.id ? sitesError : ''} />

        <View style={styles.infoSection}>
          <Text style={[type.label, { color: colors.textSecondary }]}>COMPANY DETAILS</Text>
          <View style={[styles.infoCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <InfoRow label="Company Name" value={company && company.companyName} />
            <InfoRow label="GST Number" value={company && (company.gstNumber || company.gst)} />
            <InfoRow label="Industry" value={company && company.industry} />
            <InfoRow label="Email" value={user && user.email} />
            <InfoRow label="Registered Mobile Number" value={phone} />
            <InfoRow label="Alternate Mobile Number" value={user && user.secondaryPhone} last />
          </View>
        </View>

        <View style={styles.infoSection}>
          <Text style={[type.label, { color: colors.textSecondary }]}>SAVED SITES</Text>
          <View style={[styles.infoCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            {sites.length ? sites.map((site, index) => (
              <View
                key={site.id}
                style={[styles.siteRow, index === sites.length - 1 && styles.lastRow]}
              >
                <Glyph name={site.isPrimary ? 'pin' : 'plant'} color={colors.accentText} size={19} />
                <View style={styles.siteCopy}>
                  <Text style={[type.heading, styles.siteName]}>
                    {site.siteName}{site.city ? ` — ${site.city}` : ''}
                  </Text>
                  <Text style={type.small}>
                    {site.fullAddress || site.address || site.city || 'Location not set'}
                  </Text>
                </View>
                {site.isPrimary ? (
                  <Text style={[styles.primaryTag, { color: colors.success, backgroundColor: colors.successSurface }]}>
                    Primary
                  </Text>
                ) : null}
              </View>
            )) : (
              <Text style={type.muted}>No sites saved yet.</Text>
            )}
          </View>
        </View>

        <View style={styles.profileActions}>
        <View style={styles.editableHeading}>
          <Text style={[type.label, { color: colors.textSecondary }]}>EDITABLE SECTIONS</Text>
          <Text style={type.small}>Choose what you want to update.</Text>
        </View>
        <ActionCard
          glyph="user"
          title={editingProfile ? 'Close profile' : 'My profile'}
          subtitle={contact || 'Add contact information'}
          onPress={() => setEditingProfile((current) => !current)}
          colors={colors}
          type={type}
          horizontal
          style={styles.profileActionWide}
        />
        <View style={styles.profileActionRow}>
          <ActionCard
            glyph="plant"
            title="Company"
            subtitle={company ? company.companyName : 'Add company details'}
            onPress={() => navigation.navigate('Company')}
            colors={colors}
            type={type}
            horizontal
            style={styles.profileActionHalf}
          />
          <ActionCard
            glyph="pin"
            title="Sites"
            subtitle={`${sites.length} saved · Add or edit locations`}
            onPress={() => navigation.navigate('SitesList')}
            colors={colors}
            type={type}
            horizontal
            style={styles.profileActionHalf}
          />
        </View>
        </View>
        {editingProfile ? (
          <Card style={styles.editCard}>
            <ProfileForm
              key={user ? `${user.id}-edit` : 'profile-edit'}
              initialName={fullName}
              initialEmail={user && user.email ? user.email : ''}
              initialPhone={phone}
              initialSecondaryPhone={user && user.secondaryPhone ? user.secondaryPhone : ''}
              submitLabel="Save changes"
              onSubmit={onSubmit}
            />
          </Card>
        ) : null}
        {companies.length > 1 ? (
          <View style={styles.companyList}>
            <Text style={type.heading}>Your companies</Text>
            {companies.map((item) => (
              <ListItem
                key={item.id}
                compact
                glyph="plant"
                title={item.companyName}
                subtitle={`${item.city || 'Location not set'}${item.id === switchingCompany ? ' · Switching…' : ''}`}
                onPress={item.isActive ? undefined : () => selectCompany(item)}
                showChevron={!item.isActive}
                trailing={item.isActive ? (
                  <Text style={[styles.actionText, { color: colors.success }]}>Active</Text>
                ) : null}
              />
            ))}
          </View>
        ) : null}
        <ListItem compact glyph="bell" title="Notifications" onPress={() => navigation.navigate('Notifications')} />
        <ListItem compact glyph="chat" title="Chats" onPress={() => navigation.navigate('ChatList')} />
        <ListItem compact glyph="cover" title="Help & Support" onPress={() => navigation.navigate('HelpSupport')} />
        <Button title="Logout" variant="danger" onPress={logout} />
      </Screen>
    );
  }

  return (
    <Screen
      header={(
        <AppBar title="Your Profile" />
      )}
    >
      <ProgressHeader
        status={newCompanyRegistration ? ONBOARDING.PROFILE_PENDING : onboardingStatus}
      />
      <Text style={type.display} accessibilityRole="header">About you</Text>
      <Text style={type.muted}>You can change this later in Settings</Text>
      <ProfileForm
        key={user ? `prefill-${user.id}` : 'profile-prefill'}
        initialName={prefillName || fullName}
        initialEmail={user && user.email ? user.email : ''}
        initialPhone={phone}
        initialRole={user && user.role ? user.role : 'SITE_ENGINEER'}
        submitLabel="Complete ›"
        onSubmit={onSubmit}
      />
    </Screen>
  );
}

function ActionCard({ glyph, title, subtitle, onPress, colors, type, horizontal = false, style }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.profileAction,
        horizontal && styles.profileActionHorizontal,
        style,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.actionPressed,
      ]}
    >
      <View style={[styles.profileActionIcon, { backgroundColor: colors.primaryLight }]}>
        <Glyph name={glyph} color={colors.primary} size={20} />
      </View>
      <View style={styles.profileActionCopy}>
        <Text style={[type.heading, styles.profileActionTitle, { color: colors.text }]}>
          {title}
        </Text>
        <Text style={[type.small, styles.profileActionSubtitle, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

function InfoRow({ label, value, last = false }) {
  const { colors, type } = useTheme();
  return (
    <View style={[styles.infoRow, { borderBottomColor: colors.border }, last && styles.lastRow]}>
      <Text style={[type.small, styles.infoLabel]}>{label}</Text>
      <Text style={[type.body, styles.infoValue]}>{value || '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  profileHeader: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.14)',
  },
  headerBack: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  heroCard: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  verificationCard: {
    gap: 12,
  },
  heroCopy: {
    flex: 1,
    gap: 4,
  },
  pendingTag: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    fontSize: 11,
    fontWeight: '700',
  },
  photoWrap: {
    position: 'relative',
  },
  camera: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontWeight: '700',
  },
  editCard: {
    minHeight: 0,
  },
  companyList: {
    gap: 10,
  },
  profileActions: {
    gap: 8,
  },
  profileAction: {
    minWidth: 0,
    minHeight: 58,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 9,
    borderWidth: 1,
    borderRadius: 13,
  },
  editableHeading: {
    gap: 2,
  },
  profileActionWide: {
    width: '100%',
  },
  profileActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  profileActionHalf: {
    flex: 1,
  },
  profileActionHorizontal: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileActionIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  profileActionTitle: {
    fontSize: 13,
  },
  profileActionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  profileActionSubtitle: {
    fontSize: 10,
    lineHeight: 14,
  },
  actionPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  infoSection: {
    gap: 8,
  },
  infoCard: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  infoRow: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#CBD5E1',
  },
  infoLabel: {
    flex: 1,
  },
  infoValue: {
    flex: 1.1,
    textAlign: 'right',
    fontWeight: '600',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  siteRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#CBD5E1',
  },
  siteCopy: {
    flex: 1,
    gap: 3,
  },
  siteName: {
    fontSize: 14,
  },
  primaryTag: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    fontSize: 11,
    fontWeight: '700',
  },
});
