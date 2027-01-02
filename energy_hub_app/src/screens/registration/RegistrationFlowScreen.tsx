import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { errorCodes, isErrorWithCode, keepLocalCopy, pick, types } from '@react-native-documents/picker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../../components/AppButton';
import { AppHeader } from '../../components/AppHeader';
import { AppTextInput } from '../../components/AppTextInput';
import { ErrorMessage } from '../../components/ErrorMessage';
import { isValidIndianMobile, normalizeIndianMobileInput, PhoneNumberInput } from '../../components/PhoneNumberInput';
import { SelectionCard } from '../../components/SelectionCard';
import { StepProgress } from '../../components/StepProgress';
import { theme } from '../../components/theme';
import { useAuth } from '../../providers/AuthProvider';
import { useRegistration } from '../../providers/RegistrationProvider';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';
import { apiService } from '../../services/api';
import { readFileAsBase64 } from '../../services/fileStorage';
import { launchCameraAsync } from '../../services/imagePicker';
import { PersonalDetails, PincodeLocation, UserRole } from '../../types';
import { normalizeDateOfBirth, normalizeDateOfBirthInput } from '../../utils/dateOfBirth';
import { getContactNameError, isNameCharactersValid, sanitizeNameInput, splitPersonName } from '../../utils/nameInput';
import { DOCUMENTS_BY_ROLE } from '../../utils/profileCompletion';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createDocumentIdentity, isDuplicateDocumentIdentity } from '../../utils/documentIdentity';

type SectionId = 'personal' | 'professional' | 'documents' | 'serviceArea' | 'review';
type DocumentStatus = 'pending' | 'uploading' | 'uploaded' | 'rejected';
interface RegistrationDocument {
  id: string;
  required: boolean;
  status: DocumentStatus;
  fileName?: string;
  identity?: string;
}

interface ServiceAreaSelection {
  name: string;
  pincode: string;
}

const formatPincodeLocation = (location: PincodeLocation) => (
  [location.name, location.district, location.state].filter(Boolean).join(', ')
);

const formatServiceArea = ({ name, pincode }: ServiceAreaSelection) => (
  pincode ? `${name} (${pincode})` : name
);

const parseServiceArea = (value: string): ServiceAreaSelection => {
  const label = value.trim();
  const match = /^(.*?)\s+\((\d{6})\)$/.exec(label);
  return { name: (match ? match[1] : label).trim(), pincode: match ? match[2] : '' };
};

const areaMatchesLocation = (selected: ServiceAreaSelection, location: PincodeLocation) => {
  if (selected.pincode && selected.pincode !== location.pincode) return false;
  const selectedName = selected.name.trim().toLowerCase();
  return selectedName === formatPincodeLocation(location).toLowerCase()
    || selectedName === location.name.trim().toLowerCase();
};

const PARTNER_TYPES: Array<{ value: UserRole; label: string }> = [
  { value: 'service_partner', label: 'Service Partner' },
  // Hidden from new registration; keep role support and existing records in code.
  // { value: 'repairing_partner', label: 'Repairing Partner' },
  // { value: 'panel_maker', label: 'Panel Maker' },
  // { value: 'supplier', label: 'Supplier' },
];

const EXPERIENCE_OPTIONS = ['Less than 1 year', '1 – 3 years', '3 – 5 years', '5 – 10 years', '10+ years'];
const MAX_SELECTED_CATEGORIES = 3;
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const BANK_NAMES = [
  'State Bank of India',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank',
  'Bank of Baroda',
  'Canara Bank',
  'Union Bank of India',
  'Bank of India',
  'Indian Bank',
  'Central Bank of India',
  'IDBI Bank',
  'IndusInd Bank',
  'Yes Bank',
  'Federal Bank',
  'IDFC FIRST Bank',
  'RBL Bank',
  'Bandhan Bank',
  'CSB Bank',
  'City Union Bank',
  'DCB Bank',
  'Dhanlaxmi Bank',
  'Jammu & Kashmir Bank',
  'Karnataka Bank',
  'Karur Vysya Bank',
  'South Indian Bank',
  'Tamilnad Mercantile Bank',
  'AU Small Finance Bank',
  'Capital Small Finance Bank',
  'Equitas Small Finance Bank',
  'ESAF Small Finance Bank',
  'Jana Small Finance Bank',
  'North East Small Finance Bank',
  'Shivalik Small Finance Bank',
  'Suryoday Small Finance Bank',
  'Ujjivan Small Finance Bank',
  'Unity Small Finance Bank',
  'Utkarsh Small Finance Bank',
  'Airtel Payments Bank',
  'Fino Payments Bank',
  'India Post Payments Bank',
  'Jio Payments Bank',
  'NSDL Payments Bank',
  'Paytm Payments Bank',
  'Indian Overseas Bank',
  'UCO Bank',
  'Bank of Maharashtra',
  'Punjab & Sind Bank',
  'Other',
];
const QUALIFICATION_OPTIONS = [
  'ITI — Electrician Trade',
  'Diploma — Electrical/Electronics',
  'B.Tech / B.E. — Electrical/Electronics',
  'Other Technical Certification',
];
const TRAVEL_RADII = [
  { value: 5, label: '5 km' },
  { value: 10, label: '10 km' },
  { value: 15, label: '15 km' },
  { value: 25, label: '25 km' },
  { value: 0, label: 'Only full city' },
];
const CATEGORIES_BY_ROLE: Record<UserRole, { title: string; options: string[] }> = {
  service_partner: {
    title: 'Primary service categories',
    options: ['Electrician', 'PLC / SCADA', 'VFD / Drives', 'Panel / MCC', 'Cabling', 'Compliance & Audit'],
  },
  repairing_partner: {
    title: 'Hardware you repair',
    options: ['VFD', 'PLC', 'Servo Drives', 'HMI', 'Soft Starter', 'Power Supply', 'Temperature Controller'],
  },
  panel_maker: {
    title: 'Panel types you fabricate',
    options: ['New Starter & MCB Panel', 'VFD Panel', 'Control Panel', 'Distribution Board', 'APFC / Capacitor Bank', 'Earthing Systems'],
  },
  supplier: {
    title: 'Product categories you supply',
    options: ['Switchgear', 'Cables & Wires', 'VFD / Drives', 'PLC / Automation', 'Panel Components', 'Tools & Safety Gear', 'Lighting'],
  },
};
const SECTION_LABELS: Record<SectionId, string> = {
  personal: 'Personal Details',
  professional: 'Professional Details',
  documents: 'Documents',
  serviceArea: 'Area Details',
  review: 'Application Summary',
};

const SECTION_ORDER: SectionId[] = ['personal', 'professional', 'documents', 'serviceArea', 'review'];

const SECTION_STEP: Record<SectionId, number> = {
  personal: 1,
  professional: 2,
  documents: 3,
  serviceArea: 4,
  review: 5,
};

const encodeLocalProfilePhoto = async (profilePhoto: string) => {
  if (!profilePhoto || profilePhoto.startsWith('data:') || profilePhoto.startsWith('http://') || profilePhoto.startsWith('https://')) {
    return null;
  }
  if (!/^(file|content):\/\//i.test(profilePhoto) && !profilePhoto.startsWith('/')) {
    return null;
  }
  return readFileAsBase64(profilePhoto);
};

interface RegistrationFlowProps {
  route: {
    params: {
      registrationId: string;
      mobile: string;
      email?: string;
      partnerRole?: UserRole;
      initialSection?: SectionId;
      resumeFromProfile?: boolean;
    };
  };
  navigation: any;
  embedded?: boolean;
}

