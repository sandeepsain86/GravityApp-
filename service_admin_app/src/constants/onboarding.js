export const ONBOARDING = {
  OTP_PENDING: 'OTP_PENDING',
  PHONE_VERIFIED: 'PHONE_VERIFIED',
  COMPANY_PENDING: 'COMPANY_PENDING',
  COMPANY_COMPLETED: 'COMPANY_COMPLETED',
  SITES_PENDING: 'SITES_PENDING',
  SITES_COMPLETED: 'SITES_COMPLETED',
  PROFILE_PENDING: 'PROFILE_PENDING',
  ONBOARDING_COMPLETED: 'ONBOARDING_COMPLETED',
};

export const ONBOARDING_STEPS = [
  { key: 'verify', label: 'Verify' },
  { key: 'profile', label: 'Personal info' },
  { key: 'company', label: 'Company' },
  { key: 'sites', label: 'Sites' },
];

export function isOnboardingComplete(status, onboarding) {
  if (status !== ONBOARDING.ONBOARDING_COMPLETED) return false;
  if (!onboarding) return true;
  if (typeof onboarding.profileCompleted === 'boolean' && !onboarding.profileCompleted) return false;
  if (typeof onboarding.companyCompleted === 'boolean' && !onboarding.companyCompleted) return false;
  if (typeof onboarding.sitesCompleted === 'boolean' && !onboarding.sitesCompleted) return false;
  return true;
}

export function hasPendingProfileDetails(onboarding) {
  return Boolean(onboarding && onboarding.profileDetailsCompleted === false);
}

export function pendingOnboardingDetails(status, onboarding) {
  const pending = [];
  const profilePending = onboarding && typeof onboarding.profileCompleted === 'boolean'
    ? !onboarding.profileCompleted
    : status === ONBOARDING.PROFILE_PENDING
      || status === ONBOARDING.PHONE_VERIFIED
      || status === ONBOARDING.OTP_PENDING;
  const companyPending = onboarding && typeof onboarding.companyCompleted === 'boolean'
    ? !onboarding.companyCompleted
    : status === ONBOARDING.COMPANY_PENDING
      || status === ONBOARDING.COMPANY_COMPLETED;
  const sitesPending = onboarding && typeof onboarding.sitesCompleted === 'boolean'
    ? !onboarding.sitesCompleted
    : status === ONBOARDING.SITES_PENDING
      || status === ONBOARDING.SITES_COMPLETED;

  if (profilePending) pending.push('Personal profile');
  if (companyPending) pending.push('Company details');
  if (sitesPending) pending.push('Factory / site details');
  return pending;
}

export function shouldShowSetupReminder(status, showOnboarding, pendingCount, sessionRestored) {
  return status === 'authenticated'
    && Boolean(showOnboarding)
    && pendingCount > 0
    && Boolean(sessionRestored);
}

export function stepIndexForStatus(status, authenticated) {
  if (!authenticated) return 0;
  switch (status) {
    case ONBOARDING.SITES_PENDING:
    case ONBOARDING.SITES_COMPLETED:
    case ONBOARDING.ONBOARDING_COMPLETED:
      return 3;
    case ONBOARDING.COMPANY_PENDING:
    case ONBOARDING.COMPANY_COMPLETED:
      return 2;
    case ONBOARDING.PROFILE_PENDING:
      return 1;
    case ONBOARDING.OTP_PENDING:
    case ONBOARDING.PHONE_VERIFIED:
    default:
      return 1;
  }
}

export function onboardingRouteForStatus(status) {
  switch (status) {
    case ONBOARDING.COMPANY_PENDING:
    case ONBOARDING.COMPANY_COMPLETED:
      return 'CompanyDetails';
    case ONBOARDING.SITES_PENDING:
    case ONBOARDING.SITES_COMPLETED:
      return 'Sites';
    case ONBOARDING.ONBOARDING_COMPLETED:
      return 'OnboardingComplete';
    case ONBOARDING.PROFILE_PENDING:
    case ONBOARDING.PHONE_VERIFIED:
    case ONBOARDING.OTP_PENDING:
    default:
      return 'PersonalDetails';
  }
}

export function onboardingStatusLabel(status) {
  switch (status) {
    case ONBOARDING.ONBOARDING_COMPLETED:
      return 'Onboarding complete';
    case ONBOARDING.PROFILE_PENDING:
      return 'Personal info still needed';
    case ONBOARDING.SITES_PENDING:
    case ONBOARDING.SITES_COMPLETED:
      return 'Sites still needed';
    case ONBOARDING.COMPANY_PENDING:
    case ONBOARDING.COMPANY_COMPLETED:
      return 'Company still needed';
    case ONBOARDING.PHONE_VERIFIED:
      return 'Personal info still needed';
    default:
      return 'Setup in progress';
  }
}
