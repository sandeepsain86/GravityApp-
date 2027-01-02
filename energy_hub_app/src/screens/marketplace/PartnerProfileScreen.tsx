import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../providers/AuthProvider';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import { AppButton } from '../../components/AppButton';
import { goBackOrHome } from '../../components/AppHeader';
import { AppTextInput } from '../../components/AppTextInput';
import { isValidIndianMobile, normalizeIndianMobileInput, PhoneNumberInput } from '../../components/PhoneNumberInput';
import { SelectionCard } from '../../components/SelectionCard';
import { apiService } from '../../services/api';
import { launchCameraAsync } from '../../services/imagePicker';
import { readFileAsBase64 } from '../../services/fileStorage';
import { PincodeLocation, UserRole } from '../../types';
import { registerThemeStyles, theme } from '../../components/theme';
import { categorySkills, readSpecializationState, SpecializationCategoryMap } from './specializationProfile';
import { normalizeDateOfBirth, normalizeDateOfBirthInput } from '../../utils/dateOfBirth';
import { getContactNameError, getPersonNameError, sanitizeNameInput } from '../../utils/nameInput';
import {
  calculateProfileCompletion,
  ProfileCompletionData,
  ProfileCompletionItem,
} from '../../utils/profileCompletion';

/* Profile colors follow the active light or dark theme. */
const build_UI = () => ({
  red: theme.colors.error,
  redLight: theme.colors.errorLight,
  redText: theme.colors.errorDark,
  green: theme.colors.success,
  greenLight: theme.colors.successLight,
  greenText: theme.colors.successDark,
  blue: theme.colors.primary,
  blueLight: theme.colors.primaryLight,
  blueBorder: theme.colors.borderStrong,
  blueText: theme.colors.brandInk,
  amber: theme.colors.warning,
  amberText: theme.colors.warningDark,
  amberText2: theme.colors.warningDark,
  amberLight: theme.colors.warningLight,
  amberLine: theme.colors.border,
  purple: theme.colors.brandInk,
  purpleLight: theme.colors.primaryLight,
  text: theme.colors.mainText,
  text2: theme.colors.secondaryText,
  text3: theme.colors.textMuted,
  bd: theme.colors.border,
  bd2: theme.colors.borderStrong,
  bg: theme.colors.background,
  surface: theme.colors.surface,
});
let UI = build_UI();
registerThemeStyles(() => { UI = build_UI(); });


const SPECIALIZATION_LABELS: Record<string, string> = {
  electrician: 'Electrician',
  plcScada: 'PLC / SCADA',
  vfdDrives: 'VFD / Drives',
  panelMcc: 'Panel / MCC',
  cabling: 'Cabling',
  complianceAudit: 'Compliance & Audit',
  repairCenter: 'Repair Center',
  panelFabrication: 'Panel Fabrication',
};

interface ProfileData extends ProfileCompletionData {
  fullName?: string;
  businessName?: string;
  role?: string;
  city?: string;
  state?: string;
  yearsExperience?: number;
  rating?: number;
  ratingCount?: number;
  jobsCompleted?: number;
  status?: string;
  specializationStatus?: 'unsubmitted' | 'pending' | 'approved' | 'rejected';
  registrationId?: string | number | null;
  registrationStatus?: string | null;
  specializationDetails?: Record<string, { enabled?: boolean; skills?: string[] }>;
  serviceAreaDetails?: Array<{ name: string; pincode: string }>;
  roleAccounts?: Array<{ role: string; status: string; userId: number; registrationId?: number | null }>;
  profilePhoto?: string;
  verificationStatus?: string;
  specializations?: Record<string, { enabled?: boolean; skills?: string[] } | string>;
  documents?: Array<{ type?: string; fileName?: string; status?: string }>;
  mobile?: string;
  email?: string;
  dateOfBirth?: string;
  address?: string;
  emergencyContact?: string;
  emergencyContactName?: string;
  qualification?: string;
  qualificationDetails?: string;
  serviceArea?: string;
  serviceAreas?: string[];
  bankDetails?: {
    accountHolderName?: string;
    accountNumberMasked?: string;
    bankName?: string;
    ifscCode?: string;
  };
  isOnline?: boolean;
  isBusy?: boolean;
  partnerSince?: string;
  id?: string | number;
}

interface EditableServiceArea {
  clientId: string;
  name: string;
  pincode: string;
}

interface ServiceAreaLookup {
  pincode: string;
  locations: PincodeLocation[];
  loading: boolean;
  error: string;
}

const formatPincodeLocation = (location: PincodeLocation) => (
  [location.name, location.district, location.state].filter(Boolean).join(', ')
);

const savedAreaNames = (areas: EditableServiceArea[], exceptClientId?: string) => (
  areas
    .filter((area) => area.clientId !== exceptClientId && area.name.trim())
    .map((area) => area.name.trim())
);

const locationMatchesSavedArea = (location: PincodeLocation, names: string[]) => (
  names.some((name) => {
    const saved = name.toLowerCase();
    return saved === location.name.trim().toLowerCase()
      || saved === formatPincodeLocation(location).toLowerCase();
  })
);

const isRecord = (value: unknown): boolean =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const parseSavedServiceArea = (value: string) => {
  const label = value.trim();
  const match = /^(.*?)\s+\((\d{6})\)$/.exec(label);
  return { name: (match ? match[1] : label).trim(), pincode: match ? match[2] : '' };
};

