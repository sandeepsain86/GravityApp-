import { useNavigation, useRoute } from '@react-navigation/native';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { companyApi } from '../../api/resources';
import { AppBar } from '../../components/AppBar';
import { CompanyForm } from '../../components/forms/CompanyForm';
import { ProgressHeader } from '../../components/ProgressHeader';
import { Screen } from '../../components/Screen';
import { ONBOARDING } from '../../constants/onboarding';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../theme/ThemeContext';
import { Banner } from '../../components/Banner';
import { BrandMark } from '../../components/BrandMark';
import { Button } from '../../components/ui/Button';
import { useEffect, useRef, useState } from 'react';

export function CompanyDetailsScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const {
    company, onboardingStatus, refreshAccount, newCompanyRegistration, logout,
  } = useAuth();
  const { colors, type, reduceMotion } = useTheme();
  const entrance = useRef(new Animated.Value(0)).current;
  const settings = route.name === 'Company';
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalError, setApprovalError] = useState('');
  const approvalStatus = company?.approvalStatus || 'approved';
  const canResubmit = ['needs_information', 'rejected'].includes(approvalStatus);

  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return;
    }
    Animated.timing(entrance, {
      toValue: 1,
      duration: 480,
      useNativeDriver: true,
    }).start();
  }, [entrance, reduceMotion]);

  async function resubmitApproval() {
    if (!company?.id) return;
    setApprovalBusy(true);
    setApprovalError('');
    try {
      await companyApi.resubmit(company.id);
      await refreshAccount();
    } catch (error) {
      setApprovalError(error?.message || 'Could not resubmit company approval.');
    } finally {
      setApprovalBusy(false);
    }
  }

  async function goBack() {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    await logout();
  }

  async function onSubmit(payload) {
    const body = {
      companyName: payload.companyName,
      gst: payload.gst,
      industry: payload.industry,
      city: payload.city,
    };
    if (newCompanyRegistration && company && company.id) {
      await companyApi.create({ ...body, copyFromCompanyId: company.id });
    } else if (company && company.id) {
      await companyApi.update(company.id, body);
    } else {
      await companyApi.create(body);
    }
    await refreshAccount();
    if (!settings) navigation.navigate('Sites');
  }

  return (
    <Screen
      header={(
        <AppBar
          title="Company Details"
          onBack={settings ? () => navigation.goBack() : undefined}
        />
      )}
    >
      <Animated.View
        style={[
          styles.page,
          {
            opacity: entrance,
            transform: [{
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            }],
          },
        ]}
      >
        {settings ? null : (
          <ProgressHeader
            status={newCompanyRegistration ? ONBOARDING.COMPANY_PENDING : onboardingStatus}
          />
        )}
        <View style={[styles.heroCard, { backgroundColor: colors.primaryLight, borderColor: colors.border, shadowColor: colors.primary }]}>
          <View style={[styles.brandSeal, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <BrandMark size="sm" />
          </View>
          <View style={styles.heroCopy}>
            <Text style={[styles.eyebrow, { color: colors.accentText }]}>WORKSPACE SETUP</Text>
            <Text style={type.display} accessibilityRole="header">Company details</Text>
            <Text style={styles.heroDetail}>
              {settings
                ? 'Edits are saved to the currently selected company workspace.'
                : newCompanyRegistration
                  ? 'Create a new workspace from your saved company details.'
                  : 'Set up once — details will be ready for every booking.'}
            </Text>
          </View>
        </View>
        {approvalStatus !== 'approved' ? (
          <View style={styles.approvalStack}>
            <Banner
              tone={approvalStatus === 'rejected' || approvalStatus === 'suspended' ? 'error' : 'warning'}
              message={company?.approvalReason
                ? `Company status: ${approvalStatus}. ${company.approvalReason}`
                : `Company status: ${approvalStatus}.`}
            />
            {canResubmit ? (
              <Button
                title="Resubmit for approval"
                loading={approvalBusy}
                onPress={resubmitApproval}
              />
            ) : null}
            {approvalError ? <Banner message={approvalError} tone="error" /> : null}
          </View>
        ) : null}
        <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <CompanyForm
            key={company ? company.id : 'new'}
            initial={company ? {
              companyName: company.companyName || '',
              gst: company.gstNumber || company.gst || '',
              industry: company.industry || '',
              city: company.city || '',
              companySize: company.companySize || '',
              contactName: company.contactName || '',
            } : undefined}
            submitLabel={settings ? 'Save company' : 'Next ›'}
            onBack={settings ? undefined : goBack}
            onSubmit={onSubmit}
          />
        </View>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: 16,
  },
  heroCard: {
    minHeight: 118,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.26)',
    backgroundColor: 'rgba(18, 100, 216, 0.10)',
    shadowColor: '#19A7FF',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
  },
  brandSeal: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(67, 230, 245, 0.34)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  heroCopy: {
    flex: 1,
  },
  eyebrow: {
    color: '#43E6F5',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 4,
  },
  heroDetail: {
    marginTop: 4,
    color: '#C4E5F2',
    fontSize: 13,
    lineHeight: 18,
  },
  approvalStack: {
    gap: 12,
  },
  formCard: {
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(184, 244, 255, 0.20)',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
  },
});
