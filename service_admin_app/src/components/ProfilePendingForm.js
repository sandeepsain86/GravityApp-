import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { profileApi, companyApi, siteApi } from '../api/resources';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../theme/ThemeContext';
import { getErrorMessage } from '../utils/errors';
import { formatCoordinate } from '../utils/format';
import { pickProfilePhoto } from '../utils/pickPhoto';
import { captureCurrentLocation } from '../location/gps';
import { isValidGstin, normalizeGstin } from '../utils/gst';
import { companyIndustryOptions } from '../utils/companyIndustries';
import { saveProfileAndRefresh } from '../flows/saveProfile';
import { useCatalog } from '../flows/useCatalog';
import { Glyph } from './Glyph';
import { Banner } from './Banner';
import { Button } from './ui/Button';
import { Select } from './ui/Select';
import { TextField } from './TextField';
import { LocationCard } from './ui/LocationCard';

const INDIAN_STATES = [
  'Rajasthan', 'Delhi', 'Maharashtra', 'Gujarat', 'Uttar Pradesh', 'Punjab',
  'Haryana', 'Madhya Pradesh', 'Karnataka', 'Tamil Nadu', 'Telangana', 'Other',
];

const EXPERIENCE_OPTIONS = [
  { value: '0-1', label: '0-1 years' },
  { value: '1-3', label: '1-3 years' },
  { value: '3-5', label: '3-5 years' },
  { value: '5+', label: '5+ years' },
];

const BUSINESS_TYPE_OPTIONS = [
  { value: 'individual', label: 'Individual' },
  { value: 'proprietorship', label: 'Proprietorship' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'pvt_ltd', label: 'Pvt Ltd' },
];

const BANK_OPTIONS = ['SBI', 'HDFC', 'ICICI', 'PNB', 'Axis', 'Other']
  .map((bank) => ({ value: bank.toLowerCase(), label: bank }));

const SITE_TYPE_OPTIONS = [
  { value: 'factory', label: 'Factory' },
  { value: 'plant', label: 'Plant' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'office', label: 'Office' },
  { value: 'other', label: 'Other' },
];

const EXPERTISE_OPTIONS = [
  'Solar Installation', 'Inverter Repair', 'Battery Service', 'Panel Cleaning',
  'Wiring', 'Maintenance', 'AMC Service', 'Site Survey',
];

const TABS = [
  { key: 'personal', label: 'Personal', required: true },
  { key: 'professional', label: 'Professional', required: true },
  { key: 'business', label: 'Business', required: true },
  { key: 'bank', label: 'Bank', required: false },
  { key: 'documents', label: 'Documents', required: true },
  { key: 'sites', label: 'Sites', required: true },
  { key: 'expertise', label: 'Expertise', required: true },
];

const TAB_FIELDS = {
  personal: ['firstName', 'middleName', 'lastName', 'mobile', 'email', 'gender', 'dob', 'address', 'city', 'state', 'pincode'],
  professional: ['profession', 'experience', 'companyName', 'designation', 'workAddress'],
  business: ['companyName', 'industry', 'gstNumber', 'businessType', 'panNumber'],
  bank: ['accountHolderName', 'bankName', 'accountNumber', 'confirmAccountNumber', 'ifscCode', 'branchName', 'upiId'],
  documents: ['aadhaarNumber', 'aadhaarFile'],
  sites: ['siteName', 'siteAddress', 'siteCity', 'sitePincode', 'siteType', 'siteLandmark', 'siteContactPerson', 'siteContactNumber'],
  expertise: ['expertise'],
};

function emptyValues() {
  return {
    firstName: '', middleName: '', lastName: '', mobile: '', email: '', gender: '',
    dob: '', address: '', city: '', state: '', pincode: '',
    profession: '', experience: '', companyName: '', industry: '', designation: '', workAddress: '',
    workTimeFrom: '', workTimeTo: '',
    businessType: '', gstNumber: '', panNumber: '', businessEmail: '', businessPhone: '', businessAddress: '',
    accountHolderName: '', bankName: '', accountNumber: '', confirmAccountNumber: '', ifscCode: '', branchName: '', upiId: '',
    aadhaarNumber: '',
    siteName: '', siteAddress: '', siteCity: '', sitePincode: '', siteType: '', siteLandmark: '',
    siteLatitude: null, siteLongitude: null, siteContactPerson: '', siteContactNumber: '',
    expertise: [],
    aadhaarFile: null, panFile: null, addressFile: null, licenseFile: null,
  };
}

