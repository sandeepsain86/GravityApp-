import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import {
  isOnboardingComplete,
  hasPendingProfileDetails,
  onboardingRouteForStatus,
  pendingOnboardingDetails,
  shouldShowSetupReminder,
} from '../constants/onboarding';
import { Modal } from '../components/ui/Modal';
import { ProfilePendingDialog } from '../components/ProfilePendingDialog';
import { useAuth } from '../hooks/useAuth';
import { SplashScreen } from '../screens/Splash/SplashScreen';
import { AppNavigator } from './AppNavigator';
import { AuthNavigator } from './AuthNavigator';
import { OnboardingNavigator } from './OnboardingNavigator';
import { useNavigationTheme } from './options';

export function RootNavigator() {
  const {
    status, bootError, retry, onboardingStatus, onboarding, celebrate, postAuthRoute,
    newCompanyRegistration, sessionRestored, company, refreshAccount, logout,
  } = useAuth();
  const navigationTheme = useNavigationTheme();
  const [setupReminderVisible, setSetupReminderVisible] = useState(false);
  const [profilePendingVisible, setProfilePendingVisible] = useState(false);
  const [approvalRefreshLoading, setApprovalRefreshLoading] = useState(false);
  const [approvalRefreshError, setApprovalRefreshError] = useState('');
  const setupReminderShown = useRef(false);

  const companyUnderReview = status === 'authenticated'
    && company?.approvalStatus === 'pending';
  const complete = isOnboardingComplete(onboardingStatus, onboarding);
  const showOnboarding = status === 'authenticated'
    && (!complete || celebrate || newCompanyRegistration);
  const pendingDetails = pendingOnboardingDetails(onboardingStatus, onboarding);
  const hasPendingSetup = status === 'authenticated' && showOnboarding && pendingDetails.length > 0;
  const initialRoute = newCompanyRegistration
    ? 'CompanyDetails'
    : celebrate
    ? 'OnboardingComplete'
    : onboardingRouteForStatus(onboardingStatus);

  // Personal details are collected on their own screen before the dashboard;
  // every remaining pending step (company, sites, full profile) is filled in
  // the profile-pending popup over the dashboard instead of separate screens.
  const personalDetailsPending = status === 'authenticated'
    && showOnboarding
    && pendingDetails.includes('Personal profile');
  const profilePendingSetup = status === 'authenticated'
    && !personalDetailsPending
    && ((showOnboarding && pendingDetails.length > 0) || hasPendingProfileDetails(onboarding));
  const companyApprovalPending = companyUnderReview
    && !personalDetailsPending
    && !hasPendingProfileDetails(onboarding);
  const shouldShowOnboardingScreens = Boolean(showOnboarding && personalDetailsPending);

  const refreshCompanyApproval = async () => {
    setApprovalRefreshLoading(true);
    setApprovalRefreshError('');
    try {
      await refreshAccount();
    } catch (error) {
      setApprovalRefreshError(error?.message || 'Could not refresh company approval status.');
    } finally {
      setApprovalRefreshLoading(false);
    }
  };

  useEffect(() => {
    if (!hasPendingSetup) {
      setupReminderShown.current = false;
      setSetupReminderVisible(false);
      return;
    }
    if (shouldShowSetupReminder(status, showOnboarding, pendingDetails.length, sessionRestored)
      && !setupReminderShown.current) {
      setupReminderShown.current = true;
      setSetupReminderVisible(true);
    }
  }, [hasPendingSetup, status, showOnboarding, pendingDetails.length, sessionRestored]);

  useEffect(() => {
    if (profilePendingSetup && status === 'authenticated' && !personalDetailsPending) {
      setProfilePendingVisible(true);
    }
  }, [profilePendingSetup, personalDetailsPending, status]);

  if (status === 'loading') {
    return <SplashScreen />;
  }

  if (status === 'offline') {
    return <SplashScreen message={bootError} onRetry={retry} />;
  }

  return (
    <>
      <NavigationContainer theme={navigationTheme}>
        {status !== 'authenticated' ? <AuthNavigator /> : null}
        {shouldShowOnboardingScreens ? <OnboardingNavigator initialRoute={initialRoute} /> : null}
        {status === 'authenticated' && !companyUnderReview && !shouldShowOnboardingScreens ? <AppNavigator initialRouteName={postAuthRoute || 'Dashboard'} /> : null}
      </NavigationContainer>
      {companyApprovalPending ? (
        <Modal
          visible
          title="Company approval pending"
          description="Your company registration is under review. The app will be available after approval."
          onClose={() => {}}
          secondaryAction={{ label: 'Sign out', onPress: logout }}
          primaryAction={{
            label: 'Check status',
            onPress: refreshCompanyApproval,
            loading: approvalRefreshLoading,
          }}
        >
          {approvalRefreshError ? <Text>{approvalRefreshError}</Text> : null}
          {company.approvalReason ? <Text>{company.approvalReason}</Text> : null}
        </Modal>
      ) : null}
      <Modal
        visible={setupReminderVisible && !profilePendingSetup && !companyUnderReview}
        title="Your setup is not finished"
        description="Complete your required details to unlock the full app and enjoy the complete Energy Hub journey."
        onClose={() => setSetupReminderVisible(false)}
        primaryAction={{
          label: 'Continue setup',
          onPress: () => setSetupReminderVisible(false),
        }}
      >
        {pendingDetails.length ? (
          <Text>{`Pending: ${pendingDetails.join(' • ')}`}</Text>
        ) : null}
      </Modal>
      {profilePendingSetup && (!companyUnderReview || hasPendingProfileDetails(onboarding)) ? (
        <ProfilePendingDialog
          visible={profilePendingVisible}
          onClose={() => setProfilePendingVisible(false)}
        />
      ) : null}
    </>
  );
}
