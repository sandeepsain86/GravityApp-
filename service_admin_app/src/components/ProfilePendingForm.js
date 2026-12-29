import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { profileApi, companyApi, siteApi } from '../api/resources';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../theme/ThemeContext';
import { getErrorMessage } from '../utils/errors';
import { pickProfilePhoto } from '../utils/pickPhoto';
import { isValidGstin, normalizeGstin } from '../utils/gst';
import { companyIndustryOptions } from '../utils/companyIndustries';
import { useCatalog } from '../flows/useCatalog';
import { Glyph } from './Glyph';
import { Banner } from './Banner';
import { Button } from './ui/Button';
import { Select } from './ui/Select';
import { TextField } from './TextField';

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
  { value: 'home', label: 'Home' },
  { value: 'office', label: 'Office' },
  { value: 'factory', label: 'Factory' },
  { value: 'shop', label: 'Shop' },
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
  sites: ['siteName', 'siteAddress', 'siteCity', 'siteType', 'siteLandmark', 'siteContactPerson', 'siteContactNumber'],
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
    siteName: '', siteAddress: '', siteCity: '', siteType: '', siteLandmark: '', siteUseGps: false, siteContactPerson: '', siteContactNumber: '',
    expertise: [],
    aadhaarFile: null, panFile: null, addressFile: null, licenseFile: null,
  };
}

function fieldLabel(key) {
  const labels = {
    firstName: 'First name', middleName: 'Middle name', lastName: 'Last name', mobile: 'Mobile number',
    email: 'Email', gender: 'Gender', dob: 'Date of birth', address: 'Full address', city: 'City',
    state: 'State', pincode: 'Pincode', profession: 'Profession / occupation', experience: 'Experience',
    companyName: 'Company / business name', designation: 'Designation', workAddress: 'Work address',
    workTimeFrom: 'Working time from', workTimeTo: 'Working time to', businessType: 'Business type',
    gstNumber: 'GST number', panNumber: 'PAN number', siteName: 'Site name', siteAddress: 'Site address',
    siteCity: 'Site city', siteType: 'Site type', expertise: 'Expertise (select at least one)',
  };
  return labels[key] || key;
}