const PROFILE_DETAIL_KEYS = Object.keys(emptyValues());

function profileDetailsPayload(values) {
  return PROFILE_DETAIL_KEYS.reduce((details, key) => {
    details[key] = values[key];
    return details;
  }, {});
}

function fieldLabel(key) {
  const labels = {
    firstName: 'First name', middleName: 'Middle name', lastName: 'Last name', mobile: 'Mobile number',
    email: 'Email', gender: 'Gender', dob: 'Date of birth', address: 'Full address', city: 'City',
    state: 'State', pincode: 'Pincode', profession: 'Profession / occupation', experience: 'Experience',
    companyName: 'Company / business name', designation: 'Designation', workAddress: 'Work address',
    workTimeFrom: 'Working time from', workTimeTo: 'Working time to', businessType: 'Business type',
    gstNumber: 'GST number', panNumber: 'PAN number', aadhaarNumber: 'Aadhaar number',
    siteName: 'Site name', siteAddress: 'Site address',
    siteCity: 'Site city', sitePincode: 'Site PIN code', siteType: 'Site type', siteLandmark: 'Nearby landmark',
    siteContactPerson: 'Site contact person', siteContactNumber: 'Site contact number',
    expertise: 'Expertise (select at least one)',
  };
  return labels[key] || key;
}