export const RegistrationFlowScreen: React.FC<RegistrationFlowProps> = ({ route, navigation, embedded = false }) => {
  const { registrationId, mobile, email, partnerRole, initialSection, resumeFromProfile } = route.params;
  const { logout } = useAuth();
  const { draft, saveDraft } = useRegistration();
  const { colors } = useUserPreferences();
  const [activeSection, setActiveSection] = useState<SectionId | null>(initialSection || 'personal');
  const [completedSections, setCompletedSections] = useState<SectionId[]>(() => {
    if (!initialSection) return [];
    return SECTION_ORDER.slice(0, SECTION_ORDER.indexOf(initialSection));
  });
  const [working, setWorking] = useState(false);
  const [loadingRegistration, setLoadingRegistration] = useState(Boolean(resumeFromProfile));
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [documentChecklistError, setDocumentChecklistError] = useState('');
  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    void logout();
  };
  const [personal, setPersonal] = useState<PersonalDetails>({
    fullName: draft?.personalDetails?.fullName || '',
    dateOfBirth: draft?.personalDetails?.dateOfBirth || '',
    address: draft?.personalDetails?.address || '',
    emergencyContactName: draft?.personalDetails?.emergencyContactName || '',
    emergencyContact: draft?.personalDetails?.emergencyContact || '',
    profilePhoto: draft?.personalDetails?.profilePhoto || '',
  });
  const [nameParts, setNameParts] = useState(() => splitPersonName(draft?.personalDetails?.fullName || ''));
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState('image/jpeg');
  const [partnerType, setPartnerType] = useState<UserRole | null>(
    partnerRole || draft?.professionalDetails?.partnerType || 'service_partner'
  );
  const [experience, setExperience] = useState(draft?.professionalDetails?.experience || '');
  const [qualification, setQualification] = useState(draft?.professionalDetails?.qualification || '');
  const [businessName, setBusinessName] = useState(draft?.professionalDetails?.businessName || '');
  const [gstNumber, setGstNumber] = useState(draft?.professionalDetails?.gstNumber || '');
  const [bankNameSuggestionsVisible, setBankNameSuggestionsVisible] = useState(false);
  const [categories, setCategories] = useState<string[]>(draft?.professionalDetails?.categories || []);
  const [documents, setDocuments] = useState<RegistrationDocument[]>([]);
  const [bankDetails, setBankDetails] = useState({
    accountNumber: draft?.bankDetails?.accountNumber || '',
    ifscCode: draft?.bankDetails?.ifscCode || '',
    accountHolderName: draft?.personalDetails?.fullName || '',
    bankName: draft?.bankDetails?.bankName || '',
  });
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaSelection[]>(
    draft?.serviceArea ? draft.serviceArea.split(',').map(parseServiceArea).filter((area) => area.name) : []
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [manualAreaName, setManualAreaName] = useState('');
  const [pincodeLookup, setPincodeLookup] = useState<{
    pincode: string;
    locations: PincodeLocation[];
    loading: boolean;
    error: string;
  } | null>(null);
  const [travelRadiusKm, setTravelRadiusKm] = useState(draft?.travelRadiusKm ?? 15);

  useEffect(() => {
    const pincode = searchQuery.trim();
    if (!/^\d{6}$/.test(pincode)) {
      setPincodeLookup(null);
      setManualAreaName('');
      return;
    }

    let active = true;
    setManualAreaName('');
    const timer = setTimeout(async () => {
      setPincodeLookup({ pincode, locations: [], loading: true, error: '' });
      try {
        const response = await apiService.lookupPincode(pincode);
        if (!active) return;
        const locations = Array.isArray(response.data?.locations) ? response.data.locations : [];
        setPincodeLookup({
          pincode,
          locations,
          loading: false,
          error: locations.length ? '' : 'No location was found for this PIN code.',
        });
      } catch (lookupError: any) {
        if (active) {
          setPincodeLookup({
            pincode,
            locations: [],
            loading: false,
            error: lookupError.response?.data?.message || 'Could not look up this PIN code.',
          });
        }
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const scrollRef = useRef<any>(null);
  const fieldPositions = useRef<Record<string, number>>({});
  const fieldRefs = useRef<Record<string, any>>({});
  const [documentIdentities, setDocumentIdentities] = useState<Record<string, string>>(() => (
    (draft?.documents || []).reduce((acc: Record<string, string>, document: RegistrationDocument) => {
      if (document.identity) acc[document.id] = document.identity;
      return acc;
    }, {})
  ));

  useEffect(() => {
    if (!resumeFromProfile) return;
    let active = true;
    apiService.getRegistration(registrationId)
      .then((response) => {
        if (!active) return;
        const application = response.data || {};
        const savedPersonal = application.personalDetails || {};
        const savedProfessional = application.professionalDetails || {};
        const savedBank = application.bankDetails || {};
        setPersonal((current) => ({
          ...current,
          fullName: savedPersonal.fullName || current.fullName,
          dateOfBirth: savedPersonal.dateOfBirth || current.dateOfBirth,
          address: savedPersonal.address || current.address,
          emergencyContactName: savedPersonal.emergencyContactName || current.emergencyContactName || '',
          emergencyContact: savedPersonal.emergencyContact || current.emergencyContact,
          profilePhoto: savedPersonal.profilePhoto || current.profilePhoto,
        }));
        setNameParts(splitPersonName(savedPersonal.fullName || draft?.personalDetails?.fullName || ''));
        setPartnerType(application.partnerRole || partnerRole || 'service_partner');
        setExperience(savedProfessional.experience || '');
        setQualification(savedProfessional.qualification || '');
        setBusinessName(savedProfessional.businessName || '');
        setGstNumber(savedProfessional.gstNumber || '');
        setCategories(Array.isArray(savedProfessional.categories) ? savedProfessional.categories : application.categories || []);
        setBankDetails({
          accountNumber: savedBank.accountNumber || '',
          ifscCode: savedBank.ifscCode || '',
          accountHolderName: savedPersonal.fullName || '',
          bankName: savedBank.bankName || '',
        });
        const serviceAreaDetails = Array.isArray(application.serviceAreaDetails)
          ? application.serviceAreaDetails
          : typeof application.serviceAreas === 'string'
            ? application.serviceAreas.split(',').map(parseServiceArea)
            : [];
        setServiceAreas(serviceAreaDetails
          .filter((area: any) => area && typeof area.name === 'string' && area.name.trim())
          .map((area: any) => ({
            name: area.name.trim(),
            pincode: String(area.pincode || ''),
          })));
        setTravelRadiusKm(application.travelRadiusKm ?? 15);
      })
      .catch((loadError: any) => {
        if (active) setError(loadError.response?.data?.message || 'Could not load your saved profile details.');
      })
      .finally(() => {
        if (active) setLoadingRegistration(false);
      });
    return () => { active = false; };
  }, [registrationId, resumeFromProfile, partnerRole]);

  const needsServiceArea = partnerType === 'service_partner';
  const sections = useMemo<Array<{ id: SectionId; title: string; caption: string }>>(() => {
    const flow: Array<{ id: SectionId; title: string; caption: string }> = [
      { id: 'personal', title: 'Personal Details', caption: 'Tell us about yourself' },
      { id: 'professional', title: 'Professional Details', caption: 'Your role and expertise' },
      { id: 'documents', title: 'Documents', caption: 'Save a draft if needed, but upload required documents before requesting approval' },
    ];
    if (needsServiceArea) flow.push({ id: 'serviceArea', title: 'Service Area', caption: 'Select the areas you are willing to travel to for jobs' });
    flow.push({ id: 'review', title: 'Review & Submit', caption: 'Check your application before submitting' });
    return flow;
  }, [needsServiceArea]);
  const visibleSections = sections.filter((section, index) => (
    sections.slice(0, index).every((previous) => completedSections.includes(previous.id))
  ));

  const currentStep = useMemo(() => {
    return SECTION_ORDER.indexOf(activeSection) + 1;
  }, [activeSection]);

  const roleDocuments = partnerType ? DOCUMENTS_BY_ROLE[partnerType] : [];

  useEffect(() => {
    if (!partnerType) return;
    const required = DOCUMENTS_BY_ROLE[partnerType];
    setDocuments((current) => required.map((item) => {
      const saved = draft?.documents?.find((document: RegistrationDocument) => document.id === item.id);
      const previous = current.find((document) => document.id === item.id);
      return {
        id: item.id,
        required: item.required,
        status: saved?.status || previous?.status || 'pending',
        fileName: saved?.fileName || previous?.fileName,
        identity: saved?.identity || previous?.identity,
      };
    }));
  }, [partnerType]);

  useEffect(() => {
    if (!registrationId || !partnerType) return;
    setDocumentChecklistError('');
    apiService.getDocumentChecklist(registrationId)
      .then((response) => {
        if (!Array.isArray(response.data)) return;
        setDocumentChecklistError('');
        setDocuments((current) => current.map((document) => {
          const item = response.data.find((entry: { type: string; uploaded?: boolean }) => entry.type === document.id);
          return item?.uploaded ? { ...document, status: 'uploaded' } : document;
        }));
      })
      .catch((loadError: any) => {
        setDocumentChecklistError(loadError.response?.data?.message || 'Could not load the document checklist.');
      });
  }, [registrationId, partnerType]);

  const setFieldError = (field: string, message?: string) => {
    setFieldErrors((current) => {
      const next = { ...current };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  };

  const updateNamePart = (part: keyof typeof nameParts, value: string) => {
    const nextNameParts = { ...nameParts, [part]: sanitizeNameInput(value) };
    const fullName = [nextNameParts.firstName, nextNameParts.middleName, nextNameParts.lastName]
      .map((partValue) => partValue.trim())
      .filter(Boolean)
      .join(' ');
    setNameParts(nextNameParts);
    setPersonal((current) => ({ ...current, fullName }));
    setBankDetails((current) => ({ ...current, accountHolderName: fullName }));
    setFieldError(part, part === 'middleName' && !nextNameParts.middleName.trim()
      ? undefined
      : nextNameParts[part].trim() && isNameCharactersValid(nextNameParts[part])
        ? undefined
        : part === 'firstName' ? 'First name is required.' : part === 'lastName' ? 'Last name is required.' : undefined);
    if (personal.emergencyContactName?.trim()) {
      setFieldError('emergencyContactName', getContactNameError(personal.emergencyContactName, fullName));
    }
  };

  const validatePersonalFields = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!nameParts.firstName.trim()) errors.firstName = 'First name is required.';
    else if (!isNameCharactersValid(nameParts.firstName.trim()) || nameParts.firstName.trim().length < 2) {
      errors.firstName = 'Enter a valid first name using letters only.';
    }
    if (nameParts.middleName.trim() && !isNameCharactersValid(nameParts.middleName.trim())) {
      errors.middleName = 'Use letters only for the middle name.';
    }
    if (!nameParts.lastName.trim()) errors.lastName = 'Last name is required.';
    else if (!isNameCharactersValid(nameParts.lastName.trim()) || nameParts.lastName.trim().length < 2) {
      errors.lastName = 'Enter a valid last name using letters only.';
    }
    if (!personal.profilePhoto) errors.profilePhoto = 'Take a profile photo to continue.';
    const dateOfBirth = normalizeDateOfBirth(personal.dateOfBirth);
    if (!personal.dateOfBirth.trim()) errors.dateOfBirth = 'Date of birth is required.';
    else if (!dateOfBirth) errors.dateOfBirth = 'Enter a valid date of birth in DD/MM/YYYY format.';
    if (!personal.address.trim()) errors.address = 'Current address is required.';
    else if (personal.address.trim().length < 5) errors.address = 'Enter a complete current address.';
    const contactNameError = getContactNameError(personal.emergencyContactName || '', personal.fullName);
    if (contactNameError) errors.emergencyContactName = contactNameError;
    if (!personal.emergencyContact.trim()) {
      errors.emergencyContact = 'Alternative number is required. It cannot be left empty.';
    } else if (!isValidIndianMobile(normalizeIndianMobileInput(personal.emergencyContact))) {
      errors.emergencyContact = 'Enter a valid 10-digit Indian alternative (emergency contact) mobile number.';
    } else if (normalizeIndianMobileInput(personal.emergencyContact) === normalizeIndianMobileInput(mobile || '')) {
      errors.emergencyContact = 'Alternative number must be different from your registered mobile number.';
    }
    return errors;
  };

  const validateProfessionalFields = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!partnerType) errors.partnerType = 'Choose a partner role.';
    else if (!EXPERIENCE_OPTIONS.includes(experience)) errors.experience = 'Choose your years of experience.';
    if (!partnerType) return errors;
    if (!businessName.trim()) errors.businessName = 'Business name is required.';
    if (!QUALIFICATION_OPTIONS.includes(qualification)) errors.qualification = 'Choose your highest qualification.';
    if (categories.length > MAX_SELECTED_CATEGORIES) errors.categories = `Choose no more than ${MAX_SELECTED_CATEGORIES} categories.`;
    if (!categories.some((category) => CATEGORIES_BY_ROLE[partnerType].options.includes(category))) {
      errors.categories = 'Choose at least one category for your partner role.';
    }
    if (gstNumber.trim() && !GSTIN_PATTERN.test(gstNumber.trim().toUpperCase())) {
      errors.gstNumber = 'Enter a valid 15-character GSTIN.';
    }
    return errors;
  };

  const validateDocumentFields = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!partnerType) {
      errors.partnerType = 'Select your partner role first.';
      return errors;
    }
    if (documents.some((document) => document.required && document.status !== 'uploaded')) {
      errors.documents = 'Upload all required documents to continue.';
    }
    if (!bankDetails.accountNumber.trim()) errors.accountNumber = 'Bank account number is required.';
    else if (!/^\d{9,18}$/.test(bankDetails.accountNumber.trim())) errors.accountNumber = 'Enter a valid bank account number with 9 to 18 digits.';
    if (!bankDetails.ifscCode.trim()) errors.ifscCode = 'IFSC code is required.';
    else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankDetails.ifscCode.trim())) errors.ifscCode = 'Enter a valid 11-character IFSC code.';
    if (!bankDetails.accountHolderName.trim()) errors.accountHolderName = 'Account holder or business name is required.';
    return errors;
  };

  const validateBankFields = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!bankDetails.accountNumber.trim()) errors.accountNumber = 'Bank account number is required.';
    else if (!/^\d{9,18}$/.test(bankDetails.accountNumber.trim())) errors.accountNumber = 'Enter a valid bank account number with 9 to 18 digits.';
    if (!bankDetails.ifscCode.trim()) errors.ifscCode = 'IFSC code is required.';
    else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankDetails.ifscCode.trim())) errors.ifscCode = 'Enter a valid 11-character IFSC code.';
    if (!bankDetails.accountHolderName.trim()) errors.accountHolderName = 'Account holder or business name is required.';
    return errors;
  };

  const bankDetailsStarted = Boolean(
    bankDetails.accountNumber.trim() || bankDetails.ifscCode.trim() || bankDetails.bankName.trim()
  );

  const validateServiceAreaFields = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!serviceAreas.length) errors.serviceAreas = 'Select at least one service area to continue.';
    return errors;
  };

  useEffect(() => {
    if (loadingRegistration) return;
    setCompletedSections((current) => {
      if (!current.length) return current;
      const next: SectionId[] = [];
      for (const section of sections) {
        if (!current.includes(section.id)) break;
        const invalid = section.id === 'personal'
          ? Object.keys(validatePersonalFields()).length > 0
          : section.id === 'professional'
            ? Object.keys(validateProfessionalFields()).length > 0
            : section.id === 'documents'
              ? bankDetailsStarted && Object.keys(validateBankFields()).length > 0
              : section.id === 'serviceArea'
                ? Object.keys(validateServiceAreaFields()).length > 0
                : false;
        if (invalid) break;
        next.push(section.id);
      }
      if (next.length === current.length && next.every((section, index) => section === current[index])) return current;
      return next;
    });
  }, [loadingRegistration, personal, partnerType, experience, qualification, categories, documents, bankDetails, serviceAreas, needsServiceArea, sections]);

  useEffect(() => {
    if (activeSection && !visibleSections.some((section) => section.id === activeSection)) {
      setActiveSection(visibleSections[visibleSections.length - 1]?.id || sections[0]?.id || null);
    }
  }, [activeSection, sections, visibleSections]);

  const markCompleted = (section: SectionId) => {
    setCompletedSections((current) => current.includes(section) ? current : [...current, section]);
  };

  const savePersonal = async () => {
    const errors = validatePersonalFields();
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted personal details.');
      return false;
    }
    const dateOfBirth = normalizeDateOfBirth(personal.dateOfBirth);
    let encodedPhoto = photoBase64;
    let mimeType = photoMimeType;
    if (personal.profilePhoto && !encodedPhoto) {
      encodedPhoto = await encodeLocalProfilePhoto(personal.profilePhoto);
      if (encodedPhoto) {
        mimeType = personal.profilePhoto.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      }
    }
    const savedPersonal = {
      ...personal,
      fullName: personal.fullName.trim(),
      dateOfBirth,
      address: personal.address.trim(),
      emergencyContactName: personal.emergencyContactName?.trim(),
      emergencyContact: normalizeIndianMobileInput(personal.emergencyContact),
    };
    await apiService.savePersonalDetails(registrationId, {
      ...savedPersonal,
      ...(encodedPhoto ? { profilePhotoBase64: `data:${mimeType};base64,${encodedPhoto}` } : {}),
    });
    await saveDraft({
      registrationId,
      mobile,
      email,
      partnerRole: partnerType || partnerRole,
      currentStep: SECTION_STEP.personal + 1,
      personalDetails: savedPersonal,
    });
    return true;
  };

  const saveProfessional = async () => {
    const errors = validateProfessionalFields();
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted professional details.');
      return false;
    }
    const savedProfessional = {
      partnerType,
      experience,
      qualification,
      businessName: businessName.trim(),
      gstNumber: gstNumber.trim().toUpperCase(),
      categories: categories.filter((category) => CATEGORIES_BY_ROLE[partnerType as UserRole].options.includes(category)),
    };
    await apiService.saveProfessionalDetails(registrationId, savedProfessional);
    await saveDraft({
      registrationId,
      mobile,
      email,
      partnerRole: partnerType || partnerRole,
      currentStep: SECTION_STEP.professional + 1,
      professionalDetails: savedProfessional,
    });
    return true;
  };

  const uploadDocument = async (documentId: string) => {
    setError('');
    setUploadingId(documentId);
    try {
      let asset;
      try {
        [asset] = await pick({
          type: documentId === 'cancelled_cheque' || documentId === 'id_proof'
            ? [types.images]
            : [types.images, types.pdf],
          mode: 'import',
        });
      } catch (pickerError) {
        if (isErrorWithCode(pickerError) && pickerError.code === errorCodes.OPERATION_CANCELED) return;
        throw pickerError;
      }
      const mime = String(asset.type || '').toLowerCase();
      const name = asset.name || 'upload';
      if (documentId === 'cancelled_cheque'
        && !(mime === 'image/png' || mime === 'image/jpeg' || /\.(png|jpe?g)$/i.test(name))) {
        throw new Error('Upload the cancelled cheque as a PNG, JPG or JPEG image.');
      }
      if (!(mime.includes('pdf') || mime.startsWith('image/') || /\.pdf$/i.test(name))) {
        throw new Error('Choose a PDF or image document.');
      }
      if (typeof asset.size === 'number' && asset.size > 7 * 1024 * 1024) {
        throw new Error('Document size must be 7 MB or less.');
      }
      const [copy] = await keepLocalCopy({
        files: [{ uri: asset.uri, fileName: name }],
        destination: 'cachesDirectory',
      });
      if (copy.status !== 'success') throw new Error(copy.copyError);
      const base64 = await readFileAsBase64(copy.localUri);
      if (base64.length > 9_800_000) {
        throw new Error('This document is too large to upload. Choose a file smaller than 7 MB.');
      }
      const uploadMimeType = mime || (/\.png$/i.test(name) ? 'image/png' : /\.(jpe?g)$/i.test(name) ? 'image/jpeg' : '');
      const identity = createDocumentIdentity({ name, size: asset.size, base64 });
      const duplicate = isDuplicateDocumentIdentity(identity, documentIdentities)
        || documents.some((document) => document.identity === identity);
      if (duplicate) {
        setDocuments((current) => current.map((document) => (
          document.id === documentId ? { ...document, status: 'rejected', fileName: name, identity: undefined } : document
        )));
        setFieldError(documentId, 'This document is already uploaded. Choose a different file.');
        setError('This document is already uploaded. Duplicate files are not accepted.');
        return;
      }
      setDocuments((current) => current.map((document) => (
        document.id === documentId ? { ...document, status: 'uploading', fileName: name, identity } : document
      )));
      const fileName = name;
      await apiService.uploadDocument(registrationId, base64, documentId, fileName, uploadMimeType);
      setDocuments((current) => current.map((document) => (
        document.id === documentId ? { ...document, status: 'uploaded', fileName, identity } : document
      )));
      setDocumentIdentities((current) => ({ ...current, [documentId]: identity }));
      setFieldError(documentId);
    } catch (uploadError: any) {
      setDocuments((current) => current.map((document) => (
        document.id === documentId ? { ...document, status: 'rejected' } : document
      )));
      setFieldError(documentId, uploadError.message || 'This document could not be accepted.');
      setError(uploadError.response?.data?.message || uploadError.message || 'Could not upload this document.');
    } finally {
      setUploadingId(null);
    }
  };

  const saveDocumentsAndBank = async () => {
    const errors = bankDetailsStarted ? validateBankFields() : {};
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Finish or clear the payout details you started. Document uploads can be completed later.');
      return false;
    }
    const savedBankDetails = bankDetailsStarted
      ? { ...bankDetails, accountHolderName: personal.fullName.trim() }
      : bankDetails;
    if (bankDetailsStarted) {
      await apiService.saveBankDetails(registrationId, savedBankDetails);
    }
    await saveDraft({
      registrationId,
      mobile,
      email,
      partnerRole: partnerType || partnerRole,
      currentStep: SECTION_STEP.documents + 1,
      bankDetails: savedBankDetails,
      documents,
    });
    return true;
  };

  const saveServiceArea = async () => {
    const errors = validateServiceAreaFields();
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please select at least one service area.');
      return false;
    }
    await apiService.saveServiceArea(registrationId, serviceAreas, travelRadiusKm);
    await saveDraft({
      registrationId,
      mobile,
      email,
      partnerRole: partnerType || partnerRole,
      currentStep: SECTION_STEP.serviceArea + 1,
      serviceArea: serviceAreas.map(formatServiceArea).join(', '),
      travelRadiusKm,
    });
    return true;
  };

  const focusFirstField = (errors: Record<string, string>) => {
    const first = Object.keys(errors)[0];
    if (!first) return;
    setTimeout(() => {
      const y = fieldPositions.current[first];
      if (typeof y === 'number') scrollRef.current?.scrollTo({ y: Math.max(0, y - 24), animated: true });
      fieldRefs.current[first]?.focus?.();
    }, 80);
  };

  const continueSection = async (section: SectionId) => {
    setError('');
    setWorking(true);
    try {
      let saved = true;
      if (section === 'personal') saved = await savePersonal();
      if (section === 'professional') saved = await saveProfessional();
      if (section === 'documents') saved = await saveDocumentsAndBank();
      if (section === 'serviceArea') saved = await saveServiceArea();
      if (!saved) {
        const errors = section === 'personal'
          ? validatePersonalFields()
          : section === 'professional'
            ? validateProfessionalFields()
            : section === 'documents'
              ? validateDocumentFields()
              : validateServiceAreaFields();
        focusFirstField(errors);
        return;
      }

      markCompleted(section);
      const nextSection = sections[sections.findIndex((item) => item.id === section) + 1];
      if (nextSection) setActiveSection(nextSection.id);
    } catch (saveError: any) {
      setError(saveError.response?.data?.message || saveError.message || 'Could not save this section. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  const persistRegistrationDraft = async () => {
    if (!await savePersonal() || !await saveProfessional()) return false;

    if (bankDetailsStarted) {
      const bankErrors = validateBankFields();
      setFieldErrors(bankErrors);
      if (Object.keys(bankErrors).length) {
        setActiveSection('documents');
        setError('Finish or clear the payout details before saving your progress.');
        focusFirstField(bankErrors);
        return false;
      }
      await apiService.saveBankDetails(registrationId, {
        ...bankDetails,
        accountHolderName: personal.fullName.trim(),
      });
    }
    if (needsServiceArea && serviceAreas.length) {
      await apiService.saveServiceArea(registrationId, serviceAreas, travelRadiusKm);
    }
    await saveDraft({
      registrationId,
      mobile,
      email,
      partnerRole: partnerType || partnerRole,
      currentStep: SECTION_STEP.review,
      personalDetails: {
        ...personal,
        dateOfBirth: normalizeDateOfBirth(personal.dateOfBirth),
        emergencyContact: normalizeIndianMobileInput(personal.emergencyContact),
      },
      professionalDetails: { partnerType, experience, qualification, businessName: businessName.trim(), gstNumber: gstNumber.trim().toUpperCase(), categories },
      bankDetails,
      documents,
      serviceArea: serviceAreas.map(formatServiceArea).join(', '),
      travelRadiusKm,
    });
    await AsyncStorage.setItem('@energyhub/partnerApplicationName', personal.fullName.trim());
    return true;
  };

  const saveDraftAndOpenDashboard = async () => {
    setError('');
    setWorking(true);
    try {
      if (await persistRegistrationDraft()) {
        navigation.replace('Home');
      }
    } catch (saveError: any) {
      setError(saveError.response?.data?.message || saveError.message || 'Could not save your progress.');
    } finally {
      setWorking(false);
    }
  };

  if (loadingRegistration) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </SafeAreaView>
    );
  }

  const choosePhoto = async () => {
    setError('');
    try {
      const result = await launchCameraAsync({
        quality: 0.7,
        includeBase64: true,
      });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) {
        setPersonal((current) => ({ ...current, profilePhoto: asset.uri }));
        setFieldError('profilePhoto');
        setPhotoBase64(asset.base64 || null);
        setPhotoMimeType(asset.mimeType?.toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg');
      }
    } catch (pickerError) {
      setError(pickerError instanceof Error ? pickerError.message : 'Could not take a profile photo.');
    }
  };

  const submitApplication = async () => {
    setError('');
    const personalErrors = validatePersonalFields();
    const professionalErrors = validateProfessionalFields();
    const documentErrors = validateDocumentFields();
    const serviceAreaErrors = needsServiceArea ? validateServiceAreaFields() : {};
    if (Object.keys(personalErrors).length
      || Object.keys(professionalErrors).length
      || Object.keys(documentErrors).length
      || Object.keys(serviceAreaErrors).length) {
      const firstSection = Object.keys(personalErrors).length
        ? 'personal'
        : Object.keys(professionalErrors).length
          ? 'professional'
          : Object.keys(documentErrors).length
            ? 'documents'
            : 'serviceArea';
      setActiveSection(firstSection);
      setFieldErrors({
        ...personalErrors,
        ...professionalErrors,
        ...documentErrors,
        ...serviceAreaErrors,
      });
      setError('Complete the required profile sections, documents, and payout details before submitting for Super Admin approval.');
      const firstErrors = Object.keys(personalErrors).length ? personalErrors
        : Object.keys(professionalErrors).length ? professionalErrors
          : Object.keys(documentErrors).length ? documentErrors
            : serviceAreaErrors;
      focusFirstField(firstErrors);
      return;
    }
    if (!consent) {
      setError('Confirm that the information is accurate before submitting.');
      return;
    }
    setWorking(true);
    try {
      if (!await persistRegistrationDraft()) return;
      await apiService.submitApplication(registrationId, true);
      navigation.replace('Home', { approvalPending: true });
    } catch (submitError: any) {
      setError(submitError.response?.data?.message || 'Could not submit the application. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  const toggleCategory = (category: string) => {
    if (categories.includes(category)) {
      setCategories(categories.filter((value) => value !== category));
      setFieldError('categories');
      return;
    }
    if (categories.length >= MAX_SELECTED_CATEGORIES) {
      setFieldError('categories', `You can select up to ${MAX_SELECTED_CATEGORIES} categories.`);
      return;
    }
    setCategories([...categories, category]);
    setFieldError('categories');
  };

  const renderSection = (section: SectionId) => {
    if (section === 'personal') {
      const stepLabels = ['Personal details', 'Professional details', 'Documents', 'Area details', 'Summary'];
      const initials = personal.fullName
        .split(' ')
        .map((part) => part.charAt(0).toUpperCase())
        .filter(Boolean)
        .slice(0, 2)
        .join('');
      return (
        <>
          <StepProgress currentStep={currentStep} totalSteps={5} stepLabels={stepLabels} />
          <TouchableOpacity
            style={styles.photoPicker}
            onPress={choosePhoto}
            accessibilityRole="button"
            accessibilityLabel={personal.profilePhoto ? 'Retake profile photo' : 'Take profile photo'}
          >
            {personal.profilePhoto ? (
              <Image source={{ uri: personal.profilePhoto }} style={[styles.photo, { borderRadius: 60 }]} />
            ) : (
              <View style={[styles.photoPlaceholder, { backgroundColor: colors.primaryLight, justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: colors.primary, fontSize: 28, fontWeight: '800' }}>{initials || '?'}</Text>
              </View>
            )}
            <Text style={[styles.photoLabel, { color: colors.primary }]}>{personal.profilePhoto ? 'Retake profile photo' : 'Take profile photo'}</Text>
            {fieldErrors.profilePhoto ? <Text style={[styles.helper, { color: theme.colors.error }]}>{fieldErrors.profilePhoto}</Text> : null}
          </TouchableOpacity>
          <AppTextInput
            label="First name"
            value={nameParts.firstName}
            placeholder="e.g. Rohit"
            error={fieldErrors.firstName}
            onChangeText={(value) => updateNamePart('firstName', value)}
            autoCapitalize="words"
            inputRef={(ref) => { fieldRefs.current.firstName = ref; }}
            onLayout={(event) => { fieldPositions.current.firstName = event.nativeEvent.layout.y; }}
          />
          <AppTextInput
            label="Middle name (optional)"
            value={nameParts.middleName}
            placeholder="e.g. Kumar"
            error={fieldErrors.middleName}
            onChangeText={(value) => updateNamePart('middleName', value)}
            autoCapitalize="words"
            inputRef={(ref) => { fieldRefs.current.middleName = ref; }}
            onLayout={(event) => { fieldPositions.current.middleName = event.nativeEvent.layout.y; }}
          />
          <AppTextInput
            label="Last name"
            value={nameParts.lastName}
            placeholder="e.g. Saini"
            error={fieldErrors.lastName}
            onChangeText={(value) => updateNamePart('lastName', value)}
            autoCapitalize="words"
            inputRef={(ref) => { fieldRefs.current.lastName = ref; }}
            onLayout={(event) => { fieldPositions.current.lastName = event.nativeEvent.layout.y; }}
          />
          <AppTextInput
            label="Date of Birth"
            value={personal.dateOfBirth}
            error={fieldErrors.dateOfBirth}
            onChangeText={(value) => {
              setPersonal({ ...personal, dateOfBirth: normalizeDateOfBirthInput(value) });
              setFieldError('dateOfBirth');
            }}
            placeholder="e.g. 15/08/1992"
            maxLength={10}
            inputRef={(ref) => { fieldRefs.current.dateOfBirth = ref; }}
            onLayout={(event) => { fieldPositions.current.dateOfBirth = event.nativeEvent.layout.y; }}
          />
          <AppTextInput
            label="Current Address"
            value={personal.address}
            placeholder="e.g. 24, Pink City, Jaipur"
            error={fieldErrors.address}
            onChangeText={(value) => {
              setPersonal({ ...personal, address: value });
              setFieldError('address');
            }}
            multiline
            inputRef={(ref) => { fieldRefs.current.address = ref; }}
            onLayout={(event) => { fieldPositions.current.address = event.nativeEvent.layout.y; }}
          />
          <Text style={styles.fieldLabel}>Emergency contact</Text>
          <AppTextInput
            label="Emergency contact name"
            labelStyle={{ fontWeight: '800', color: colors.text }}
            value={personal.emergencyContactName || ''}
            error={fieldErrors.emergencyContactName}
            onChangeText={(value) => {
              const nextName = sanitizeNameInput(value);
              setPersonal({ ...personal, emergencyContactName: nextName });
              setFieldError('emergencyContactName', nextName.trim() ? getContactNameError(nextName, personal.fullName) : undefined);
            }}
            placeholder="e.g. Ramesh Kumar"
            autoCapitalize="words"
            inputRef={(ref) => { fieldRefs.current.emergencyContactName = ref; }}
            onLayout={(event) => { fieldPositions.current.emergencyContactName = event.nativeEvent.layout.y; }}
          />
          <PhoneNumberInput
            label="Emergency contact number"
            value={personal.emergencyContact}
            placeholder="e.g. 9876543210"
            error={fieldErrors.emergencyContact}
            onChangeText={(value) => {
              setPersonal({ ...personal, emergencyContact: normalizeIndianMobileInput(value) });
              setFieldError('emergencyContact');
            }}
            inputRef={(ref) => { fieldRefs.current.emergencyContact = ref; }}
            onLayout={(event) => { fieldPositions.current.emergencyContact = event.nativeEvent.layout.y; }}
          />
        </>
      );
    }

    if (section === 'professional') {
      const stepLabels = ['Personal details', 'Professional details', 'Documents', 'Area details', 'Summary'];
      return (
        <>
          <StepProgress currentStep={currentStep} totalSteps={5} stepLabels={stepLabels} />
          <Text style={styles.fieldLabel}>Partner Type</Text>
          <Text style={[styles.helper, { color: colors.text }]}>
            {theme.roleLabels[partnerType || 'service_partner']}
          </Text>
          {partnerType ? (
            <>
              <Text style={styles.fieldLabel}>{CATEGORIES_BY_ROLE[partnerType].title}</Text>
              <View style={styles.roleGrid}>
                {CATEGORIES_BY_ROLE[partnerType].options.map((category) => (
                  <SelectionCard
                    key={category}
                    title={category}
                    value={category}
                    selected={categories.includes(category)}
                    onPress={() => toggleCategory(category)}
                  />
                ))}
              </View>
              {fieldErrors.categories ? <Text style={[styles.helper, { color: theme.colors.error }]}>{fieldErrors.categories}</Text> : null}
            </>
          ) : null}
          <Text style={styles.fieldLabel}>Years of Experience</Text>
          <View style={styles.roleGrid}>
            {EXPERIENCE_OPTIONS.map((option) => (
              <SelectionCard
                key={option}
                title={option}
                value={option}
                selected={experience === option}
                onPress={() => {
                  setExperience(option);
                  setFieldError('experience');
                }}
              />
            ))}
          </View>
          {fieldErrors.experience ? <Text style={[styles.helper, { color: theme.colors.error }]}>{fieldErrors.experience}</Text> : null}
          <AppTextInput
            label="Business Name"
            value={businessName}
            placeholder="e.g. Rohit Electricals"
            error={fieldErrors.businessName}
            onChangeText={(value) => {
              setBusinessName(value);
              setFieldError('businessName');
            }}
            autoCapitalize="words"
          />
          <AppTextInput
            label="GST Number (optional)"
            value={gstNumber}
            error={fieldErrors.gstNumber}
            onChangeText={(value) => {
              const normalizedGst = value.toUpperCase().replace(/\s/g, '').slice(0, 15);
              setGstNumber(normalizedGst);
              setFieldError('gstNumber', normalizedGst && !GSTIN_PATTERN.test(normalizedGst)
                ? 'Enter a valid 15-character GSTIN.'
                : undefined);
            }}
            placeholder="e.g. 22AAAAA0000A1Z5"
            autoCapitalize="characters"
            maxLength={15}
          />
          <Text style={styles.fieldLabel}>Highest Qualification</Text>
          <View style={styles.roleGrid}>
            {QUALIFICATION_OPTIONS.map((option) => (
              <SelectionCard
                key={option}
                title={option}
                value={option}
                selected={qualification === option}
                onPress={() => {
                  setQualification(option);
                  setFieldError('qualification');
                }}
              />
            ))}
          </View>
          {fieldErrors.qualification ? <Text style={[styles.helper, { color: theme.colors.error }]}>{fieldErrors.qualification}</Text> : null}
        </>
      );
    }

    if (section === 'documents') {
      const stepLabels = ['Personal details', 'Professional details', 'Documents', 'Area details', 'Summary'];
      return (
        <>
          <StepProgress currentStep={currentStep} totalSteps={5} stepLabels={stepLabels} />
          <Text style={styles.helper}>
            {roleDocuments.filter((item) => item.required).length} required document uploads are needed before you can submit for Super Admin approval. You can save a draft and finish them later.
          </Text>
          {partnerType ? (
            <>
              {documentChecklistError ? <ErrorMessage message={documentChecklistError} /> : null}
              {roleDocuments.map((item) => {
                const document = documents.find((entry) => entry.id === item.id);
                const status = document?.status || 'pending';
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.documentRow,
                      {
                        backgroundColor: colors.background,
                        borderColor: fieldErrors[item.id] || status === 'rejected' ? theme.colors.error : colors.border,
                      },
                    ]}
                    onPress={() => uploadDocument(item.id)}
                    disabled={uploadingId === item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Upload ${item.label}${item.required ? ', required' : ', optional'}`}
                  >
                    <View style={[styles.documentIcon, { backgroundColor: colors.primaryLight }]}>
                      <Ionicons name={status === 'uploaded' ? 'checkmark-circle' : 'document-attach-outline'} size={21} color={status === 'uploaded' ? theme.colors.success : colors.primary} />
                    </View>
                    <View style={styles.documentCopy}>
                      <Text style={[styles.documentTitle, { color: colors.text }]}>{item.label}</Text>
                      <Text style={styles.helper}>{document?.fileName || (item.required ? 'Required for Super Admin review · Tap to upload' : 'Optional supporting document · Tap to upload')}</Text>
                    </View>
                    {uploadingId === item.id
                      ? <ActivityIndicator size="small" color={colors.primary} />
                      : <Text style={[styles.documentStatus, {
                        color: status === 'uploaded'
                          ? theme.colors.success
                          : status === 'rejected'
                            ? theme.colors.error
                            : colors.primary,
                      }]}>{status === 'uploaded' ? 'Uploaded' : status === 'rejected' ? 'Rejected' : 'Upload'}</Text>}
                  </TouchableOpacity>
                );
              })}
              {roleDocuments.map((item) => fieldErrors[item.id] ? (
                <Text key={`${item.id}-error`} style={[styles.helper, { color: theme.colors.error, marginTop: -theme.spacing.xs }]}>
                  {fieldErrors[item.id]}
                </Text>
              ) : null)}
            </>
          ) : null}
          <Text style={styles.fieldLabel}>Bank and payout details</Text>
          <AppTextInput
            label="Bank Name (optional)"
            value={bankDetails.bankName}
            placeholder="e.g. State Bank of India"
            onChangeText={(value) => {
              setBankDetails((current) => ({ ...current, bankName: value }));
              setBankNameSuggestionsVisible(true);
            }}
            onFocus={() => setBankNameSuggestionsVisible(true)}
            autoCapitalize="words"
          />
          {bankNameSuggestionsVisible ? (
            <ScrollView
              style={styles.bankSuggestions}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              {BANK_NAMES
                .filter((name) => !bankDetails.bankName.trim()
                  || name.toLowerCase().includes(bankDetails.bankName.trim().toLowerCase()))
                .map((name) => (
                  <TouchableOpacity
                    key={name}
                    accessibilityRole="button"
                    onPress={() => {
                      setBankDetails((current) => ({ ...current, bankName: name }));
                      setBankNameSuggestionsVisible(false);
                    }}
                    style={styles.bankSuggestion}
                  >
                    <Text style={{ color: colors.text }}>{name}</Text>
                  </TouchableOpacity>
                ))}
            </ScrollView>
          ) : null}
          <AppTextInput
            label="Account Number"
            value={bankDetails.accountNumber}
            placeholder="e.g. 123456789012"
            error={fieldErrors.accountNumber}
            onChangeText={(value) => {
              setBankDetails({ ...bankDetails, accountNumber: value.replace(/\D/g, '') });
              setFieldError('accountNumber');
            }}
            keyboardType="numeric"
            inputRef={(ref) => { fieldRefs.current.accountNumber = ref; }}
            onLayout={(event) => { fieldPositions.current.accountNumber = event.nativeEvent.layout.y; }}
          />
          <AppTextInput
            label="IFSC Code"
            value={bankDetails.ifscCode}
            placeholder="e.g. SBIN0001234"
            error={fieldErrors.ifscCode}
            onChangeText={(value) => {
              setBankDetails({ ...bankDetails, ifscCode: value.toUpperCase() });
              setFieldError('ifscCode');
            }}
            autoCapitalize="characters"
            inputRef={(ref) => { fieldRefs.current.ifscCode = ref; }}
            onLayout={(event) => { fieldPositions.current.ifscCode = event.nativeEvent.layout.y; }}
          />
          <AppTextInput
            label="Account Holder Name (same as profile name)"
            value={personal.fullName}
            placeholder="e.g. Rohit Saini"
            error={fieldErrors.accountHolderName}
            onChangeText={() => undefined}
            editable={false}
            inputRef={(ref) => { fieldRefs.current.accountHolderName = ref; }}
            onLayout={(event) => { fieldPositions.current.accountHolderName = event.nativeEvent.layout.y; }}
          />
        </>
      );
    }

    if (section === 'serviceArea') {
      const stepLabels = ['Personal details', 'Professional details', 'Documents', 'Area details', 'Summary'];

      return (
        <>
          <StepProgress currentStep={currentStep} totalSteps={5} stepLabels={stepLabels} />
          <AppTextInput
            label="PIN code"
            value={searchQuery}
            onChangeText={(value) => setSearchQuery(value.replace(/\D/g, '').slice(0, 6))}
            placeholder="e.g. 302022"
            keyboardType="numeric"
            maxLength={6}
            onLayout={(event) => { fieldPositions.current.serviceAreas = event.nativeEvent.layout.y; }}
          />
          {pincodeLookup?.pincode === searchQuery.trim() && pincodeLookup.loading ? (
            <Text style={styles.helper}>Finding area names for PIN {pincodeLookup.pincode}…</Text>
          ) : null}
          {pincodeLookup?.pincode === searchQuery.trim() && pincodeLookup.error ? (
            <Text style={[styles.helper, { color: theme.colors.error }]}>
              {pincodeLookup.error}
              {' You can still add this PIN with an area name below.'}
            </Text>
          ) : null}
          {pincodeLookup?.pincode === searchQuery.trim() && pincodeLookup.error ? (
            <>
              <AppTextInput
                label="Area / locality name"
                value={manualAreaName}
                onChangeText={setManualAreaName}
                placeholder="e.g. Mansarovar"
                autoCapitalize="words"
              />
              <AppButton
                title="Add area manually"
                variant="outline"
                onPress={() => {
                  const name = manualAreaName.trim();
                  if (!name) {
                    setError('Enter an area or locality name to add this PIN.');
                    return;
                  }
                  const area = { name, pincode: searchQuery.trim() };
                  setServiceAreas((current) => current.some((item) => (
                    item.name.toLowerCase() === name.toLowerCase() && item.pincode === area.pincode
                  )) ? current : [...current, area]);
                  setManualAreaName('');
                  setError('');
                }}
              />
            </>
          ) : null}
          {pincodeLookup?.pincode === searchQuery.trim() && pincodeLookup.locations.length ? (
            <>
              {serviceAreas.length > 0 && !pincodeLookup.locations.some((location) => (
                serviceAreas.some((area) => areaMatchesLocation(area, location))
              )) ? (
                <Text style={[styles.helper, { color: theme.colors.error }]}>
                  This PIN is not in your saved areas yet. You can still add it.
                </Text>
              ) : null}
              <Text style={styles.fieldLabel}>Select area for PIN {pincodeLookup.pincode}</Text>
              <View style={styles.roleGrid}>
                {pincodeLookup.locations.map((location, index) => {
                  const areaName = formatPincodeLocation(location);
                  const selected = serviceAreas.some((area) => areaMatchesLocation(area, location));
                  const selection = { name: location.name, pincode: location.pincode };
                  return (
                    <SelectionCard
                      key={`${location.pincode}-${areaName}-${index}`}
                      title={areaName}
                      value={areaName}
                      selected={selected}
                      onPress={() => setServiceAreas((current) => (
                        current.some((area) => areaMatchesLocation(area, location))
                          ? current.filter((area) => !areaMatchesLocation(area, location))
                          : [...current, selection]
                      ))}
                    />
                  );
                })}
              </View>
            </>
          ) : searchQuery.trim() !== '' && !/^\d{6}$/.test(searchQuery.trim()) ? (
            <Text style={styles.helper}>Enter a 6-digit PIN code to see area names.</Text>
          ) : null}
          {serviceAreas.length ? (
            <>
              <Text style={styles.fieldLabel}>Selected service areas</Text>
              <View style={styles.roleGrid}>
                {serviceAreas.map((area) => (
                  <SelectionCard
                    key={`${area.name}|${area.pincode}`}
                    title={formatServiceArea(area)}
                    value={formatServiceArea(area)}
                    selected
                    onPress={() => setServiceAreas((current) => current.filter((item) => (
                      item.name !== area.name || item.pincode !== area.pincode
                    )))}
                  />
                ))}
              </View>
            </>
          ) : null}
          <Text style={styles.fieldLabel}>Maximum travel radius</Text>
          <View style={styles.optionGrid}>
            {TRAVEL_RADII.map((option) => (
              <Choice key={option.value} title={option.label} selected={travelRadiusKm === option.value} onPress={() => setTravelRadiusKm(option.value)} />
            ))}
          </View>
        </>
      );
    }

    const stepLabels = ['Personal details', 'Professional details', 'Documents', 'Area details', 'Summary'];
    return (
      <>
        <StepProgress currentStep={currentStep} totalSteps={5} stepLabels={stepLabels} />
        <Text style={[styles.reviewHeading, { color: colors.text }]}>Application summary</Text>
        <Text style={styles.helper}>
          Your application, required documents, and expertise go through Super Admin review. Your profile must be complete, and both application and expertise approvals are needed before you can go online or receive jobs.
        </Text>
        <ReviewRow label="Name" value={personal.fullName} />
        <ReviewRow label="Emergency contact name" value={personal.emergencyContactName} />
        <ReviewRow label="Emergency contact number" value={personal.emergencyContact} />
        <ReviewRow label="Mobile" value={mobile} />
        <ReviewRow label="Email" value={email || 'Not provided'} />
        <ReviewRow label="Partner role" value={partnerType ? theme.roleLabels[partnerType] : 'Not selected'} />
        <ReviewRow label="Business name" value={businessName.trim() || 'Not provided'} />
        <ReviewRow label="Experience" value={experience} />
        <ReviewRow label="Qualification" value={qualification} />
        <ReviewRow label="Categories" value={categories.join(', ')} />
        <ReviewRow label="Bank name" value={bankDetails.bankName.trim() || 'Not provided'} />
        <ReviewRow label="GST number" value={gstNumber.trim() || 'Not provided'} />
        <ReviewRow
          label="Account number"
          value={bankDetails.accountNumber ? `•••• ${bankDetails.accountNumber.slice(-4)}` : 'Not provided'}
        />
        <ReviewRow
          label="Required documents"
          value={`${documents.filter((document) => document.required && document.status === 'uploaded').length} / ${roleDocuments.filter((document) => document.required).length} uploaded`}
        />
        <ReviewRow label="Service areas" value={needsServiceArea ? serviceAreas.map(formatServiceArea).join(', ') : 'Not required for this role'} />
        {needsServiceArea ? <ReviewRow label="Travel radius" value={travelRadiusKm === 0 ? 'Only full city' : `${travelRadiusKm} km`} /> : null}
        <Pressable
          style={styles.consentRow}
          onPress={() => setConsent((current) => !current)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: consent }}
        >
          <View style={[styles.checkbox, consent && { backgroundColor: colors.primary, borderColor: colors.primary }]}>{consent ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}</View>
          <Text style={styles.helper}>I confirm that the information provided is accurate and agree to the terms and conditions.</Text>
        </Pressable>
      </>
    );
  };

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    page: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md, width: '100%', maxWidth: 760, alignSelf: 'center' },
    introCard: { padding: theme.spacing.md, borderRadius: 18, marginBottom: theme.spacing.md, backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: '#D5E2FF' },
    introTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.sm },
    introTitle: { color: colors.primary, fontSize: 17, fontWeight: '800', flex: 1 },
    progressLabel: { color: colors.primary, fontSize: 11, fontWeight: '800' },
    introCopy: { color: colors.secondaryText, fontSize: 13, lineHeight: 19, marginTop: 4 },
    progressTrack: { height: 5, borderRadius: 99, backgroundColor: '#D4E1F5', marginTop: 13, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 99, backgroundColor: colors.primary },
    section: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginBottom: theme.spacing.sm, overflow: 'hidden', ...theme.elevation.low },
    sectionActive: { borderColor: colors.primary },
    sectionHeader: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm, gap: theme.spacing.sm },
    sectionHeaderRow: { flexDirection: 'column', alignItems: 'flex-start', gap: 3 },
    sectionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryLight },
    sectionCopy: { flex: 1, minWidth: 0 },
    sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
    sectionCaption: { color: colors.secondaryText, fontSize: 11, flexShrink: 1 },
    completionIcon: { color: theme.colors.success, fontSize: 16 },
    sectionBody: { borderTopWidth: 1, borderTopColor: colors.border, padding: theme.spacing.md },
    photoPicker: { alignItems: 'center', marginBottom: theme.spacing.md },
    photo: { width: 100, height: 100, borderRadius: 50 },
    photoPlaceholder: { width: 100, height: 100, borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
    photoLabel: { fontSize: 12, fontWeight: '700', marginTop: 8 },
    fieldLabel: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: theme.spacing.md, marginBottom: theme.spacing.sm },
    helper: { color: colors.secondaryText, fontSize: 12, lineHeight: 18, marginBottom: theme.spacing.sm },
    optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
    choice: { minHeight: 38, borderWidth: 1, borderColor: colors.border, borderRadius: theme.borderRadius.md, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center', backgroundColor: colors.surface },
    choiceSelected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
    choiceText: { color: colors.secondaryText, fontSize: 12, fontWeight: '600' },
    choiceTextSelected: { color: colors.primary, fontWeight: '800' },
    roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs, marginBottom: theme.spacing.xs },
    bankSuggestions: { maxHeight: 220, marginTop: -theme.spacing.sm, marginBottom: theme.spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: theme.borderRadius.md, overflow: 'hidden' },
    bankSuggestion: { minHeight: 42, justifyContent: 'center', paddingHorizontal: theme.spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    documentRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: theme.spacing.sm, marginBottom: theme.spacing.xs, gap: theme.spacing.sm },
    documentIcon: { width: 36, height: 36, borderRadius: theme.borderRadius.sm, alignItems: 'center', justifyContent: 'center' },
    documentCopy: { flex: 1 },
    documentTitle: { fontSize: 13, fontWeight: '700' },
    documentStatus: { fontSize: 11, fontWeight: '800' },
    continueButton: { marginTop: theme.spacing.md },
    reviewHeading: { fontSize: 16, fontWeight: '800', marginBottom: theme.spacing.sm },
    reviewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
    reviewLabel: { color: colors.secondaryText, fontSize: 12 },
    reviewValue: { color: colors.text, flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '700' },
    consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm, marginVertical: theme.spacing.md },
    checkbox: { width: 22, height: 22, borderWidth: 1.5, borderColor: colors.border, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
    error: { marginBottom: theme.spacing.sm },
    stickyAction: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: theme.spacing.md, paddingTop: 10, paddingBottom: 10, ...theme.elevation.medium },
    stickyActionInner: { width: '100%', maxWidth: 728, alignSelf: 'center' },
    saveDraftButton: { alignItems: 'center', justifyContent: 'center', minHeight: 40, marginTop: 4, paddingHorizontal: 8 },
    saveDraftButtonText: { color: colors.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
    infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm, marginTop: theme.spacing.md, padding: theme.spacing.sm, backgroundColor: colors.primaryLight, borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: colors.primary },
    infoIcon: { fontSize: 18 },
    infoText: { color: colors.primary, fontSize: 12, lineHeight: 17, fontWeight: '600', flex: 1, minWidth: 0, flexWrap: 'wrap' },
  });

  return (
    <SafeAreaView style={styles.container} edges={embedded ? [] : ['bottom']}>
      {!embedded ? <AppHeader title="Partner registration" subtitle="Complete each section to submit your application" onBack={handleBack} /> : null}
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {!embedded ? (
            <View style={styles.introCard}>
              <View style={styles.introTop}>
                <Text style={styles.introTitle}>Your application, one step at a time</Text>
                <Text style={styles.progressLabel}>{completedSections.length}/{sections.length} complete</Text>
              </View>
              <Text style={styles.introCopy}>Complete a section and it will save before the next one opens. You can reopen saved sections to make changes.</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${(completedSections.length / sections.length) * 100}%` }]} />
              </View>
            </View>
          ) : null}
          {error ? <ErrorMessage message={error} /> : null}
          {visibleSections.map((section) => {
            const index = sections.indexOf(section);
            const expanded = activeSection === section.id;
            const completed = completedSections.includes(section.id);
            const canOpen = sections.slice(0, index).every((previous) => completedSections.includes(previous.id));
            const icon = section.id === 'personal' ? 'person-outline'
              : section.id === 'professional' ? 'briefcase-outline'
                : section.id === 'documents' ? 'documents-outline'
                  : section.id === 'serviceArea' ? 'map-outline' : 'checkmark-done-outline';
            return (
              <View key={section.id} style={[styles.section, expanded && styles.sectionActive]}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  disabled={!canOpen || working}
                  onPress={() => setActiveSection(expanded ? null : section.id)}
                  style={styles.sectionHeader}
                >
                  <View style={styles.sectionIcon}><Ionicons name={icon} size={19} color={colors.primary} /></View>
                  <View style={styles.sectionCopy}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={[styles.sectionTitle, { fontWeight: '800' }]}>{SECTION_LABELS[section.id]}</Text>
                      <Text style={styles.sectionCaption}>{section.caption}</Text>
                    </View>
                  </View>
                  {completed
                    ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                    : !canOpen ? <Ionicons name="lock-closed-outline" size={17} color={colors.secondaryText} /> : null}
                  <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={19} color={colors.secondaryText} />
                </TouchableOpacity>
                {expanded ? (
                  <View style={styles.sectionBody}>
                    {renderSection(section.id)}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
        {activeSection ? (
          <View style={styles.stickyAction}>
            <View style={styles.stickyActionInner}>
              {activeSection === 'review' ? (
                    <>
                      <AppButton title="Submit for approval" onPress={submitApplication} loading={working} disabled={!consent} />
                      <TouchableOpacity
                        accessibilityRole="button"
                        disabled={working}
                        onPress={saveDraftAndOpenDashboard}
                        style={styles.saveDraftButton}
                      >
                        <Text style={styles.saveDraftButtonText}>Save progress and finish later from dashboard</Text>
                      </TouchableOpacity>
                    </>
              ) : (
                <AppButton
                  title={activeSection === 'personal' ? 'Save personal details'
                    : activeSection === 'professional' ? 'Save professional details'
                          : activeSection === 'documents' ? 'Save & continue (required before review)' : 'Save service areas'}
                  onPress={() => continueSection(activeSection)}
                  loading={working}
                />
              )}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const Choice: React.FC<{ title: string; selected: boolean; onPress: () => void }> = ({ title, selected, onPress }) => {
  const { colors } = useUserPreferences();
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        choiceStyles.choice,
        { backgroundColor: selected ? colors.primaryLight : colors.surface, borderColor: selected ? colors.primary : colors.border },
      ]}
    >
      <Text style={[choiceStyles.choiceText, { color: selected ? colors.primary : colors.secondaryText }, selected && choiceStyles.choiceTextSelected]}>{title}</Text>
    </TouchableOpacity>
  );
};

const choiceStyles = StyleSheet.create({
  choice: { minHeight: 38, borderWidth: 1, borderRadius: theme.borderRadius.md, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center' },
  choiceText: { fontSize: 12, fontWeight: '600' },
  choiceTextSelected: { fontWeight: '800' },
});

const ReviewRow: React.FC<{ label: string; value?: string }> = ({ label, value }) => {
  const { colors } = useUserPreferences();
  return (
    <View style={[reviewStyles.row, { borderBottomColor: colors.border }]}>
      <Text style={[reviewStyles.label, { color: colors.secondaryText }]}>{label}</Text>
      <Text style={[reviewStyles.value, { color: colors.text }]}>{value || 'Not provided'}</Text>
    </View>
  );
};

const reviewStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.md, paddingVertical: 10, borderBottomWidth: 1 },
  label: { fontSize: 12 },
  value: { flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '700' },
});
