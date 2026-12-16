import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import {
  isOnboardingComplete,
  onboardingRouteForStatus,
  pendingOnboardingDetails,
  shouldShowSetupReminder,
} from '../constants/onboarding';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../hooks/useAuth';
import { SplashScreen } from '../screens/Splash/SplashScreen';
import { AppNavigator } from './AppNavigator';
import { AuthNavigator } from './AuthNavigator';
import { OnboardingNavigator } from './OnboardingNavigator';
import { useNavigationTheme } from './options';

export function RootNavigator() {
  const {
    status, bootError, retry, onboardingStatus, onboarding, celebrate, postAuthRoute,
    newCompanyRegistration, sessionRestored,
  } = useAuth();
  const navigationTheme = useNavigationTheme();
  const [setupReminderVisible, setSetupReminderVisible] = useState(false);
  const setupReminderShown = useRef(false);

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
        {showOnboarding ? <OnboardingNavigator initialRoute={initialRoute} /> : null}
        {status === 'authenticated' && !showOnboarding ? <AppNavigator initialRouteName={postAuthRoute || 'Dashboard'} /> : null}
      </NavigationContainer>
      <Modal
        visible={setupReminderVisible}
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
    </>
  );
}