function requiredField(key) {
  const required = new Set([
    'firstName', 'lastName', 'mobile', 'email', 'gender', 'dob', 'address', 'city', 'state', 'pincode',
    'profession', 'experience', 'businessType', 'panNumber', 'aadhaarNumber', 'aadhaarFile',
    'siteName', 'siteAddress', 'siteCity', 'siteType', 'expertise',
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
  const { refreshAccount } = useAuth();
  const { groups } = useCatalog('industry');
  const industryOptions = companyIndustryOptions(groups.industry);
  const [values, setValues] = useState(emptyValues);
  const [activeTab, setActiveTab] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});
  const scrollRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    profileApi.get().then((data) => {
      if (!mounted || !data) return;
      const saved = data.profile || data.user || {};
      setValues((current) => ({
        ...current,
        firstName: saved.fullName ? String(saved.fullName).split(/\s+/)[0] || '' : current.firstName,
        lastName: saved.fullName && String(saved.fullName).trim().split(/\s+/).length > 1
          ? String(saved.fullName).trim().split(/\s+/).slice(-1)[0]
          : current.lastName,
        mobile: saved.phone || current.mobile,
        email: saved.email || current.email,
      }));
    }).catch(() => { });
    return () => { mounted = false; };
  }, []);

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
        return !!(current.businessType && current.panNumber.trim());
      case 'documents':
        return !!(current.aadhaarNumber.trim() && current.aadhaarFile);
      case 'sites':
        return !!(current.siteName.trim() && current.siteAddress.trim() && current.siteCity.trim() && current.siteType);
      case 'expertise':
        return (current.expertise || []).length > 0;
      default:
        return true;
    }
  }

  function setValue(key, value) {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    setFormError('');
  }

  async function pickDocument(key) {
    try {
      const image = await pickProfilePhoto(false);
      if (image) setValues((current) => ({ ...current, [key]: image }));
    } catch (err) {
      setPhotoPickError(getErrorMessage(err));
    }
  }

  const [photoPickError, setPhotoPickError] = useState('');

  function validate() {
    const errors = {};
    if (!values.firstName.trim() || values.firstName.trim().length < 2) errors.firstName = 'Enter your first name.';
    if (!values.lastName.trim() || values.lastName.trim().length < 2) errors.lastName = 'Enter your last name.';
    if (!/^\d{10}$/.test(values.mobile.replace(/\D/g, ''))) errors.mobile = 'Enter a 10-digit mobile number.';
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = 'Enter a valid email.';
    if (!values.gender) errors.gender = 'Select your gender.';
    if (!values.dob) errors.dob = 'Enter your date of birth.';
    if (!values.address.trim()) errors.address = 'Enter your full address.';
    if (!values.city.trim()) errors.city = 'Enter your city.';
    if (!values.state) errors.state = 'Select your state.';
    if (!/^\d{6}$/.test(values.pincode.trim())) errors.pincode = 'Enter a 6-digit pincode.';
    if (!values.profession.trim()) errors.profession = 'Enter your profession.';
    if (!values.experience) errors.experience = 'Select your experience.';
    if (!values.businessType) errors.businessType = 'Select your business type.';
    if (!values.industry) errors.industry = 'Select your industry type.';
    if (!isValidGstin(values.gstNumber)) errors.gstNumber = 'Enter a valid 15-character GSTIN (e.g. 27AAPFU0939F1ZV).';
    if (!values.panNumber.trim()) errors.panNumber = 'Enter your PAN number.';
    if (!values.aadhaarNumber.trim()) errors.aadhaarNumber = 'Enter your Aadhaar number.';
    if (!values.aadhaarFile) errors.aadhaarFile = 'Upload your Aadhaar card photo.';
    if (!values.siteName.trim()) errors.siteName = 'Enter the site name.';
    if (!values.siteAddress.trim()) errors.siteAddress = 'Enter the site address.';
    if (!values.siteCity.trim()) errors.siteCity = 'Enter the site city.';
    if (!values.siteType) errors.siteType = 'Select the site type.';
    if (!values.siteLandmark.trim() && !values.siteUseGps) {
      errors.siteLandmark = 'Add a nearby landmark or use GPS.';
    }
    if (!(values.expertise || []).length) errors.expertise = 'Select at least one expertise.';
    return errors;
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
    try {
      // 1) Company details (backend needs GSTIN + industry + city)
      const company = await companyApi.create({
        companyName: values.companyName.trim(),
        gst: normalizeGstin(values.gstNumber),
        industry: values.industry,
        city: values.siteCity.trim() || values.city.trim(),
      });
      // 2) Primary site for that company
      await siteApi.create(company && company.id ? company.id : (company && company.company && company.company.id) || '', {
        siteName: values.siteName.trim(),
        fullAddress: values.siteAddress.trim(),
        city: values.siteCity.trim(),
        landmark: values.siteLandmark.trim(),
        latitude: null,
        longitude: null,
        siteType: values.siteType,
        isPrimary: true,
      });
      // 3) Full profile save
      await profileApi.update({
        fullName: [values.firstName, values.middleName, values.lastName].filter(Boolean).join(' ').trim(),
      });
      await refreshAccount().catch(() => { });
      if (onSubmittedRef.current) onSubmittedRef.current();
      if (onSubmitted) onSubmitted();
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
            onChangeText={(next) => setValue(field, next)}
            keyboardType={['mobile', 'businessPhone', 'siteContactNumber', 'pincode'].includes(field) ? 'phone-pad' : 'default'}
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
            Add your primary site. More sites can be added later from Sites.
          </Text>
        ) : null}
        {(TAB_FIELDS[tabKey] || []).map((field) => renderField(field))}
        <Banner message={formError || photoPickError} />
        <View style={styles.actions}>
          <Button title="Save Draft" variant="secondary" onPress={() => { }} disabled={submitting} />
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