function hasSiteGps(latitude, longitude) {
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

function hasCoordinateValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

function hasSiteLocation(values) {
  const hasLatitude = hasCoordinateValue(values.siteLatitude);
  const hasLongitude = hasCoordinateValue(values.siteLongitude);
  return hasSiteGps(values.siteLatitude, values.siteLongitude)
    || (!hasLatitude && !hasLongitude && String(values.siteLandmark || '').trim().length >= 2);
}

function requiredField(key) {
  const required = new Set([
    'firstName', 'lastName', 'mobile', 'email', 'gender', 'dob', 'address', 'city', 'state', 'pincode',
    'profession', 'experience', 'companyName', 'businessType', 'industry', 'gstNumber',
    'panNumber', 'aadhaarNumber', 'aadhaarFile',
    'siteName', 'siteAddress', 'siteCity', 'sitePincode', 'siteType', 'expertise',
  ]);
  return required.has(key);
}

export function ProfilePendingForm({
  onSubmitted,
  submitting,
  setSubmitting,
  formError,
  setFormError,
}) {
  const { colors } = useTheme();
  const { refreshAccount, applyAccount } = useAuth();
  const { groups } = useCatalog('industry');
  const industryOptions = companyIndustryOptions(groups.industry);
  const [values, setValues] = useState(emptyValues);
  const editedFields = useRef(new Set());
  const [activeTab, setActiveTab] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});
  const scrollRef = useRef(null);
  const [companyId, setCompanyId] = useState(null);
  const [companyApprovalStatus, setCompanyApprovalStatus] = useState('approved');
  const [siteId, setSiteId] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState('');
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    let mounted = true;
    profileApi.get().then(async (data) => {
      if (!mounted || !data) return;
      const saved = data.profile || data.user || {};
      const details = data.profileDetails || {};
      const company = data.company || null;
      let savedSite = null;
      if (company && company.id) {
        setCompanyId(company.id);
        const approvalStatus = company.approvalStatus || 'approved';
        setCompanyApprovalStatus(approvalStatus);
        if (approvalStatus === 'approved') {
          try {
            const siteResult = await siteApi.list(company.id);
            const savedSites = Array.isArray(siteResult && siteResult.sites) ? siteResult.sites : [];
            savedSite = savedSites.find((site) => site.isPrimary) || savedSites[0] || null;
            setSiteId(savedSite && savedSite.id ? savedSite.id : null);
          } catch (error) {
            if (mounted) setFormError(getErrorMessage(error));
          }
        }
      }
      const fullNameParts = String(saved.fullName || '').trim().split(/\s+/).filter(Boolean);
      const defaults = emptyValues();
      const savedValue = (key, fallback) => {
        const value = details[key];
        return Object.prototype.hasOwnProperty.call(details, key)
          && value !== null && value !== undefined && value !== ''
          ? value
          : fallback === undefined ? defaults[key] : fallback;
      };
      const loadedValues = {
        ...Object.keys(defaults).reduce((result, key) => {
          result[key] = savedValue(key);
          return result;
        }, {}),
        firstName: savedValue('firstName', fullNameParts[0] || defaults.firstName),
        middleName: savedValue('middleName', fullNameParts.length > 2 ? fullNameParts.slice(1, -1).join(' ') : defaults.middleName),
        lastName: savedValue('lastName', fullNameParts.length > 1 ? fullNameParts[fullNameParts.length - 1] : defaults.lastName),
        mobile: savedValue('mobile', saved.phone || defaults.mobile),
        email: savedValue('email', saved.email || defaults.email),
        companyName: savedValue('companyName', company && company.companyName || defaults.companyName),
        industry: savedValue('industry', company && company.industry || defaults.industry),
        businessType: savedValue('businessType', company && company.businessType || defaults.businessType),
        gstNumber: savedValue('gstNumber', company && (company.gstNumber || company.gst) || defaults.gstNumber),
        panNumber: savedValue('panNumber', company && company.panNumber || defaults.panNumber),
        city: savedValue('city', company && company.city || defaults.city),
        state: savedValue('state', company && company.state || defaults.state),
        pincode: savedValue('pincode', company && company.pincode || defaults.pincode),
        siteName: savedValue('siteName', savedSite && savedSite.siteName || defaults.siteName),
        siteAddress: savedValue('siteAddress', savedSite && (savedSite.fullAddress || savedSite.address) || defaults.siteAddress),
        siteCity: savedValue('siteCity', savedSite && savedSite.city || defaults.siteCity),
        sitePincode: savedValue('sitePincode', savedSite && savedSite.pincode || defaults.sitePincode),
        siteType: savedValue('siteType', savedSite && savedSite.siteType || defaults.siteType),
        siteLandmark: savedValue('siteLandmark', savedSite && savedSite.landmark || defaults.siteLandmark),
        siteLatitude: savedValue('siteLatitude', savedSite && savedSite.latitude),
        siteLongitude: savedValue('siteLongitude', savedSite && savedSite.longitude),
        siteContactPerson: savedValue('siteContactPerson', savedSite && savedSite.siteContactName || defaults.siteContactPerson),
        siteContactNumber: savedValue('siteContactNumber', savedSite && savedSite.siteContactPhone || defaults.siteContactNumber),
        confirmAccountNumber: savedValue('confirmAccountNumber', details.accountNumber || defaults.confirmAccountNumber),
      };
      setValues((current) => {
        const merged = { ...loadedValues };
        editedFields.current.forEach((key) => {
          merged[key] = current[key];
        });
        return merged;
      });
    }).catch((error) => {
      if (mounted) setFormError(getErrorMessage(error));
    });
    return () => { mounted = false; };
  }, [setFormError]);

  const totalRequired = useMemo(() => TABS.filter((tab) => tab.required).length, []);
  const completedTabs = useMemo(
    () => TABS.filter((tab) => tab.required && tabComplete(tab.key, values)).length,
    [values],
  );
  const percent = Math.min(100, Math.round((completedTabs / totalRequired) * 100));

  function tabComplete(key, current) {
    switch (key) {
      case 'personal':
        return !!(current.firstName.trim() && current.lastName.trim() && current.mobile.trim()
          && current.email.trim() && current.gender && current.dob && current.address.trim()
          && current.city.trim() && current.state && current.pincode.trim());
      case 'professional':
        return !!(current.profession.trim() && current.experience);
      case 'business':
        return !!(current.companyName.trim() && current.industry && current.gstNumber.trim()
          && current.businessType && current.panNumber.trim());
      case 'documents':
        return !!(current.aadhaarNumber.trim() && current.aadhaarFile);
      case 'sites':
        return !!(current.siteName.trim() && current.siteAddress.trim() && current.siteCity.trim()
          && current.sitePincode.trim() && current.siteType && hasSiteLocation(current));
      case 'expertise':
        return (current.expertise || []).length > 0;
      default:
        return true;
    }
  }

  function setValue(key, value) {
    editedFields.current.add(key);
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    setFormError('');
    setSaveMessage('');
  }

  async function pickDocument(key) {
    try {
      const image = await pickProfilePhoto(false);
      if (image && image.length > 900_000) {
        setPhotoPickError('Choose a smaller document image (under 900 KB).');
        return;
      }
      if (image) {
        editedFields.current.add(key);
        setValues((current) => ({ ...current, [key]: image }));
        setPhotoPickError('');
      }
    } catch (err) {
      setPhotoPickError(getErrorMessage(err));
    }
  }

  const [photoPickError, setPhotoPickError] = useState('');

  async function pinSiteLocation() {
    setLocating(true);
    setLocationNote('');
    try {
      const result = await captureCurrentLocation();
      if (result.status === 'granted') {
        setValue('siteLatitude', result.latitude);
        setValue('siteLongitude', result.longitude);
        setLocationNote(`Pinned at ${formatCoordinate(result.latitude)}, ${formatCoordinate(result.longitude)}.`);
      } else {
        setLocationNote(result.message || 'GPS is unavailable. Add a nearby landmark instead.');
      }
    } catch (error) {
      setLocationNote(getErrorMessage(error));
    } finally {
      setLocating(false);
    }
  }

  function validate() {
    const errors = {};
    if (!values.firstName.trim() || values.firstName.trim().length < 2) errors.firstName = 'Enter your first name.';
    if (!values.lastName.trim() || values.lastName.trim().length < 2) errors.lastName = 'Enter your last name.';
    const mobileDigits = values.mobile.replace(/\D/g, '');
    if (!/^\d{10}$/.test(mobileDigits.length === 12 && mobileDigits.startsWith('91')
      ? mobileDigits.slice(2)
      : mobileDigits)) errors.mobile = 'Enter a 10-digit mobile number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = 'Enter a valid email.';
    if (!values.gender) errors.gender = 'Select your gender.';
    if (!values.dob) errors.dob = 'Enter your date of birth.';
    if (!values.address.trim()) errors.address = 'Enter your full address.';
    if (!values.city.trim()) errors.city = 'Enter your city.';
    if (!values.state) errors.state = 'Select your state.';
    if (!/^\d{6}$/.test(values.pincode.trim())) errors.pincode = 'Enter a 6-digit pincode.';
    if (!values.profession.trim()) errors.profession = 'Enter your profession.';
    if (!values.experience) errors.experience = 'Select your experience.';
    if (!values.businessType) errors.businessType = 'Select your business type.';
    if (!values.companyName.trim()) errors.companyName = 'Enter your company or business name.';
    if (!values.industry) errors.industry = 'Select your industry type.';
    if (!isValidGstin(values.gstNumber)) errors.gstNumber = 'Enter a valid 15-character GSTIN (e.g. 27AAPFU0939F1ZV).';
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(values.panNumber.trim())) errors.panNumber = 'Enter a valid 10-character PAN number.';
    if (!/^\d{12}$/.test(values.aadhaarNumber.trim())) errors.aadhaarNumber = 'Enter a valid 12-digit Aadhaar number.';
    if (!values.aadhaarFile) errors.aadhaarFile = 'Upload your Aadhaar card photo.';
    if (!values.siteName.trim()) errors.siteName = 'Enter the site name.';
    if (!values.siteAddress.trim()) errors.siteAddress = 'Enter the site address.';
    if (!values.siteCity.trim()) errors.siteCity = 'Enter the site city.';
    if (!/^\d{6}$/.test(values.sitePincode.trim())) errors.sitePincode = 'Enter a 6-digit site PIN code.';
    if (!values.siteType) errors.siteType = 'Select the site type.';
    const hasLatitudeValue = hasCoordinateValue(values.siteLatitude);
    const hasLongitudeValue = hasCoordinateValue(values.siteLongitude);
    const hasGps = hasSiteGps(values.siteLatitude, values.siteLongitude);
    if (hasLatitudeValue !== hasLongitudeValue) {
      errors.siteLandmark = 'Enter both GPS coordinates or add a nearby landmark.';
    } else if (hasLatitudeValue && !hasGps) {
      errors.siteLandmark = 'GPS coordinates are invalid. Capture GPS again or add a nearby landmark.';
    } else if (!hasLatitudeValue && values.siteLandmark.trim().length < 2) {
      errors.siteLandmark = 'Add a nearby landmark or use GPS.';
    }
    if (values.siteContactNumber.trim() && !/^\d{10}$/.test(values.siteContactNumber.replace(/\D/g, ''))) {
      errors.siteContactNumber = 'Enter a 10-digit site contact number.';
    }
    const bankStarted = ['accountHolderName', 'bankName', 'accountNumber', 'confirmAccountNumber', 'ifscCode']
      .some((key) => String(values[key] || '').trim());
    if (bankStarted) {
      if (!values.accountHolderName.trim()) errors.accountHolderName = 'Enter the account holder name.';
      if (!values.bankName) errors.bankName = 'Select your bank.';
      if (!/^\d{9,18}$/.test(values.accountNumber.trim())) errors.accountNumber = 'Enter a valid bank account number.';
      if (values.confirmAccountNumber !== values.accountNumber) errors.confirmAccountNumber = 'Account numbers do not match.';
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(values.ifscCode.trim())) errors.ifscCode = 'Enter a valid IFSC code.';
    }
    if (!(values.expertise || []).length) errors.expertise = 'Select at least one expertise.';
    return errors;
  }

  async function saveDraft() {
    setSubmitting(true);
    setFormError('');
    setSaveMessage('');
    try {
      await profileApi.update({ profileDetails: profileDetailsPayload(values) });
      setSaveMessage('Draft saved. You can finish and submit it later.');
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function submit() {
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      const firstBad = TABS.findIndex((tab) => TAB_FIELDS[tab.key]
        && TAB_FIELDS[tab.key].some((field) => errors[field]));
      if (firstBad >= 0) {
        setActiveTab(firstBad);
        setTimeout(() => scrollRef.current && scrollRef.current.scrollTo({ y: 0, animated: true }), 200);
      }
      setFormError('Please fill all mandatory (*) details before submitting.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    setSaveMessage('');
    try {
      const details = profileDetailsPayload(values);
      await profileApi.update({ profileDetails: details });

      const companyFields = {
        companyName: values.companyName.trim(),
        gst: normalizeGstin(values.gstNumber),
        industry: values.industry,
        city: values.city.trim(),
        state: values.state,
        pincode: values.pincode.trim(),
        address: values.businessAddress.trim() || values.address.trim(),
        businessType: values.businessType,
        panNumber: values.panNumber.trim().toUpperCase(),
      };
      let companyResult;
      if (companyId) {
        companyResult = await companyApi.update(companyId, companyFields);
      } else {
        try {
          companyResult = await companyApi.create(companyFields);
        } catch (error) {
          if (error.code !== 'COMPANY_EXISTS') throw error;
          const owned = await companyApi.mine();
          const gstNumber = normalizeGstin(companyFields.gst);
          const existingCompany = (owned.companies || []).find((item) => (
            normalizeGstin(item.gstNumber || item.gst || '') === gstNumber
          ));
          if (!existingCompany) throw error;
          companyResult = { company: existingCompany };
        }
      }
      const savedCompany = companyResult && (companyResult.company || companyResult);
      const savedCompanyId = savedCompany && savedCompany.id || companyId;
      if (!savedCompanyId) throw new Error('The company was saved but its ID was not returned.');
      setCompanyId(savedCompanyId);
      const savedApprovalStatus = savedCompany && savedCompany.approvalStatus
        || companyApprovalStatus;
      setCompanyApprovalStatus(savedApprovalStatus);

      if (savedApprovalStatus === 'approved') {
        let savedSiteId = siteId;
        if (!savedSiteId) {
          const existingSites = await siteApi.list(savedCompanyId);
          const rows = Array.isArray(existingSites && existingSites.sites) ? existingSites.sites : [];
          const existingSite = rows.find((site) => site.isPrimary) || rows[0];
          savedSiteId = existingSite && existingSite.id;
        }
        const siteFields = {
          siteName: values.siteName.trim(),
          fullAddress: values.siteAddress.trim(),
          city: values.siteCity.trim(),
          state: values.state,
          pincode: values.sitePincode.trim(),
          landmark: values.siteLandmark.trim() || undefined,
          latitude: values.siteLatitude,
          longitude: values.siteLongitude,
          siteContactName: values.siteContactPerson.trim(),
          siteContactPhone: values.siteContactNumber.trim(),
          siteType: values.siteType,
          isPrimary: true,
        };
        if (savedSiteId) await siteApi.update(savedSiteId, siteFields);
        else {
          const siteResult = await siteApi.create(savedCompanyId, siteFields);
          savedSiteId = siteResult && siteResult.site && siteResult.site.id;
        }
        setSiteId(savedSiteId || null);
      }

      await saveProfileAndRefresh({
        saveProfile: () => profileApi.update({
          fullName: [values.firstName, values.middleName, values.lastName].filter(Boolean).join(' ').trim(),
          email: values.email.trim(),
          profileDetails: details,
          submitProfile: true,
        }),
        refreshAccount,
        applyAccount,
      });
      if (onSubmittedRef.current) onSubmittedRef.current();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const onSubmittedRef = useRef(onSubmitted);
  useEffect(() => { onSubmittedRef.current = onSubmitted; }, [onSubmitted]);

  function renderField(field) {
    const error = fieldErrors[field];
    const value = values[field] || '';
    const siteGpsReady = hasSiteGps(values.siteLatitude, values.siteLongitude);
    switch (field) {
      case 'gender':
        return (
          <Select
            key={field}
            label="Gender *"
            value={value}
            placeholder="Select gender..."
            options={[
              { value: 'male', label: 'Male' },
              { value: 'female', label: 'Female' },
              { value: 'other', label: 'Other' },
            ]}
            onChange={(next) => setValue('gender', next)}
            error={error}
          />
        );
      case 'state':
        return (
          <Select
            key={field}
            label="State *"
            value={value}
            placeholder="Select state..."
            options={INDIAN_STATES.map((state) => ({ value: state, label: state }))}
            onChange={(next) => setValue('state', next)}
            error={error}
          />
        );
      case 'experience':
        return (
          <Select
            key={field}
            label="Experience *"
            value={value}
            placeholder="Select experience..."
            options={EXPERIENCE_OPTIONS}
            onChange={(next) => setValue('experience', next)}
            error={error}
          />
        );
      case 'businessType':
        return (
          <Select
            key={field}
            label="Business type *"
            value={value}
            placeholder="Select business type..."
            options={BUSINESS_TYPE_OPTIONS}
            onChange={(next) => setValue('businessType', next)}
            error={error}
          />
        );
      case 'industry':
        return (
          <Select
            key={field}
            label="Industry type *"
            value={value}
            placeholder="Select industry..."
            options={industryOptions}
            searchable
            searchPlaceholder="Search industries..."
            searchAccessibilityLabel="Search industries"
            onChange={(next) => setValue('industry', next)}
            error={error}
            helper={industryOptions.length ? undefined : 'Unable to load industries right now.'}
          />
        );
      case 'bankName':
        return (
          <Select
            key={field}
            label="Bank"
            value={value}
            placeholder="Select bank..."
            options={BANK_OPTIONS}
            onChange={(next) => setValue('bankName', next)}
          />
        );
      case 'siteType':
        return (
          <Select
            key={field}
            label="Site type *"
            value={value}
            placeholder="Select site type..."
            options={SITE_TYPE_OPTIONS}
            onChange={(next) => setValue('siteType', next)}
            error={error}
          />
        );
      case 'dob':
        return (
          <TextField
            key={field}
            label="Date of birth *"
            value={value}
            onChangeText={(next) => setValue('dob', next)}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
            error={error}
          />
        );
      case 'sitePincode':
        return (
          <TextField
            key={field}
            label="Site PIN code *"
            value={value}
            onChangeText={(next) => setValue(field, next.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            error={error}
          />
        );
      case 'siteLandmark':
        return (
          <TextField
            key={field}
            label={`Nearby landmark${siteGpsReady ? ' (optional with GPS)' : ' *'}`}
            value={value}
            onChangeText={(next) => setValue(field, next)}
            placeholder="e.g. Near main gate"
            hint={siteGpsReady ? 'A landmark is optional when GPS coordinates are valid.' : 'Required if you cannot capture GPS coordinates.'}
            error={error}
          />
        );
      case 'aadhaarFile':
        return (
          <View key={field} style={styles.docRow}>
            <Button
              title={values.aadhaarFile ? 'Aadhaar photo added ✓' : '+ Upload Aadhaar card photo *'}
              variant={values.aadhaarFile ? 'secondary' : 'outline'}
              onPress={() => pickDocument('aadhaarFile')}
            />
            {error ? <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text> : null}
          </View>
        );
      case 'expertise':
        return (
          <View key={field} style={styles.chipWrap}>
            <Text style={[styles.chipHeading, { color: colors.text }]}>Expertise * (select at least one)</Text>
            <View style={styles.chipRow}>
              {EXPERTISE_OPTIONS.map((option) => {
                const selected = values.expertise.includes(option);
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setValue('expertise', selected
                      ? values.expertise.filter((item) => item !== option)
                      : [...values.expertise, option])}
                    style={[
                      styles.chip,
                      {
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.primaryLight : colors.surface,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: selected ? colors.primary : colors.textSecondary }]}>
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {error ? <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text> : null}
          </View>
        );
      default:
        return (
          <TextField
            key={field}
            label={`${fieldLabel(field)}${requiredField(field) ? ' *' : ''}`}
            value={value}
            onChangeText={(next) => setValue(
              field,
              field === 'siteContactNumber' ? next.replace(/\D/g, '').slice(0, 10) : next,
            )}
            keyboardType={['mobile', 'businessPhone', 'siteContactNumber', 'pincode'].includes(field) ? 'phone-pad' : 'default'}
            maxLength={field === 'siteContactNumber' ? 10 : undefined}
            error={error}
            multiline={['address', 'siteAddress', 'workAddress', 'businessAddress'].includes(field)}
          />
        );
    }
  }

  function activeTabKey() {
    return TABS[activeTab] ? TABS[activeTab].key : 'personal';
  }

  const tabKey = activeTabKey();

  return (
    <View style={styles.form}>
      <View style={[styles.head, { borderBottomColor: colors.border }]}>
        <View style={[styles.headAvatar, { backgroundColor: colors.primaryLight }]}>
          <Glyph name="user" color={colors.primary} size={20} />
        </View>
        <View style={styles.headCopy}>
          <Text style={[styles.headTitle, { color: colors.text }]}>Your profile is pending</Text>
          <Text style={[styles.headSub, { color: colors.textSecondary }]}>
            Profile {percent}% filled · {100 - percent}% remaining
          </Text>
          <View style={[styles.gauge, { backgroundColor: colors.surfaceTertiary }]}>
            <View style={[styles.gaugeFill, { width: `${percent}%`, backgroundColor: colors.primary }]} />
          </View>
        </View>
      </View>

      <View style={[styles.tabStrip, { borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabStripInner}>
          {TABS.map((tab, index) => {
            const active = index === activeTab;
            const done = tabComplete(tab.key, values);
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setActiveTab(index)}
                style={[styles.tab, active && { backgroundColor: colors.primaryLight }]}
              >
                <Text style={[styles.tabText, { color: active ? colors.primary : colors.textSecondary }]}>
                  {tab.label}{done ? ' ✓' : ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
      >
        {tabKey === 'bank' ? (
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            Bank details are optional — you can add them later.
          </Text>
        ) : null}
        {tabKey === 'sites' ? (
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            Add your primary site and full location. GPS coordinates or a nearby landmark are required; if GPS is unavailable, enter the landmark instead. More sites can be added later from Sites.
          </Text>
        ) : null}
        {tabKey === 'sites' ? (
          <LocationCard
            ready={hasSiteGps(values.siteLatitude, values.siteLongitude)}
            loading={locating}
            detail={hasSiteGps(values.siteLatitude, values.siteLongitude)
              ? `${formatCoordinate(values.siteLatitude)}, ${formatCoordinate(values.siteLongitude)}`
              : ''}
            actionLabel={hasSiteGps(values.siteLatitude, values.siteLongitude)
              ? 'Update GPS'
              : 'Use GPS'}
            onPress={pinSiteLocation}
          />
        ) : null}
        {tabKey === 'sites' && locationNote ? (
          <Text style={[styles.note, { color: colors.textSecondary }]}>{locationNote}</Text>
        ) : null}
        {(TAB_FIELDS[tabKey] || []).map((field) => renderField(field))}
        <Banner message={formError || photoPickError} />
        {saveMessage ? <Text style={[styles.note, { color: colors.success || colors.textSecondary }]}>{saveMessage}</Text> : null}
        <View style={styles.actions}>
          <Button
            title={submitting ? 'Saving…' : 'Save Draft'}
            variant="secondary"
            onPress={saveDraft}
            disabled={submitting}
          />
          <Button
            title={submitting ? 'Submitting…' : 'Save & Submit for Approval'}
            onPress={submit}
            loading={submitting}
            disabled={submitting}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    flex: 1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headCopy: {
    flex: 1,
    gap: 3,
  },
  headTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  headSub: {
    fontSize: 11,
    lineHeight: 14,
  },
  gauge: {
    height: 7,
    borderRadius: 6,
    overflow: 'hidden',
  },
  gaugeFill: {
    height: 7,
    borderRadius: 6,
  },
  tabStrip: {
    borderBottomWidth: 1,
  },
  tabStripInner: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  body: {
    padding: 16,
    gap: 12,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
  },
  chipWrap: {
    gap: 8,
  },
  chipHeading: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  docRow: {
    gap: 6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