export const PartnerProfileScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user, logout } = useAuth();
  const { avatarUri, setAvatarUri } = useUserPreferences();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [editingPersonal, setEditingPersonal] = useState(false);
  const [editingBusiness, setEditingBusiness] = useState(false);
  const [editingBank, setEditingBank] = useState(false);
  const [editingAreas, setEditingAreas] = useState(false);
  const [completionModalVisible, setCompletionModalVisible] = useState(false);
  const [profilePhotoPreviewVisible, setProfilePhotoPreviewVisible] = useState(false);
  const [celebrationVisible, setCelebrationVisible] = useState(false);
  const scrollRef = React.useRef<React.ElementRef<typeof ScrollView>>(null);
  const sectionOffsets = React.useRef<Record<string, number>>({});
  const previousCompletion = React.useRef<number | null>(null);
  const [personalDraft, setPersonalDraft] = useState({
    fullName: '',
    dateOfBirth: '',
    address: '',
    emergencyContact: '',
    emergencyContactName: '',
    qualificationDetails: '',
    businessName: '',
    bankName: '',
  });
  const [bankDraft, setBankDraft] = useState({
    bankName: '',
    accountNumber: '',
    ifscCode: '',
  });
  const [userServiceAreaDetails, setUserServiceAreaDetails] = useState<EditableServiceArea[]>([]);
  const [serviceAreaLookups, setServiceAreaLookups] = useState<Record<string, ServiceAreaLookup>>({});
  const serviceAreaIdCounter = React.useRef(0);
  const createEditableServiceAreas = (areas: Array<{ name?: string; pincode?: string }>): EditableServiceArea[] => (
    areas
      .filter((area, index, all) => all.findIndex((other) => (
        String(other.name || '').trim().toLowerCase() === String(area.name || '').trim().toLowerCase()
        && String(other.pincode || '').trim() === String(area.pincode || '').trim()
      )) === index)
      .map((area) => ({
        clientId: `service-area-${++serviceAreaIdCounter.current}`,
        name: area.name || '',
        pincode: String(area.pincode || ''),
      }))
  );
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  useFocusEffect(useCallback(() => {
    let active = true;
    apiService.getProfile()
      .then((response) => {
        if (active) {
          const loadedProfile = response?.data;
          if (!isRecord(loadedProfile)) {
            setProfile({
              mobile: user?.mobile,
              email: user?.email,
              role: user?.role,
              status: user?.status,
            });
            setProfileError('Could not load your profile details because the server returned invalid data.');
            return;
          }
          const profileCollections = [
            loadedProfile.documents,
            loadedProfile.roleAccounts,
            loadedProfile.serviceAreaDetails,
          ];
          const hasInvalidCollections = profileCollections.some((collection) => (
            collection != null
            && (!Array.isArray(collection) || collection.some((entry) => !isRecord(entry)))
          ));
          const serviceAreaDetails = Array.isArray(loadedProfile.serviceAreaDetails)
            ? loadedProfile.serviceAreaDetails.filter(isRecord)
            : [];
          const legacyServiceAreas = Array.isArray(loadedProfile.serviceAreas)
            ? loadedProfile.serviceAreas
            : typeof loadedProfile.serviceAreas === 'string'
              ? loadedProfile.serviceAreas.split(',')
              : [];
          const safeProfile = {
            ...loadedProfile,
            documents: Array.isArray(loadedProfile.documents)
              ? loadedProfile.documents.filter(isRecord)
              : [],
            roleAccounts: Array.isArray(loadedProfile.roleAccounts)
              ? loadedProfile.roleAccounts.filter(isRecord)
              : [],
            serviceAreaDetails: serviceAreaDetails.length
              ? serviceAreaDetails
              : legacyServiceAreas
                .filter((area: unknown): area is string => typeof area === 'string')
                .map(parseSavedServiceArea)
                .filter((area: { name: string }) => area.name),
          };
          setProfile(safeProfile);
          setProfileError(hasInvalidCollections
            ? 'Some profile details could not be displayed because the server returned invalid data.'
            : '');
          if (typeof safeProfile.profilePhoto === 'string' && safeProfile.profilePhoto) {
            void Promise.resolve()
              .then(() => setAvatarUri(safeProfile.profilePhoto))
              .catch(() => {
                if (active) setProfileError('Profile loaded, but the profile photo could not be saved on this device.');
              });
          }
          setUserServiceAreaDetails(createEditableServiceAreas(safeProfile.serviceAreaDetails));
          setPersonalDraft({
            fullName: safeProfile.fullName || '',
            dateOfBirth: safeProfile.dateOfBirth || '',
            address: safeProfile.address || '',
            emergencyContact: safeProfile.emergencyContact || '',
            emergencyContactName: safeProfile.emergencyContactName || '',
            qualificationDetails: safeProfile.qualificationDetails || safeProfile.qualification || '',
            businessName: safeProfile.businessName || '',
            bankName: safeProfile.bankDetails?.bankName || '',
          });
          setBankDraft({
            bankName: safeProfile.bankDetails?.bankName || '',
            accountNumber: '',
            ifscCode: '',
          });
        }
      })
      .catch((loadError: any) => {
        if (active) {
          setProfile({
            mobile: user?.mobile,
            email: user?.email,
            role: user?.role,
            status: user?.status,
          });
          setProfileError(
            loadError?.response?.data?.message
              || loadError?.message
              || 'Could not load your profile details. Pull the screen again or check your connection.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [setAvatarUri, user]));

  useEffect(() => {
    let active = true;
    const timers = userServiceAreaDetails
      .filter((area) => !area.name.trim() && /^\d{6}$/.test(area.pincode))
      .map((area) => setTimeout(async () => {
        setServiceAreaLookups((current) => ({
          ...current,
          [area.clientId]: { pincode: area.pincode, locations: [], loading: true, error: '' },
        }));
        try {
          const response = await apiService.lookupPincode(area.pincode);
          if (!active) return;
          const locations = Array.isArray(response.data?.locations) ? response.data.locations : [];
          const otherSavedNames = savedAreaNames(userServiceAreaDetails, area.clientId);
          const matchingLocation = locations.find((location) => locationMatchesSavedArea(location, otherSavedNames));
          const worksInLookedUpArea = otherSavedNames.length === 0 || Boolean(matchingLocation);
          setServiceAreaLookups((current) => ({
            ...current,
            [area.clientId]: {
              pincode: area.pincode,
              locations,
              loading: false,
              error: locations.length
                ? (worksInLookedUpArea
                  ? ''
                  : `You do not work in this PIN code area. You can select: ${otherSavedNames.join(', ')}.`)
                : 'No location was found for this PIN code.',
            },
          }));
          const selectedLocation = matchingLocation || (worksInLookedUpArea ? locations[0] : undefined);
          if (selectedLocation) {
            setUserServiceAreaDetails((current) => current.map((item) => (
              item.clientId === area.clientId && item.pincode === area.pincode && !item.name.trim()
                ? { ...item, name: selectedLocation.name }
                : item
            )));
          }
        } catch (lookupError: any) {
          if (active) {
            const otherSavedNames = savedAreaNames(userServiceAreaDetails, area.clientId);
            setServiceAreaLookups((current) => ({
              ...current,
              [area.clientId]: {
                pincode: area.pincode,
                locations: [],
                loading: false,
                error: `${lookupError.response?.data?.message || 'Could not look up this PIN code.'}${
                  otherSavedNames.length ? ` You can select: ${otherSavedNames.join(', ')}.` : ''
                }`,
              },
            }));
          }
        }
      }, 350));

    return () => {
      active = false;
      timers.forEach(clearTimeout);
    };
  }, [userServiceAreaDetails]);

  const specializationStateForCompletion = readSpecializationState(profile?.specializations, profile?.specializationDetails);
  const hasSpecialization = Object.values(specializationStateForCompletion.categories)
    .some((value) => value?.enabled || categorySkills(value).length > 0);
  const profilePhotoUri = profile?.profilePhoto || avatarUri || null;
  const completion = calculateProfileCompletion(
    profile,
    Boolean(profilePhotoUri),
    hasSpecialization,
  );

  React.useEffect(() => {
    if (loading || !profile) return;
    const previous = previousCompletion.current;
    if (previous !== null && previous < 100 && completion.percentage === 100) {
      setCelebrationVisible(true);
    }
    previousCompletion.current = completion.percentage;
  }, [completion.percentage, loading, profile]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: UI.bg }]}>
        <ActivityIndicator color={UI.blue} style={styles.loader} />
      </SafeAreaView>
    );
  }

  const roleLabel = theme_roleLabel(profile?.role || user?.role);
  const name = profile?.fullName || profile?.businessName || user?.mobile || 'Partner';
  const serviceAreaLocation = Array.isArray(profile?.serviceAreaDetails)
    ? profile.serviceAreaDetails.map((area) => area.name).filter(Boolean).join(', ')
    : '';
  const location = profile?.address
    || [profile?.city, profile?.state].filter(Boolean).join(', ')
    || serviceAreaLocation
    || 'Location not added';
  const experience = profile?.yearsExperience;
  const rating = Number(profile?.rating || 0);
  const ratingCount = Number(profile?.ratingCount || 0);
  const jobs = Number(profile?.jobsCompleted || 0);
  const effectiveStatus = profile?.registrationStatus && profile.registrationStatus !== 'draft'
    ? profile.registrationStatus
    : profile?.status || user?.status;
  const isApproved = effectiveStatus === 'approved';

  const specializationState = specializationStateForCompletion;
  const expertiseStatus = profile?.specializationStatus || specializationState.status || 'unsubmitted';
  const selectedExpertise = (categories: SpecializationCategoryMap) => Object.fromEntries(
    Object.entries(categories).filter(([, value]) => value?.enabled !== false && (value?.enabled || categorySkills(value).length > 0)),
  ) as SpecializationCategoryMap;
  const selectedCategories = selectedExpertise(specializationState.categories);
  const approvedExpertise: SpecializationCategoryMap = Object.keys(specializationState.approvedCategories).length
    ? selectedExpertise(specializationState.approvedCategories)
    : expertiseStatus === 'approved' ? selectedCategories : {};
  const pendingExpertise: SpecializationCategoryMap = expertiseStatus === 'pending' ? selectedCategories : {};
  const savedExpertise: SpecializationCategoryMap = !Object.keys(approvedExpertise).length && !Object.keys(pendingExpertise).length
    ? selectedCategories
    : {};
  const expertiseItems = (categories: SpecializationCategoryMap) => Object.entries(categories).flatMap(([key, value]) => {
    if (!value?.enabled && !categorySkills(value).length) return [];
    return [{ id: key, label: SPECIALIZATION_LABELS[key] || key.replace(/([a-z])([A-Z])/g, '$1 $2') }];
  });
  const defaultItems = [{ id: 'electrician', label: SPECIALIZATION_LABELS.electrician }];
  const approvedItems = expertiseItems(approvedExpertise).filter((item) => item.id !== 'electrician');
  const approvedIds = new Set(approvedItems.map((item) => item.id));
  const pendingItems = expertiseItems(pendingExpertise).filter((item) => item.id !== 'electrician' && !approvedIds.has(item.id));
  const savedItems = expertiseItems(savedExpertise).filter((item) => item.id !== 'electrician' && !approvedIds.has(item.id));
  const approvedPreview = approvedItems.slice(0, 1);
  const pendingPreview = pendingItems.slice(0, 1);
  const savedPreview = savedItems.slice(0, 1);
  const activeSpecializationCount = 1 + Object.entries(Object.keys(approvedExpertise).length ? approvedExpertise : savedExpertise)
    .filter(([key, value]) => key !== 'electrician' && (value.enabled || categorySkills(value).length)).length;
  const documents: Array<{ type?: string; fileName?: string; status?: string }> = Array.isArray(profile?.documents)
    ? profile.documents.filter(isRecord)
    : [];
  const serviceAreas: string[] = Array.isArray(profile?.serviceAreas)
    ? profile!.serviceAreas!
    : profile?.serviceArea
      ? String(profile.serviceArea).split(',').map((area) => area.trim()).filter(Boolean)
      : [];
  const bank = profile?.bankDetails || {};

  const currentRole = (profile?.role || user?.role || 'service_partner') as UserRole;
  const expertiseCardAccessibilityLabel = currentRole === 'supplier'
    ? 'Manage product categories'
    : [
      `Your expertise. Default specialization: ${defaultItems[0].label}.`,
      approvedItems.length
        ? `Approved specializations: ${approvedPreview.map((item) => item.label).join(', ')}${approvedItems.length > approvedPreview.length ? ` and ${approvedItems.length - approvedPreview.length} more` : ''}.`
        : '',
      pendingItems.length
        ? `${pendingItems.length} specialization${pendingItems.length === 1 ? '' : 's'} waiting for approval.`
        : '',
      'Tap to edit specializations and brands.',
    ].filter(Boolean).join(' ');
  const savedServiceAreaDetails = userServiceAreaDetails.map(({ clientId, ...area }) => area);
  const profileDirty = JSON.stringify(savedServiceAreaDetails) !== JSON.stringify(profile?.serviceAreaDetails || []);
  const saveServiceAreas = async (): Promise<boolean> => {
    setOpenCard('areas');
    setSaving(true);
    setProfileError('');
    try {
      const deduplicatedAreas = savedServiceAreaDetails.filter((area, index, all) => (
        all.findIndex((other) => (
          other.name.trim().toLowerCase() === area.name.trim().toLowerCase()
          && String(other.pincode).trim() === String(area.pincode).trim()
        )) === index
      ));
      if (!deduplicatedAreas.length) {
        throw new Error('Select at least one service area.');
      }
      if (deduplicatedAreas.some((area) => !area.name.trim() || !/^\d{6}$/.test(String(area.pincode).trim()))) {
        throw new Error('Each service area needs a name and a valid 6-digit PIN code.');
      }
      const saved = await apiService.updatePartnerProfile({ serviceAreaDetails: deduplicatedAreas });
      const savedData = saved?.data || {};
      const persistedAreas = Array.isArray(savedData.serviceAreaDetails)
        ? savedData.serviceAreaDetails
        : Array.isArray(savedData.serviceAreas) && savedData.serviceAreas.every(isRecord)
          ? savedData.serviceAreas
          : deduplicatedAreas;
      setProfile((current) => ({
        ...(current || {}),
        ...savedData,
        serviceAreaDetails: persistedAreas,
      }));
      setUserServiceAreaDetails(createEditableServiceAreas(persistedAreas));
      setOpenCard('areas');
      return true;
    } catch (saveError: any) {
      setProfileError(
        saveError.response?.data?.message
          || saveError.message
          || 'Could not save service areas. Please try again.',
      );
      return false;
    } finally {
      setSaving(false);
    }
  };
  const addServiceArea = () => {
    if (userServiceAreaDetails.length >= 50) {
      setProfileError('You can add up to 50 service areas.');
      return;
    }
    const clientId = `service-area-${++serviceAreaIdCounter.current}`;
    setOpenCard('areas');
    setUserServiceAreaDetails((current) => [...current, { clientId, name: '', pincode: '' }]);
  };
  const updateServiceArea = (clientId: string, field: 'name' | 'pincode', value: string) => {
    setUserServiceAreaDetails((current) => current.map((area) => {
      if (area.clientId !== clientId) return area;
      if (field === 'pincode') {
        return { ...area, pincode: value.replace(/\D/g, '').slice(0, 6), name: '' };
      }
      return { ...area, name: value };
    }));
    if (field === 'pincode') {
      setServiceAreaLookups((current) => {
        const next = { ...current };
        delete next[clientId];
        return next;
      });
    }
  };
  const removeServiceArea = (clientId: string) => {
    setUserServiceAreaDetails((current) => current.filter((area) => area.clientId !== clientId));
    setServiceAreaLookups((current) => {
      const next = { ...current };
      delete next[clientId];
      return next;
    });
  };
  const beginPersonalEdit = () => {
    setOpenCard('personal');
    setPersonalDraft((current) => ({
      ...current,
      fullName: profile?.fullName || '',
      dateOfBirth: profile?.dateOfBirth || '',
      address: profile?.address || '',
      emergencyContact: profile?.emergencyContact || '',
      emergencyContactName: profile?.emergencyContactName || '',
      qualificationDetails: profile?.qualificationDetails || profile?.qualification || '',
      businessName: profile?.businessName || '',
      bankName: profile?.bankDetails?.bankName || '',
    }));
    setEditingPersonal(true);
    setProfileError('');
  };
  const savePersonal = async () => {
    const fullNameError = getPersonNameError(personalDraft.fullName, 'Enter your full name.', 'Use letters only for your full name.');
    if (fullNameError) {
      setProfileError(fullNameError);
      return;
    }
    const contactNameError = getContactNameError(personalDraft.emergencyContactName, personalDraft.fullName);
    if (contactNameError) {
      setProfileError(contactNameError);
      return;
    }
    if (personalDraft.address.trim().length < 5) {
      setProfileError('Enter a complete address.');
      return;
    }
    const dateOfBirth = normalizeDateOfBirth(personalDraft.dateOfBirth);
    if (!dateOfBirth) {
      setProfileError('Enter a valid date of birth in YYYY-MM-DD or DD/MM/YYYY format.');
      return;
    }
    const emergencyContact = normalizeIndianMobileInput(personalDraft.emergencyContact);
    if (!isValidIndianMobile(emergencyContact)) {
      setProfileError('Enter a valid 10-digit Indian emergency contact mobile number.');
      return;
    }
    if (personalDraft.businessName.trim().length > 120) {
      setProfileError('Business name must be 120 characters or fewer.');
      return;
    }
    if (personalDraft.bankName.trim().length > 100) {
      setProfileError('Bank name must be 100 characters or fewer.');
      return;
    }
    setSaving(true);
    setProfileError('');
    try {
      const saved = await apiService.updatePartnerProfile({
        fullName: personalDraft.fullName.trim(),
        emergencyContactName: personalDraft.emergencyContactName.trim(),
        dateOfBirth,
        emergencyContact,
      });
      const savedData = saved?.data || {};
      setProfile((current) => ({
        ...(current || {}),
        ...savedData,
        fullName: savedData.fullName || personalDraft.fullName.trim(),
        dateOfBirth: savedData.dateOfBirth || dateOfBirth,
        address: savedData.address || personalDraft.address.trim(),
        emergencyContact: savedData.emergencyContact || emergencyContact,
        emergencyContactName: savedData.emergencyContactName || personalDraft.emergencyContactName.trim(),
        qualificationDetails: savedData.qualificationDetails ?? personalDraft.qualificationDetails,
        businessName: savedData.businessName ?? personalDraft.businessName.trim(),
        bankDetails: {
          ...(current?.bankDetails || {}),
          ...(savedData.bankDetails || {}),
          accountHolderName: savedData.bankDetails?.accountHolderName || savedData.fullName || personalDraft.fullName.trim(),
          bankName: savedData.bankDetails?.bankName ?? personalDraft.bankName.trim(),
        },
      }));
      setEditingPersonal(false);
      try {
        const refreshed = await apiService.getProfile();
        setProfile(refreshed.data || {});
      } catch (_refreshError) {
        // The write already succeeded; keep the locally applied saved value.
      }
    } catch (saveError: any) {
      setProfileError(saveError.response?.data?.message || 'Could not save personal details.');
    } finally {
      setSaving(false);
    }
  };
  const saveBusiness = async () => {
    if (!personalDraft.businessName.trim()) {
      setProfileError('Enter a business name.');
      return;
    }
    if (personalDraft.businessName.trim().length > 120) {
      setProfileError('Business name must be 120 characters or fewer.');
      return;
    }
    setSaving(true);
    setProfileError('');
    try {
      const saved = await apiService.updatePartnerProfile({
        businessName: personalDraft.businessName.trim(),
        qualificationDetails: personalDraft.qualificationDetails.trim(),
      });
      const savedData = saved?.data || {};
      setProfile((current) => ({
        ...(current || {}),
        ...savedData,
        businessName: savedData.businessName || personalDraft.businessName.trim(),
        qualificationDetails: savedData.qualificationDetails ?? personalDraft.qualificationDetails.trim(),
        qualification: savedData.qualification || personalDraft.qualificationDetails.trim(),
      }));
      setEditingBusiness(false);
    } catch (saveError: any) {
      setProfileError(saveError.response?.data?.message || 'Could not save business details.');
    } finally {
      setSaving(false);
    }
  };
  const chooseProfilePhoto = async () => {
    try {
      const result = await launchCameraAsync({ quality: 0.7, includeBase64: true });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const encodedPhoto = asset.base64 || (asset.uri ? await readFileAsBase64(asset.uri) : '');
        if (!encodedPhoto) {
          throw new Error('Could not read the camera photo. Please take the photo again.');
        }
        const mimeType = asset.mimeType?.toLowerCase() === 'image/png'
          ? 'image/png'
          : asset.mimeType?.toLowerCase() === 'image/webp'
            ? 'image/webp'
            : 'image/jpeg';
        const profilePhoto = `data:${mimeType};base64,${encodedPhoto}`;
        const saved = await apiService.updatePartnerProfile({ profilePhoto });
        const savedProfile = saved.data || saved;
        const savedPhoto = savedProfile.profilePhoto || profilePhoto;
        setProfile((current: any) => ({ ...current, profilePhoto: savedPhoto }));
        await setAvatarUri(savedPhoto);
      }
    } catch (pickerError) {
      setProfileError(pickerError instanceof Error ? pickerError.message : 'Could not take a profile photo.');
    }
  };
  const scrollToProfileSection = (section: string) => {
    const offset = sectionOffsets.current[section];
    if (offset !== undefined) {
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, offset - 12), animated: true }));
    }
  };
  const openRegistrationSection = (section: 'personal' | 'professional' | 'documents' | 'serviceArea') => {
    if (!profile?.registrationId
      || !['draft', 'needs_information', 'under_review', 'approved'].includes(profile.registrationStatus || '')
      || ['under_review', 'rejected', 'suspended'].includes(profile.registrationStatus || '')) {
      return false;
    }
    navigation.navigate('PersonalInfo', {
      registrationId: String(profile.registrationId),
      mobile: profile.mobile || user?.mobile || '',
      email: profile.email || user?.email || '',
      partnerRole: currentRole,
      initialSection: section,
      resumeFromProfile: true,
    });
    return true;
  };
  const openCompletionItem = (item: ProfileCompletionItem) => {
    setCompletionModalVisible(false);
    switch (item.id) {
      case 'photo':
        void chooseProfilePhoto();
        break;
      case 'personal':
        beginPersonalEdit();
        scrollToProfileSection('personal');
        break;
      case 'professional':
        beginPersonalEdit();
        scrollToProfileSection('personal');
        break;
      case 'specialization':
        navigation.navigate(currentRole === 'supplier' ? 'SupplierCatalog' : 'Specializations');
        break;
      case 'serviceArea':
        if (!openRegistrationSection('serviceArea')) {
          setOpenCard('areas');
          scrollToProfileSection('areas');
        }
        break;
      case 'bank':
        setOpenCard('bank');
        setBankDraft((current) => ({
          ...current,
          bankName: profile?.bankDetails?.bankName || '',
        }));
        scrollToProfileSection('bank');
        break;
      case 'documents':
        if (!openRegistrationSection('documents')) {
          setOpenCard('docs');
          scrollToProfileSection('docs');
        }
        break;
    }
  };
  const getInitial = (n: string) => n.slice(0, 2).toUpperCase();
  const displayValue = (value?: string | number | null) => value === undefined || value === null || value === '' ? 'Not provided' : String(value);
  const statusLabel = (effectiveStatus || 'under_review').replace(/_/g, String.fromCharCode(32));
  const documentStatusColor = (status?: string) => status === 'verified' || status === 'approved'
    ? UI.greenText
    : status === 'rejected'
      ? UI.red
      : UI.text3;
  const toggleCard = (key: string) => setOpenCard((current) => current === key ? null : key);
  const verifiedDocs = documents.filter((d) => d.status === 'verified' || d.status === 'approved').length;

  return (
    <View style={[styles.container, { backgroundColor: UI.bg }]}>
      {/* Sticky profile header with completion progress. */}
      <SafeAreaView edges={['top']} style={[styles.headerWrap, { backgroundColor: UI.surface }]}>
        <View style={[styles.tb, { borderBottomColor: UI.bd }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" disabled={completionModalVisible || celebrationVisible} onPress={() => goBackOrHome(navigation)} style={styles.tbSide}>
            <Text style={[styles.tbBack, { color: UI.red }]}>{'‹'}</Text>
          </TouchableOpacity>
          <Text style={[styles.tbTitle, { color: UI.text }]}>My Profile</Text>
          <ProfileCompletionGauge
            percentage={completion.percentage}
            accessibilityLabel={`Profile ${completion.percentage}% complete. Tap to see the remaining items.`}
            onPress={() => setCompletionModalVisible(true)}
            size={42}
            showCaption={false}
          />
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView style={styles.contentRegion} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >

        {/* ══ COMPACT hero — tight paddings so the card height stays small ══ */}
        <View style={[styles.hero, { borderBottomColor: UI.bd, backgroundColor: UI.surface }]}>
          <View style={styles.avatarWrap}>
            {profilePhotoUri ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="View profile photo"
                onPress={() => setProfilePhotoPreviewVisible(true)}
              >
                <Image
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel="Profile photo"
                  source={{ uri: profilePhotoUri }}
                  style={styles.avatarImage}
                />
              </Pressable>
            ) : (
              <View style={styles.avatarPlaceholder}><Text style={styles.avatarInitial}>{getInitial(name)}</Text></View>
            )}
            <TouchableOpacity
              onLayout={(event) => { sectionOffsets.current.specialization = event.nativeEvent.layout.y; }}
              accessibilityRole="button"
              accessibilityLabel="Take profile photo"
              onPress={chooseProfilePhoto}
              style={styles.avatarCamera}
            >
              <Ionicons name="camera" size={10} color="#fff" />
            </TouchableOpacity>
          </View>
          <View style={styles.heroCenter}>
            <Text style={[styles.heroName, { color: UI.text }]}>{name}</Text>
            <Text style={[styles.heroRole, { color: UI.text2 }]}>{roleLabel}</Text>
            <Text style={[styles.heroMeta, { color: UI.text3 }]} numberOfLines={1}>
              📍 {location}{experience ? `  •  ${experience} yrs` : ''}
            </Text>
          </View>
        </View>

        {profileError ? <Text style={styles.profileError}>{profileError}</Text> : null}

        {/* Verified / rating / status mini strip — single compact row */}
        <View style={styles.stripRow}>
          <View style={[styles.badge, { backgroundColor: isApproved ? UI.greenLight : UI.amberLight }]}>
            <Text style={[styles.badgeText, { color: isApproved ? UI.greenText : UI.amberText2 }]}>
              {isApproved ? '✓ Verified Partner' : `⏳ ${statusLabel}`}
            </Text>
          </View>
          {profile?.verificationStatus ? (
            <View style={[styles.badge, { backgroundColor: UI.blueLight }]}>
              <Text style={[styles.badgeText, { color: UI.blueText }]}>🔑 ID Verified</Text>
            </View>
          ) : null}
          <View
            accessibilityLabel={ratingCount > 0
              ? `Customer rating ${rating.toFixed(1)} out of 5 from ${ratingCount} reviews. ${jobs} completed jobs.`
              : `${jobs} completed jobs. No customer ratings yet.`}
            style={[styles.badge, styles.ratingBadge, { backgroundColor: UI.blueLight, borderColor: UI.blueBorder, borderWidth: 1 }]}
          >
            <View style={styles.ratingStars} accessible={false}>
              {Array.from({ length: 5 }, (_, index) => {
                const fill = Math.max(0, Math.min(1, rating - index));
                const tint = ratingCount > 0 ? theme.colors.warningDark : UI.text3;
                return (
                  <View key={index} style={styles.starLayers}>
                    <Text style={[styles.starLayer, { color: UI.bd2 }]} importantForAccessibility="no">★</Text>
                    {fill > 0 ? (
                      <View style={[styles.starClip, { width: `${fill * 100}%` }]} importantForAccessibility="no">
                        <Text style={[styles.starLayer, { color: tint }]} importantForAccessibility="no">★</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
            <Text style={[styles.badgeText, { color: UI.blueText }]}>
              {ratingCount > 0 ? `${rating.toFixed(1)} · ${ratingCount} ${ratingCount === 1 ? 'review' : 'reviews'}` : 'No ratings yet'}
              {` · ${jobs} jobs`}
            </Text>
          </View>
        </View>

        <View
          onLayout={(event) => { sectionOffsets.current.areas = event.nativeEvent.layout.y; }}
          style={[styles.card, { borderColor: UI.bd }]}
        >
          <TouchableOpacity
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Service areas"
            accessibilityState={{ expanded: openCard === 'areas' }}
            onPress={() => toggleCard('areas')}
            style={styles.cardHead}
          >
            <View style={[styles.cardIcon, { backgroundColor: UI.greenLight }]}><Ionicons name="map-outline" size={16} color={UI.greenText} /></View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTitle, { color: UI.text }]}>Service Areas</Text>
              <Text style={[styles.cardSub, { color: UI.text3 }]}>{userServiceAreaDetails.length ? `${userServiceAreaDetails.length} PIN-code areas` : serviceAreas.length ? `${serviceAreas.length} saved areas` : 'No areas added'}</Text>
            </View>
            <Ionicons name={openCard === 'areas' ? 'chevron-up' : 'chevron-forward'} size={16} color={UI.text3} />
          </TouchableOpacity>
          {openCard === 'areas' ? (
            <View style={styles.cardBody}>
              {editingAreas ? userServiceAreaDetails.map((area) => (
                <View key={area.clientId} style={styles.areaEditRow}>
                  <AppTextInput
                    label="Area / City"
                    value={area.name}
                    placeholder="e.g. Jaipur"
                    onChangeText={(value) => updateServiceArea(area.clientId, 'name', value)}
                  />
                  <AppTextInput
                    label="6-digit PIN code"
                    value={area.pincode}
                    placeholder="e.g. 302022"
                    onChangeText={(value) => updateServiceArea(area.clientId, 'pincode', value)}
                    keyboardType="numeric"
                    maxLength={6}
                  />
                  {serviceAreaLookups[area.clientId]?.pincode === area.pincode && serviceAreaLookups[area.clientId].loading ? (
                    <Text style={{ color: UI.text3, fontSize: 11 }}>Finding areas for {area.pincode}…</Text>
                  ) : null}
                  {serviceAreaLookups[area.clientId]?.pincode === area.pincode && serviceAreaLookups[area.clientId].error ? (
                    <Text style={styles.profileError}>
                      {serviceAreaLookups[area.clientId].error}
                      {' Enter the area name above to add this PIN without lookup.'}
                    </Text>
                  ) : null}
                  {serviceAreaLookups[area.clientId]?.pincode === area.pincode && serviceAreaLookups[area.clientId].locations.length ? (
                    <>
                      <Text style={{ color: UI.text3, fontSize: 11 }}>Select the area name for this PIN code:</Text>
                      <View style={styles.pinLocationOptions}>
                        {serviceAreaLookups[area.clientId].locations
                          .filter((location, locationIndex, locations) => locations.findIndex((other) => (
                            formatPincodeLocation(other).toLowerCase() === formatPincodeLocation(location).toLowerCase()
                          )) === locationIndex)
                          .map((location, locationIndex) => {
                          const locationLabel = formatPincodeLocation(location);
                          return (
                            <SelectionCard
                              key={`${area.clientId}-${location.pincode}-${locationLabel}-${locationIndex}`}
                              title={locationLabel}
                              value={location.name}
                              selected={area.name === location.name}
                              onPress={() => updateServiceArea(area.clientId, 'name', location.name)}
                            />
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                  <TouchableOpacity onPress={() => removeServiceArea(area.clientId)}><Text style={styles.removeArea}>Remove area</Text></TouchableOpacity>
                </View>
              )) : (
                userServiceAreaDetails.length
                  ? userServiceAreaDetails.map((area) => (
                    <DetailRow
                      key={area.clientId}
                      icon="location-outline"
                      label={area.name}
                      value={area.pincode}
                    />
                  ))
                  : serviceAreas.map((area, idx) => (
                    <Text key={`${area}-${idx}`} style={[styles.emptyCopy, { color: UI.text2 }]}>{area}</Text>
                  ))
              )}
              {!editingAreas ? (
                <AppButton title="Edit service areas" onPress={() => setEditingAreas(true)} variant="outline" />
              ) : (
                <>
                  <TouchableOpacity accessibilityRole="button" onPress={addServiceArea} style={styles.addAreaButton}><Text style={styles.addAreaText}>+ Add PIN-code area</Text></TouchableOpacity>
                  <AppButton title={saving ? 'Saving…' : 'Save service areas'} onPress={async () => {
                    if (await saveServiceAreas()) setEditingAreas(false);
                  }} loading={saving} disabled={!profileDirty} style={styles.saveProfileButton} />
                </>
              )}
              {profileError ? <Text style={styles.profileError}>{profileError}</Text> : null}
            </View>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>{currentRole === 'supplier' ? 'Product Categories' : 'Expertise'}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={expertiseCardAccessibilityLabel}
          activeOpacity={0.85}
          onPress={() => navigation.navigate(currentRole === 'supplier' ? 'SupplierCatalog' : 'Specializations')}
          style={styles.specializationCard}
        >
          <View style={styles.specializationHeader}>
            <View style={styles.specializationIcon}><Ionicons name="flash-outline" size={18} color={UI.greenText} /></View>
            <View style={styles.flexOne}>
              <Text style={[styles.specializationTitle, { color: UI.text }]}>Your expertise</Text>
              <Text style={[styles.specializationHint, { color: UI.text2 }]}>Choose skills for better job matching</Text>
            </View>
            <Text style={styles.specializationEdit}>Edit ›</Text>
          </View>
          <View style={styles.expertiseSection}>
            <View style={styles.expertiseHeading}>
              <Ionicons name="star" size={14} color={UI.greenText} />
              <Text style={[styles.expertiseHeadingText, { color: UI.greenText }]}>Default specialization</Text>
            </View>
            <View style={styles.chipWrap}>
              {defaultItems.map((item) => (
                <View key={item.id} style={styles.defaultTag}>
                  <Text style={styles.defaultTagText}>{item.label}</Text>
                </View>
              ))}
            </View>
          </View>
          {approvedItems.length ? (
            <View style={[styles.expertiseSection, styles.expertiseDivider]}>
              <View style={styles.expertiseHeading}>
                <Ionicons name="checkmark-circle" size={15} color={UI.amberText2} />
                <Text style={[styles.expertiseHeadingText, { color: UI.amberText2 }]}>Approved specializations</Text>
              </View>
              <View style={styles.chipWrap}>
                {approvedPreview.map((item) => (
                  <View key={item.id} style={styles.approvedTag}>
                    <Text style={styles.approvedTagText}>{item.label}</Text>
                  </View>
                ))}
                {approvedItems.length > approvedPreview.length ? (
                  <View style={styles.moreTag}><Text style={styles.moreTagText}>+{approvedItems.length - approvedPreview.length} more</Text></View>
                ) : null}
              </View>
            </View>
          ) : null}
          {pendingItems.length ? (
            <View style={[styles.expertiseSection, styles.expertiseDivider]}>
              <View style={styles.expertiseHeading}>
                <Ionicons name="time-outline" size={15} color={UI.amberText2} />
                <Text style={[styles.expertiseHeadingText, { color: UI.amberText2 }]}>Waiting for approval</Text>
              </View>
              <View style={styles.chipWrap}>
                {pendingPreview.map((item) => (
                  <View key={item.id} style={styles.pendingTag}>
                    <Text style={styles.pendingTagText}>{item.label}</Text>
                  </View>
                ))}
                {pendingItems.length > pendingPreview.length ? (
                  <View style={styles.moreTag}><Text style={styles.moreTagText}>+{pendingItems.length - pendingPreview.length} more</Text></View>
                ) : null}
              </View>
            </View>
          ) : null}
          {savedItems.length ? (
            <View style={[styles.expertiseSection, styles.expertiseDivider]}>
              <View style={styles.expertiseHeading}>
                <Ionicons name="add-circle-outline" size={15} color={UI.blueText} />
                <Text style={[styles.expertiseHeadingText, { color: UI.blueText }]}>Other selected specializations</Text>
              </View>
              <View style={styles.chipWrap}>
                {savedPreview.map((item) => (
                  <View key={item.id} style={styles.selectedTag}>
                    <Text style={styles.selectedTagText}>{item.label}</Text>
                  </View>
                ))}
                {savedItems.length > savedPreview.length ? (
                  <View style={styles.moreTag}><Text style={styles.moreTagText}>+{savedItems.length - savedPreview.length} more</Text></View>
                ) : null}
              </View>
            </View>
          ) : null}
          {!approvedItems.length && !pendingItems.length && !savedItems.length ? (
            <View style={styles.chipWrap}>
              <Text style={[styles.emptyCopy, { color: UI.text3 }]}>No additional specializations selected yet.</Text>
            </View>
          ) : null}
          <View style={styles.specializationFooter}>
            <Text style={[styles.specializationCaption, { color: UI.text2 }]}>
              {currentRole === 'supplier'
                ? `${activeSpecializationCount} product ${activeSpecializationCount === 1 ? 'category' : 'categories'} active`
                : approvedItems.length
                  ? `${activeSpecializationCount} active ${activeSpecializationCount === 1 ? 'specialization' : 'specializations'} · ${approvedItems.length} approved${pendingItems.length ? ` · ${pendingItems.length} pending` : ''}`
                  : pendingItems.length
                    ? `${pendingItems.length} ${pendingItems.length === 1 ? 'selection is' : 'selections are'} under review`
                    : savedItems.length
                      ? `${activeSpecializationCount} selected specializations`
                      : 'Choose expertise to improve job matching'}
            </Text>
          </View>
        </TouchableOpacity>

        {/* ══ PERSONAL & CONTACT — collapsed card, tap to open ══ */}
        <View
          onLayout={(event) => { sectionOffsets.current.personal = event.nativeEvent.layout.y; }}
          style={[styles.card, { borderColor: UI.bd }]}
        >
          <TouchableOpacity activeOpacity={0.85} accessibilityLabel="Personal details" onPress={() => toggleCard('personal')} style={styles.cardHead}>
            <View style={[styles.cardIcon, { backgroundColor: UI.blueLight }]}><Ionicons name="person-outline" size={16} color={UI.blueText} /></View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTitle, { color: UI.text }]}>Personal & Contact</Text>
              <Text style={[styles.cardSub, { color: UI.text3 }]}>{displayValue(profile?.mobile || user?.mobile)}</Text>
            </View>
            <Ionicons name={openCard === 'personal' ? 'chevron-up' : 'chevron-forward'} size={16} color={UI.text3} />
          </TouchableOpacity>
          {openCard === 'personal' ? (
            <View style={styles.cardBody}>
              {editingPersonal ? (
                <>
                  <AppTextInput label="Full name" value={personalDraft.fullName} onChangeText={(value) => setPersonalDraft((current) => ({ ...current, fullName: sanitizeNameInput(value) }))} autoCapitalize="words" />
                  <Text style={[styles.privacyNote, { color: UI.text3 }]}>This name is also used as the bank account holder name.</Text>
                  <AppTextInput label="Date of birth (YYYY-MM-DD)" value={personalDraft.dateOfBirth} onChangeText={(value) => setPersonalDraft((current) => ({ ...current, dateOfBirth: normalizeDateOfBirthInput(value) }))} maxLength={10} />
                  <AppTextInput label="Address" value={personalDraft.address} onChangeText={(value) => setPersonalDraft((current) => ({ ...current, address: value }))} multiline />
                  <AppTextInput
                    label="Emergency contact name"
                    value={personalDraft.emergencyContactName}
                    onChangeText={(value) => setPersonalDraft((current) => ({ ...current, emergencyContactName: sanitizeNameInput(value) }))}
                    placeholder="Person's name, not a phone number"
                    autoCapitalize="words"
                  />
                  <PhoneNumberInput
                    label="Emergency contact number"
                    value={personalDraft.emergencyContact}
                    onChangeText={(value) => setPersonalDraft((current) => ({ ...current, emergencyContact: normalizeIndianMobileInput(value) }))}
                  />
                  <AppButton title="Save personal details" onPress={savePersonal} loading={saving} />
                  <AppButton title="Cancel" onPress={() => setEditingPersonal(false)} variant="outline" />
                </>
              ) : (
                <>
                  <DetailRow icon="person-outline" label="Full name" value={displayValue(profile?.fullName)} />
                  <DetailRow icon="call-outline" label="Mobile" value={displayValue(profile?.mobile || user?.mobile)} />
                  <DetailRow icon="mail-outline" label="Email" value={displayValue(profile?.email || user?.email)} />
                  <DetailRow icon="calendar-outline" label="Date of birth" value={displayValue(profile?.dateOfBirth)} />
                  <DetailRow icon="location-outline" label="Address" value={displayValue(profile?.address)} />
                  <DetailRow icon="people-outline" label="Emergency contact name" value={displayValue(profile?.emergencyContactName)} />
                  <DetailRow icon="alert-circle-outline" label="Emergency contact number" value={displayValue(profile?.emergencyContact)} last />
                  <AppButton title="Edit personal details" onPress={beginPersonalEdit} variant="outline" />
                </>
              )}
            </View>
          ) : null}
        </View>

        {/* ══ BUSINESS & SERVICE — collapsed card ══ */}
        <View
          onLayout={(event) => { sectionOffsets.current.business = event.nativeEvent.layout.y; }}
          style={[styles.card, { borderColor: UI.bd }]}
        >
          <TouchableOpacity activeOpacity={0.85} accessibilityLabel="Business details" onPress={() => toggleCard('business')} style={styles.cardHead}>
            <View style={[styles.cardIcon, { backgroundColor: UI.purpleLight }]}><Ionicons name="business-outline" size={16} color={UI.purple} /></View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTitle, { color: UI.text }]}>Business & Service</Text>
              <Text style={[styles.cardSub, { color: UI.text3 }]}>{displayValue(profile?.businessName)}</Text>
            </View>
            <Ionicons name={openCard === 'business' ? 'chevron-up' : 'chevron-forward'} size={16} color={UI.text3} />
          </TouchableOpacity>
          {openCard === 'business' ? (
            <View style={styles.cardBody}>
              {editingBusiness ? (
                <>
                  <AppTextInput
                    label="Business name"
                    value={personalDraft.businessName}
                    onChangeText={(value) => setPersonalDraft((current) => ({ ...current, businessName: value }))}
                    maxLength={120}
                  />
                  <AppTextInput
                    label="Qualification details"
                    value={personalDraft.qualificationDetails}
                    onChangeText={(value) => setPersonalDraft((current) => ({ ...current, qualificationDetails: value }))}
                  />
                  <AppButton title="Save business details" onPress={saveBusiness} loading={saving} />
                  <AppButton title="Cancel" onPress={() => setEditingBusiness(false)} variant="outline" />
                </>
              ) : (
                <>
                  <DetailRow icon="business-outline" label="Business name" value={displayValue(profile?.businessName)} />
                  <DetailRow icon="school-outline" label="Qualification" value={displayValue(profile?.qualification)} />
                  <DetailRow icon="briefcase-outline" label="Experience" value={experience ? `${experience} years` : 'Not provided'} />
                  <DetailRow icon="ribbon-outline" label="Partner status" value={statusLabel} />
                  <DetailRow icon="time-outline" label="Partner since" value={profile?.partnerSince ? new Date(profile.partnerSince).toLocaleDateString('en-IN') : 'Not provided'} last />
                  <AppButton title="Edit business details" onPress={() => {
                    setPersonalDraft((current) => ({
                      ...current,
                      businessName: profile?.businessName || '',
                      qualificationDetails: profile?.qualificationDetails || profile?.qualification || '',
                    }));
                    setEditingBusiness(true);
                  }} variant="outline" />
                </>
              )}
            </View>
          ) : null}
        </View>

        {/* ══ BANKING & PAYOUT — collapsed card (example.html menu item) ══ */}
        <View
          onLayout={(event) => { sectionOffsets.current.bank = event.nativeEvent.layout.y; }}
          style={[styles.card, { borderColor: UI.bd }]}
        >
          <TouchableOpacity activeOpacity={0.85} accessibilityLabel="Bank and payout details" onPress={() => toggleCard('bank')} style={styles.cardHead}>
            <View style={[styles.cardIcon, { backgroundColor: UI.amberLight }]}><Ionicons name="server-outline" size={16} color={UI.amberText2} /></View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTitle, { color: UI.text }]}>Bank & Payout Details</Text>
              <Text style={[styles.cardSub, { color: UI.text3 }]}>{bank.accountNumberMasked ? `${bank.bankName || 'Bank'} · ${bank.accountNumberMasked}` : 'Not added'}</Text>
            </View>
            <Ionicons name={openCard === 'bank' ? 'chevron-up' : 'chevron-forward'} size={16} color={UI.text3} />
          </TouchableOpacity>
          {openCard === 'bank' ? (
            <View style={styles.cardBody}>
              <DetailRow icon="person-outline" label="Account holder (same as profile name)" value={displayValue(bank.accountHolderName || profile?.fullName)} />
              {bank.accountNumberMasked ? (
                editingBank ? (
                  <>
                    <DetailRow icon="card-outline" label="Account number" value={displayValue(bank.accountNumberMasked)} />
                    <DetailRow icon="business-outline" label="Bank" value={displayValue(bank.bankName)} />
                    <DetailRow icon="keypad-outline" label="IFSC" value={displayValue(bank.ifscCode)} last />
                    <Text style={[styles.privacyNote, { color: UI.text3 }]}>Account number and IFSC cannot be changed after they are added.</Text>
                    <AppTextInput
                      label="Bank name"
                      value={bankDraft.bankName}
                      onChangeText={(value) => setBankDraft((current) => ({ ...current, bankName: value }))}
                    />
                    <AppButton
                      title={saving ? 'Saving…' : 'Save bank name'}
                      loading={saving}
                      onPress={async () => {
                        setSaving(true);
                        setProfileError('');
                        try {
                          const saved = await apiService.updatePartnerProfile({ bankName: bankDraft.bankName.trim() });
                          setProfile((current) => ({ ...(current || {}), ...saved.data, bankDetails: saved.data?.bankDetails || current?.bankDetails }));
                          setEditingBank(false);
                        } catch (saveError: any) {
                          setProfileError(saveError.response?.data?.message || 'Could not save bank name.');
                        } finally {
                          setSaving(false);
                        }
                      }}
                    />
                    <AppButton title="Cancel" onPress={() => setEditingBank(false)} variant="outline" />
                  </>
                ) : (
                  <>
                    <DetailRow icon="card-outline" label="Account number" value={displayValue(bank.accountNumberMasked)} />
                    <DetailRow icon="business-outline" label="Bank" value={displayValue(bank.bankName)} />
                    <DetailRow icon="keypad-outline" label="IFSC" value={displayValue(bank.ifscCode)} last />
                    <AppButton title="Edit bank name" onPress={() => {
                      setBankDraft((current) => ({ ...current, bankName: bank.bankName || '' }));
                      setEditingBank(true);
                    }} variant="outline" />
                  </>
                )
              ) : (
                <>
                  <AppTextInput
                    label="Bank name"
                    value={bankDraft.bankName}
                    onChangeText={(value) => setBankDraft((current) => ({ ...current, bankName: value }))}
                  />
                  <AppTextInput
                    label="Account number"
                    value={bankDraft.accountNumber}
                    onChangeText={(value) => setBankDraft((current) => ({ ...current, accountNumber: value.replace(/\D/g, '').slice(0, 18) }))}
                    keyboardType="numeric"
                  />
                  <AppTextInput
                    label="IFSC code"
                    value={bankDraft.ifscCode}
                    onChangeText={(value) => setBankDraft((current) => ({ ...current, ifscCode: value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) }))}
                    autoCapitalize="characters"
                  />
                  <Text style={[styles.privacyNote, { color: UI.text3 }]}>Account number and IFSC can be added once only and will not be editable later.</Text>
                  <AppButton
                    title={saving ? 'Saving…' : 'Add payout account'}
                    loading={saving}
                    onPress={async () => {
                      if (!/^\d{9,18}$/.test(bankDraft.accountNumber)
                        || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankDraft.ifscCode)
                        || !bankDraft.bankName.trim()) {
                        setProfileError('Enter bank name, a 9–18 digit account number and a valid 11-character IFSC code.');
                        return;
                      }
                      setSaving(true);
                      setProfileError('');
                      try {
                        const saved = await apiService.updatePartnerProfile({
                          bankName: bankDraft.bankName.trim(),
                          accountNumber: bankDraft.accountNumber,
                          ifscCode: bankDraft.ifscCode,
                        });
                        setProfile((current) => ({ ...(current || {}), ...saved.data, bankDetails: saved.data?.bankDetails || current?.bankDetails }));
                        await apiService.getProfile().then((refreshed) => setProfile(refreshed.data || {})).catch(() => {});
                        setOpenCard('bank');
                      } catch (saveError: any) {
                        setProfileError(saveError.response?.data?.message || 'Could not save payout account.');
                      } finally {
                        setSaving(false);
                      }
                    }}
                  />
                </>
              )}
              {profileError ? <Text style={styles.profileError}>{profileError}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* ══ DOCUMENTS & CERTIFICATIONS — collapsed card ══ */}
        <TouchableOpacity
          onLayout={(event) => { sectionOffsets.current.docs = event.nativeEvent.layout.y; }}
          activeOpacity={0.85}
          accessibilityLabel="Documents"
          onPress={() => toggleCard('docs')}
          style={[styles.card, { borderColor: UI.bd }]}
        >
          <View style={styles.cardHead}>
            <View style={[styles.cardIcon, { backgroundColor: UI.greenLight }]}><Ionicons name="document-text-outline" size={16} color={UI.greenText} /></View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTitle, { color: UI.text }]}>Documents & Certifications</Text>
              <Text style={[styles.cardSub, { color: UI.text3 }]}>{documents.length ? `${verifiedDocs} verified · ${documents.length} total` : 'No documents uploaded'}</Text>
            </View>
            <Ionicons name={openCard === 'docs' ? 'chevron-up' : 'chevron-forward'} size={16} color={UI.text3} />
          </View>
          {openCard === 'docs' ? (
            <View style={styles.cardBody}>
              {documents.length > 0 ? documents.map((doc, idx) => (
                <View key={`${doc.type || 'document'}-${idx}`} style={[styles.docRow, idx === documents.length - 1 ? null : styles.rowLastBorder]}>
                  <Ionicons name={doc.status === 'verified' || doc.status === 'approved' ? 'ribbon' : 'document-text-outline'} size={17} color={documentStatusColor(doc.status)} />
                  <View style={styles.flexOne}>
                    <Text style={[styles.docName, { color: UI.text }]}>{doc.type?.replaceAll('_', ' ') || doc.fileName || 'Document'}</Text>
                    <Text style={[styles.docStatus, { color: documentStatusColor(doc.status) }]}>{(doc.status || 'pending').replaceAll('_', ' ')}</Text>
                  </View>
                  <Ionicons
                    name={doc.status === 'verified' || doc.status === 'approved' ? 'checkmark-circle' : doc.status === 'rejected' ? 'close-circle' : 'time-outline'}
                    size={17}
                    color={documentStatusColor(doc.status)}
                  />
                </View>
              )) : (
                <Text style={[styles.emptyCopy, { color: UI.text3 }]}>No documents are available on your profile yet.</Text>
              )}
              <AppButton
                title="Edit documents"
                onPress={() => {
                  if (!openRegistrationSection('documents')) {
                    setProfileError('Document editing will open after your registration is available.');
                  }
                }}
                variant="outline"
              />
            </View>
          ) : null}
        </TouchableOpacity>

        {/* ══ Menu — Help + Edit + Logout ══ */}
        <View style={[styles.menuBlock, { marginTop: 18 }]}>
          <MenuRow
            emoji="🔗"
            bg={UI.purpleLight}
            label="Referral program"
            sub="Share your link · 20% on up to 3 accepted services"
            onPress={() => navigation.navigate('Referrals')}
          />
          <MenuRow
            emoji="🎧"
            bg={UI.blueLight}
            label="Help & Support"
            sub="FAQs, contacts, payout queries and policies"
            onPress={() => navigation.navigate('HelpSupport')}
          />
          <MenuRow
            emoji="💬"
            bg={UI.blueLight}
            label="Chats"
            sub="Help and my job conversations"
            onPress={() => navigation.navigate('ChatList')}
          />
          <MenuRow
            emoji="🔒"
            bg={UI.redLight}
            label="Logout"
            onPress={logout}
            danger
            last
          />
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>
      </KeyboardAvoidingView>
      <ProfileCompletionModal
        visible={completionModalVisible}
        percentage={completion.percentage}
        pendingItems={completion.items.filter((item) => !item.complete)}
        onClose={() => setCompletionModalVisible(false)}
        onSelectItem={openCompletionItem}
      />
      <Modal
        visible={profilePhotoPreviewVisible && Boolean(profilePhotoUri)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setProfilePhotoPreviewVisible(false)}
      >
        <View style={styles.photoPreviewBackdrop}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close profile photo preview"
            onPress={() => setProfilePhotoPreviewVisible(false)}
            style={styles.photoPreviewClose}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {profilePhotoUri ? (
            <Image
              accessible
              accessibilityRole="image"
              accessibilityLabel="Profile photo preview"
              source={{ uri: profilePhotoUri }}
              resizeMode="contain"
              style={{ width: screenWidth, height: screenHeight }}
            />
          ) : null}
        </View>
      </Modal>
      {celebrationVisible ? (
        <CelebrationRain
          width={screenWidth}
          height={screenHeight}
          onComplete={() => setCelebrationVisible(false)}
        />
      ) : null}
    </View>
  );
};

const PROFILE_GAUGE_DOTS = 28;

const ProfileCompletionGauge: React.FC<{
  percentage: number;
  accessibilityLabel: string;
  onPress: () => void;
  size?: number;
  showCaption?: boolean;
}> = ({ percentage, accessibilityLabel, onPress, size = 58, showCaption = true }) => {
  const activeDots = Math.round((percentage / 100) * PROFILE_GAUGE_DOTS);
  const isComplete = percentage === 100;
  const dotSize = Math.max(3, size * 0.07);
  const center = size / 2;
  const radius = center - dotSize * 1.5;
  const activeColor = isComplete ? UI.green : UI.amber;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      activeOpacity={0.8}
      style={[styles.gaugeWrap, { width: size, height: showCaption ? undefined : size }]}
    >
      <View style={[styles.gaugeCircle, { width: size, height: size }]}>
        {Array.from({ length: PROFILE_GAUGE_DOTS }, (_, index) => {
          const angle = (index / PROFILE_GAUGE_DOTS) * Math.PI * 2 - Math.PI / 2;
          return (
            <View
              key={index}
              style={[
                styles.gaugeDot,
                {
                  width: dotSize,
                  height: dotSize,
                  borderRadius: dotSize / 2,
                  left: center + Math.cos(angle) * radius - dotSize / 2,
                  top: center + Math.sin(angle) * radius - dotSize / 2,
                  backgroundColor: index < activeDots ? activeColor : UI.bd,
                },
              ]}
            />
          );
        })}
        <Text style={[styles.gaugeValue, { color: isComplete ? UI.greenText : UI.text, fontSize: size * (isComplete ? 0.33 : 0.24) }]}>
          {isComplete ? '😄' : `${percentage}%`}
        </Text>
      </View>
      {showCaption ? <Text style={[styles.gaugeCaption, { color: UI.text3 }]}>Profile</Text> : null}
    </TouchableOpacity>
  );
};

const ProfileCompletionModal: React.FC<{
  visible: boolean;
  percentage: number;
  pendingItems: ProfileCompletionItem[];
  onClose: () => void;
  onSelectItem: (item: ProfileCompletionItem) => void;
}> = ({ visible, percentage, pendingItems, onClose, onSelectItem }) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.completionBackdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={styles.completionModal}>
        <View style={styles.completionModalHeader}>
          <View style={styles.completionModalHeading}>
            <Text style={[styles.completionTitle, { color: UI.text }]}>Profile completeness</Text>
            <Text style={[styles.completionSubtitle, { color: UI.text2 }]}>
              {percentage}% complete · {pendingItems.length} {pendingItems.length === 1 ? 'item' : 'items'} left
            </Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.completionClose}>
            <Ionicons name="close" size={20} color={UI.text2} />
          </TouchableOpacity>
        </View>
        {pendingItems.length ? (
          <>
            <Text style={[styles.completionHint, { color: UI.text3 }]}>Tap an item to open that section.</Text>
            {pendingItems.map((item) => (
              <TouchableOpacity
                key={item.id}
                accessibilityRole="button"
                onPress={() => onSelectItem(item)}
                activeOpacity={0.8}
                style={[styles.completionItem, { borderTopColor: UI.bd }]}
              >
                <View style={[styles.completionItemIcon, { backgroundColor: UI.amberLight }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={UI.amberText2} />
                </View>
                <Text style={[styles.completionItemText, { color: UI.text }]}>{item.title}</Text>
                <Ionicons name="chevron-forward" size={18} color={UI.text3} />
              </TouchableOpacity>
            ))}
          </>
        ) : (
          <View style={styles.completionDone}>
            <Text style={styles.completionSmile}>😄</Text>
            <Text style={[styles.completionDoneTitle, { color: UI.greenText }]}>Your profile is complete!</Text>
            <Text style={[styles.completionHint, { color: UI.text3 }]}>Great work — your profile is ready.</Text>
          </View>
        )}
      </View>
    </View>
  </Modal>
);

const RAIN_COLORS = ['#EA4335', '#4285F4', '#FBBC05', '#34A853', '#9B59B6', '#FF7A59'];

const CelebrationRain: React.FC<{ width: number; height: number; onComplete: () => void }> = ({
  width,
  height,
  onComplete,
}) => {
  const progressValues = React.useRef(RAIN_COLORS.map(() => new Animated.Value(0))).current;
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  React.useEffect(() => {
    const animations = progressValues.map((progress, index) => Animated.timing(progress, {
      toValue: 1,
      duration: 1700 + (index % 5) * 120,
      delay: (index % 6) * 90,
      useNativeDriver: true,
    }));
    animations.forEach((animation) => animation.start());
    const timeout = setTimeout(() => onCompleteRef.current(), 2600);

    return () => {
      clearTimeout(timeout);
      animations.forEach((animation) => animation.stop());
    };
  }, [height, progressValues]);

  return (
    <View pointerEvents="none" style={styles.celebrationRain}>
      {progressValues.map((progress, index) => (
        <Animated.View
          key={index}
          style={[
            styles.confettiPiece,
            {
              left: (index * 47 + 13) % Math.max(1, width - 10),
              backgroundColor: RAIN_COLORS[index],
              opacity: progress.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0.35] }),
              transform: [
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-24, height + 24] }) },
                { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 + index * 45}deg`] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
};

/* Menu row — mockup .menu-row: 34px tinted emoji chip + chevron */
const MenuRow: React.FC<{
  emoji: string;
  bg: string;
  label: string;
  sub?: string;
  onPress: () => void;
  danger?: boolean;
  last?: boolean;
}> = ({ emoji, bg, label, sub, onPress, danger = false, last = false }) => (
  <TouchableOpacity accessibilityRole="button" onPress={onPress} activeOpacity={0.85} style={[styles.menuRow, last ? null : styles.menuRowBorder, { borderBottomColor: UI.bd }]}>
    <View style={[styles.micon, { backgroundColor: bg }]}><Text style={styles.miconText}>{emoji}</Text></View>
    <View style={styles.flexOne}>
      <Text style={[styles.mlabel, { color: danger ? UI.red : UI.text }]}>{label}</Text>
      {sub ? <Text style={[styles.msub, { color: UI.text3 }]}>{sub}</Text> : null}
    </View>
    <Text style={[styles.marr, { color: UI.text3 }]}>›</Text>
  </TouchableOpacity>
);

/* Detail row — hairline separated label/value pair inside expanded cards */
const DetailRow: React.FC<{
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  last?: boolean;
}> = ({ icon, label, value, last = false }) => (
  <View style={[styles.detailRow, { borderBottomColor: UI.bd }, last && styles.rowLast]}>
    <Ionicons name={icon} size={16} color={UI.blue} style={styles.detailIcon} />
    <View style={styles.flexOne}>
      <Text style={[styles.detailLabel, { color: UI.text2 }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: UI.text }]}>{value}</Text>
    </View>
  </View>
);

const theme_roleLabel = (role?: string) => ({
  service_partner: 'Service Partner',
  repairing_partner: 'Repairing Partner',
  panel_maker: 'Panel Maker',
  supplier: 'Supplier',
}[role || 'service_partner'] || 'Partner');

const build_styles = () => StyleSheet.create({
  container: { flex: 1 },
  contentRegion: { flex: 1 },
  loader: { marginTop: 60 },
  flexOne: { flex: 1 },

  headerWrap: { backgroundColor: UI.surface },
  tb: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 18, borderBottomWidth: 1 },
  tbSide: { width: 36, height: 38, alignItems: 'center', justifyContent: 'center' },
  tbBack: { fontSize: 25, fontWeight: '700', marginTop: -3 },
  tbTitle: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '700' },

  page: { paddingBottom: 112 },

  /* COMPACT hero — horizontal layout: 64px avatar + text block, tight padding */
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 14, paddingBottom: 14, paddingHorizontal: 18, borderBottomWidth: 1, backgroundColor: UI.surface },
  avatarWrap: { position: 'relative' },
  avatarPlaceholder: { width: 64, height: 64, borderRadius: 32, backgroundColor: UI.blueLight, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 22, fontWeight: '800', color: UI.blueText },
  avatarImage: { width: 64, height: 64, borderRadius: 32 },
  photoPreviewBackdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.94)', alignItems: 'center', justifyContent: 'center' },
  photoPreviewClose: { position: 'absolute', top: 44, right: 18, zIndex: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatarCamera: { position: 'absolute', bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: UI.red, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heroCenter: { flex: 1, minWidth: 0 },
  heroName: { fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  heroRole: { fontSize: 12.5, fontWeight: '500', marginTop: 2 },
  heroMeta: { fontSize: 11.5, fontWeight: '500', marginTop: 3 },
  gaugeWrap: { width: 58, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  gaugeCircle: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center' },
  gaugeDot: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
  gaugeValue: { fontSize: 14, fontWeight: '800' },
  gaugeCaption: { fontSize: 9, fontWeight: '700', marginTop: -1 },

  completionBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', alignItems: 'center', padding: 22 },
  completionModal: { width: '100%', maxWidth: 420, borderRadius: 18, backgroundColor: UI.surface, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 10 },
  completionModalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  completionModalHeading: { flex: 1 },
  completionTitle: { fontSize: 18, fontWeight: '800' },
  completionSubtitle: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  completionClose: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: UI.bg },
  completionHint: { fontSize: 12, lineHeight: 18, marginBottom: 8 },
  completionItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth },
  completionItemIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  completionItemText: { flex: 1, fontSize: 13, fontWeight: '700' },
  completionDone: { alignItems: 'center', paddingVertical: 16 },
  completionSmile: { fontSize: 42, marginBottom: 6 },
  completionDoneTitle: { fontSize: 16, fontWeight: '800' },
  celebrationRain: { ...StyleSheet.absoluteFill, zIndex: 20, overflow: 'hidden' },
  confettiPiece: { position: 'absolute', top: 0, width: 8, height: 13, borderRadius: 2 },

  /* mini badge strip below the hero */
  stripRow: { flexDirection: 'row', gap: 8, marginTop: 12, paddingHorizontal: 18, flexWrap: 'wrap' },
  ratingBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  ratingStars: { flexDirection: 'row', gap: 1 },
  starLayers: { width: 12, height: 14 },
  starLayer: { fontSize: 12, lineHeight: 14, textAlign: 'center' },
  starClip: { position: 'absolute', left: 0, top: 0, height: 14, overflow: 'hidden' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },

  /* Collapsible info cards */
  card: { backgroundColor: UI.surface, borderWidth: 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginTop: 12, marginHorizontal: 18 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  cardIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '600' },
  cardSub: { fontSize: 11.5, fontWeight: '500', marginTop: 2 },
  cardBody: { marginTop: 12, paddingTop: 2 },
  privacyNote: { fontSize: 11, marginTop: 8 },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  expertiseSection: { gap: 8 },
  expertiseDivider: { borderTopWidth: 1, borderTopColor: UI.bd, marginTop: 12, paddingTop: 12 },
  expertiseHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  expertiseHeadingText: { fontSize: 11.5, fontWeight: '800' },
  defaultTag: { backgroundColor: UI.greenLight, borderColor: UI.green, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  defaultTagText: { fontSize: 12, fontWeight: '700', color: UI.greenText },
  approvedTag: { backgroundColor: UI.amberLight, borderColor: UI.amber, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  approvedTagText: { fontSize: 12, fontWeight: '700', color: UI.amberText2 },
  pendingTag: { backgroundColor: UI.amberLight, borderColor: UI.amber, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  pendingTagText: { fontSize: 12, fontWeight: '700', color: UI.amberText2 },
  selectedTag: { backgroundColor: UI.blueLight, borderColor: UI.blueBorder, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  selectedTagText: { fontSize: 12, fontWeight: '700', color: UI.blueText },
  moreTag: { backgroundColor: UI.bg, borderColor: UI.bd2, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  moreTagText: { fontSize: 11, fontWeight: '700', color: UI.text2 },
  sectionTitle: { marginHorizontal: 18, marginTop: 18, marginBottom: 8, color: UI.text2, fontSize: 11, fontWeight: '800', letterSpacing: 0.55, textTransform: 'uppercase' },
  specializationCard: { backgroundColor: UI.surface, borderWidth: 1.5, borderColor: UI.green, borderRadius: 14, padding: 14, marginHorizontal: 18, marginBottom: 2, gap: 12 },
  specializationHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  specializationIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: UI.greenLight },
  specializationTitle: { fontSize: 14, fontWeight: '800' },
  specializationHint: { fontSize: 11, marginTop: 2 },
  specializationEdit: { color: UI.greenText, fontSize: 13, fontWeight: '800' },
  specializationFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  specializationCaption: { flex: 1, fontSize: 12, lineHeight: 17 },

  docRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1 },
  docName: { fontSize: 13, fontWeight: '700' },
  docStatus: { fontSize: 11, marginTop: 1, fontWeight: '500' },

  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
  detailIcon: { marginTop: 2, width: 18 },
  detailLabel: { fontSize: 11, fontWeight: '600', marginBottom: 2 },
  detailValue: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  emptyCopy: { fontSize: 13, paddingVertical: 6 },

  profileError: { fontSize: 11.5, fontWeight: '600', color: UI.red, marginHorizontal: 18, marginTop: 10 },

  areaEditRow: { gap: 8, marginBottom: 12 },
  pinLocationOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  removeArea: { fontSize: 12, fontWeight: '700', color: UI.red, alignSelf: 'flex-end', paddingVertical: 4 },
  addAreaButton: { alignSelf: 'flex-start', borderWidth: 1.5, borderColor: UI.blue, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, marginTop: 4 },
  addAreaText: { fontSize: 12.5, fontWeight: '700', color: UI.blueText },
  saveProfileButton: { marginTop: 12 },

  /* menu list */
  menuBlock: { backgroundColor: UI.surface, borderWidth: 1, borderColor: UI.bd, borderRadius: 12, overflow: 'hidden', marginHorizontal: 18 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 13, paddingHorizontal: 18, borderBottomWidth: 1 },
  menuRowBorder: { borderBottomWidth: 1 },
  micon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  miconText: { fontSize: 15 },
  mlabel: { fontSize: 14, fontWeight: '600' },
  msub: { fontSize: 11, marginTop: 2 },
  marr: { fontSize: 18, fontWeight: '600' },
  rowLast: { borderBottomWidth: 0 },
  rowLastBorder: { borderBottomWidth: 1 },
  bottomSpacer: { height: 24 },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });
