import React from 'react';
import { AppState } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import { DarkTheme, DefaultTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator, NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { useAuth } from '../providers/AuthProvider';
import { useRegistration } from '../providers/RegistrationProvider';
import { SplashScreen } from '../screens/splash/SplashScreen';
import { RoleBasedDashboard } from '../screens/dashboard/RoleBasedDashboard';
import { GetStartedScreen } from '../screens/auth/GetStartedScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { OtpScreen } from '../screens/auth/OtpScreen';
import { RoleSelectScreen } from '../screens/auth/RoleSelectScreen';
import { ApplicationStatus, UserRole } from '../types';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { UserProfileSetupScreen } from '../screens/auth/UserProfileSetupScreen';
import { RegistrationRedirectScreen } from '../screens/auth/RegistrationRedirectScreen';
import { StatusScreen } from '../screens/dashboard/StatusScreen';
import { JobsScreen } from '../screens/marketplace/JobsScreen';
import { HelpSupportScreen } from '../screens/marketplace/HelpSupportScreen';
import { LegalScreen } from '../screens/marketplace/LegalScreen';
import { JobDetailScreen } from '../screens/marketplace/JobDetailScreen';
import { MaskedCallScreen } from '../screens/marketplace/MaskedCallScreen';
import { ChatScreen } from '../screens/marketplace/ChatScreen';
import { ChatListScreen } from '../screens/marketplace/ChatListScreen';
import { DeliveryScreen } from '../screens/marketplace/DeliveryScreen';
import { IncomingHardwareScreen } from '../screens/marketplace/IncomingHardwareScreen';
import { WorkshopJobDetailScreen } from '../screens/marketplace/WorkshopJobDetailScreen';
import { SupplierCatalogScreen } from '../screens/marketplace/SupplierCatalogScreen';
import { ScheduleScreen } from '../screens/marketplace/ScheduleScreen';
import { PartnerProfileScreen } from '../screens/marketplace/PartnerProfileScreen';
import { ReferralsScreen } from '../screens/marketplace/ReferralsScreen';
import { EarningsScreen } from '../screens/marketplace/EarningsScreen';
import { SpecializationsScreen } from '../screens/marketplace/SpecializationsScreen';
import { JobCompletedScreen } from '../screens/marketplace/JobCompletedScreen';
import { WorkshopScreen } from '../screens/marketplace/PartnerScreens';
import { NotificationsScreen } from '../screens/marketplace/NotificationsScreen';
import { SupplierProductFormScreen } from '../screens/marketplace/SupplierProductFormScreen';
import { AdminScheduleScreen } from '../screens/marketplace/AdminScheduleScreen';
import type { SupplierProduct } from '../screens/marketplace/SupplierProductFormScreen';
import { theme } from '../components/theme';
import { PartnerNavigationBar } from './PartnerNavigationBar';
import { useUserPreferences } from '../providers/UserPreferencesProvider';
import { useNewJobPopup } from '../providers/NewJobPopupProvider';
import { apiService } from '../services/api';
import { initializePush } from '../services/push';
import { chatSystem } from '../services/chat';

export type RootStackParamList = {
  Splash: undefined;
  Home: { approvalPending?: boolean } | undefined;
  GetStarted: undefined;
  Login: undefined;
  Otp: { mobile: string; purpose: 'login' | 'registration'; devOtp?: string };
  RoleSelect: { mobile: string; roleSelectionToken: string; roles: Array<{ userId: number; role: UserRole; status: string; registrationId?: number | null }> };
  Register: undefined;
  UserProfileSetup: {
    registrationId: string;
    mobile: string;
    partnerRole?: UserRole;
  };
  PersonalInfo: {
    registrationId: string;
    mobile: string;
    email?: string;
    partnerRole?: UserRole;
    initialSection?: 'personal' | 'professional' | 'documents' | 'serviceArea' | 'review';
    resumeFromProfile?: boolean;
  } | undefined;
  Status: { registrationId: string; status: ApplicationStatus; message?: string; partnerName?: string };
  Jobs: { mode?: 'open' | 'mine' | 'delivery' } | undefined;
  JobDetail: { jobId: number; job?: any };
  MaskedCall: { jobId: number; job?: any };
  JobMessages: { jobId: number; job?: any };
  ChatScreen: { type: 'support' | 'job'; chatId?: string; jobId?: number };
  ChatList: undefined;
  Delivery: { jobId: number; job?: any };
  SupplierCatalog: undefined;
  SupplierProductForm: { product?: SupplierProduct } | undefined;
  Earnings: undefined;
  Schedule: undefined;
  AdminSchedule: undefined;
  PartnerProfile: undefined;
  Referrals: undefined;
  Notifications: undefined;
  HelpSupport: undefined;
  Legal: undefined;
  Specializations: undefined;
  JobCompleted: {
    jobId?: number;
    referenceId?: string;
    serviceCharge?: number;
    partsTotal?: number;
    totalBill?: number;
    payoutAmount?: number;
  };
  Workshop: { mode?: 'repair' | 'panel'; tab?: 'requests' | 'queue' } | undefined;
  IncomingHardware: undefined;
  WorkshopJobDetail: { jobId: number; mode: 'repair' | 'panel'; job?: any };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const AuthScreens = (
  <>
    <Stack.Screen name="GetStarted" component={GetStartedScreen} />
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="Otp" component={OtpScreen} />
    <Stack.Screen name="RoleSelect" component={RoleSelectScreen} />
    <Stack.Screen name="Register" component={RegisterScreen} />
  </>
);

const AdminScreens = (
  <>
    <Stack.Screen name="AdminSchedule" component={AdminScheduleScreen} />
    <Stack.Screen name="PartnerProfile" component={PartnerProfileScreen} />
  </>
);

const AuthenticatedScreens = (
  <>
    <Stack.Screen name="Home" component={RoleBasedDashboard} />
    {/* Registration flow - always available so a partner can
        (re)start or resume onboarding from the dashboard. */}
    <Stack.Screen name="PersonalInfo" component={RegistrationRedirectScreen} />
    <Stack.Screen name="UserProfileSetup" component={UserProfileSetupScreen} />
    {/* Post-registration screens */}
    <Stack.Screen name="Status" component={StatusScreen} />
    <Stack.Screen name="Jobs" component={JobsScreen} />
    <Stack.Screen name="JobDetail" component={JobDetailScreen} />
    <Stack.Screen name="MaskedCall" component={MaskedCallScreen} />
    <Stack.Screen name="JobMessages" component={ChatScreen} />
    <Stack.Screen name="ChatScreen" component={ChatScreen} />
    <Stack.Screen name="ChatList" component={ChatListScreen} />
    <Stack.Screen name="Delivery" component={DeliveryScreen} />
    <Stack.Screen name="IncomingHardware" component={IncomingHardwareScreen} />
    <Stack.Screen name="WorkshopJobDetail" component={WorkshopJobDetailScreen} />
    <Stack.Screen name="SupplierCatalog" component={SupplierCatalogScreen} />
    <Stack.Screen name="SupplierProductForm" component={SupplierProductFormScreen} />
    <Stack.Screen name="Earnings" component={EarningsScreen} />
    <Stack.Screen name="Schedule" component={ScheduleScreen} />
    <Stack.Screen name="PartnerProfile" component={PartnerProfileScreen} />
    <Stack.Screen name="Referrals" component={ReferralsScreen} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
    <Stack.Screen name="Legal" component={LegalScreen} />
    <Stack.Screen name="Specializations" component={SpecializationsScreen} />
    <Stack.Screen name="JobCompleted" component={JobCompletedScreen} />
    <Stack.Screen name="Workshop" component={WorkshopScreen} />
  </>
);

const TAB_BAR_HIDDEN_ROUTES = new Set([
  'Splash',
  'GetStarted',
  'Login',
  'Otp',
  'RoleSelect',
  'Register',
  'PersonalInfo',
  'UserProfileSetup',
  'Status',
  'JobDetail',
  'MaskedCall',
  'JobMessages',
  'Delivery',
  'WorkshopJobDetail',
  'JobCompleted',
]);

export const RootNavigator: React.FC = () => {
  const {
    isLoading,
    isAuthenticated,
    user,
    previewRole,
    postLoginRoute,
    clearPostLoginRoute,
  } = useAuth();
  const { draft: registrationDraft } = useRegistration();
  const activeRole = previewRole || user?.role;
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const pendingFcmRef = React.useRef<any>(null);
  const openFcmChat = React.useCallback(async (remote: any) => {
    const data = remote && remote.data;
    if (data?.type === 'support' || data?.type === 'support_chat') {
      if (navigationRef.isReady()) {
        navigationRef.navigate('HelpSupport');
      } else {
        pendingFcmRef.current = remote;
      }
      return;
    }
    if (data?.type === 'support_chat_open') {
      const payload = await apiService.openSupportChat();
      const chat = payload?.data || payload;
      navigationRef.navigate('ChatScreen', { type: 'support', chatId: chat.chatId });
      return;
    }
    if (
      (data?.type === 'job' || data?.type === 'job_update')
      && data.jobId
      && data.route !== 'ChatScreen'
      && data.route !== 'JobMessages'
    ) {
      if (!navigationRef.isReady()) {
        pendingFcmRef.current = remote;
        return;
      }
      const response = await apiService.getJob(data.jobId);
      navigationRef.navigate('JobDetail', { jobId: Number(data.jobId), job: response.data });
      return;
    }
    if (data?.type !== 'job_message' || !data.jobId) return;
    if (!navigationRef.isReady()) {
      pendingFcmRef.current = remote;
      return;
    }
    const response = await apiService.getJob(data.jobId);
    navigationRef.navigate('JobMessages', { jobId: Number(data.jobId), job: response.data });
  }, [navigationRef]);
  React.useEffect(() => {
    if (!isAuthenticated) return undefined;
    let unsubscribePush: (() => void) | undefined;
    void initializePush(async (token) => {
      await apiService.registerPushToken(token);
      await chatSystem.connect(token);
    }).then((unsubscribe) => {
      unsubscribePush = unsubscribe;
    }).catch((error) => console.error('Partner push setup failed:', error));
    const unsubscribeOpened = messaging().onNotificationOpenedApp(openFcmChat);
    void messaging().getInitialNotification().then((remote) => {
      if (remote) void openFcmChat(remote);
    });
    const appState = AppState.addEventListener('change', (state) => {
      chatSystem.setAppState(state === 'active' ? 'active' : 'background');
    });
    return () => {
      unsubscribeOpened();
      unsubscribePush?.();
      appState.remove();
    };
  }, [isAuthenticated, navigationRef, openFcmChat]);
  const jobPopup = useNewJobPopup();
  React.useEffect(() => {
    jobPopup?.setNavigationRef(navigationRef);
  }, [jobPopup, navigationRef]);
  const [currentRoute, setCurrentRoute] = React.useState<{ name: string; params?: object } | null>(null);
  const homeApprovalState = currentRoute?.name === 'Home'
    ? (currentRoute.params as { approvalPending?: boolean } | undefined)?.approvalPending
    : undefined;
  const partnerApprovalPending = activeRole !== 'admin'
    && (homeApprovalState === true
      || (homeApprovalState !== false
        && ['pending', 'under_review', 'needs_information'].includes(user?.status || '')));
  const wasAuthenticated = React.useRef(isAuthenticated);
  const previousRole = React.useRef(activeRole);

  const updateCurrentRoute = () => {
    const route = navigationRef.getCurrentRoute();
    setCurrentRoute(route ? { name: route.name, params: route.params } : null);
    if (pendingFcmRef.current) {
      const pending = pendingFcmRef.current;
      pendingFcmRef.current = null;
      void openFcmChat(pending);
    }
  };

  const roleLandingRoute = () => {
    return { name: 'Home' as const };
  };

  React.useEffect(() => {
    if (isLoading || !isAuthenticated) {
      wasAuthenticated.current = isAuthenticated;
      return;
    }

    const shouldOpenAdmin = activeRole === 'admin';
    const shouldResumeRegistration = Boolean(
      registrationDraft?.registrationId
      && (user?.status === 'needs_information'
        || (user?.status === 'pending' && Number(registrationDraft.currentStep || 1) < 5))
      && user?.role !== 'admin'
      && (!registrationDraft.partnerRole || registrationDraft.partnerRole === user?.role)
    );
    const currentIsAdmin = currentRoute?.name === 'AdminSchedule';
    const roleChanged = previousRole.current !== activeRole;
    if (navigationRef.isReady() && (!wasAuthenticated.current || roleChanged || currentIsAdmin !== shouldOpenAdmin)) {
      const initialRoute = postLoginRoute || (shouldOpenAdmin
        ? { name: 'AdminSchedule' as const }
        : shouldResumeRegistration
          ? {
            name: 'Home' as const,
          }
          : roleLandingRoute());
      navigationRef.reset({
        index: 0,
        routes: [initialRoute],
      });
      clearPostLoginRoute();
      updateCurrentRoute();
    }

    wasAuthenticated.current = true;
    previousRole.current = activeRole;
  }, [isLoading, isAuthenticated, activeRole, currentRoute?.name, postLoginRoute, clearPostLoginRoute, registrationDraft, user]);

  const { appearance, colors } = useUserPreferences();
  const navigationTheme = {
    ...(appearance === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(appearance === 'dark' ? DarkTheme : DefaultTheme).colors,
      background: colors.background,
      card: colors.surface,
      text: colors.mainText,
      border: colors.border,
      primary: colors.primary,
      notification: colors.accent,
    },
  };

  const onPressTab = (route: string, params?: Record<string, string>) => {
    switch (route) {
      case 'Jobs':
        navigationRef.navigate('Jobs', { mode: (params?.mode as 'open' | 'mine' | 'delivery') || 'open' });
        break;
      case 'Workshop':
        navigationRef.navigate('Workshop', {
          mode: params?.mode as 'repair' | 'panel',
          tab: params?.tab as 'requests' | 'queue',
        });
        break;
      case 'Schedule':
        navigationRef.navigate('Schedule');
        break;
      case 'AdminSchedule':
        navigationRef.navigate('AdminSchedule');
        break;
      case 'Earnings':
        navigationRef.navigate('Earnings');
        break;
      case 'PartnerProfile':
        navigationRef.navigate('PartnerProfile');
        break;
      case 'HelpSupport':
        navigationRef.navigate('HelpSupport');
        break;
      case 'Home':
        navigationRef.navigate('Home');
        break;
      case 'IncomingHardware':
        navigationRef.navigate('IncomingHardware');
        break;
      case 'SupplierCatalog':
        navigationRef.navigate('SupplierCatalog');
        break;
    }
  };

  const screenOptions: NativeStackNavigationOptions = {
    headerShown: false,
    contentStyle: { backgroundColor: colors.background },
  };

  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme} onReady={updateCurrentRoute} onStateChange={updateCurrentRoute}>
      <React.Fragment>
        <Stack.Navigator id="RootStack" screenOptions={screenOptions}>
          {isLoading ? (
            <Stack.Screen name="Splash" component={SplashScreen} />
          ) : !isAuthenticated ? (
            AuthScreens
          ) : user?.role === 'admin' ? (
            AdminScreens
          ) : (
            AuthenticatedScreens
          )}
        </Stack.Navigator>
        {!isLoading
          && isAuthenticated
          && currentRoute
          && !TAB_BAR_HIDDEN_ROUTES.has(currentRoute.name)
          && !(currentRoute.name === 'Home' && partnerApprovalPending) ? (
          <PartnerNavigationBar
            currentRouteName={currentRoute.name}
            currentRouteParams={currentRoute.params}
            role={activeRole}
            onPressTab={onPressTab}
          />
        ) : null}
      </React.Fragment>
    </NavigationContainer>
  );
};
