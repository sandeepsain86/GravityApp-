import {
  ONBOARDING,
  ONBOARDING_STEPS,
  isOnboardingComplete,
  hasPendingProfileDetails,
  onboardingRouteForStatus,
  pendingOnboardingDetails,
  shouldShowSetupReminder,
  stepIndexForStatus,
} from '../constants/onboarding';

describe('registration onboarding order', () => {
  it('routes verified users through personal info, company, and sites', () => {
    expect(onboardingRouteForStatus(ONBOARDING.PROFILE_PENDING)).toBe('PersonalDetails');
    expect(onboardingRouteForStatus(ONBOARDING.COMPANY_PENDING)).toBe('CompanyDetails');
    expect(onboardingRouteForStatus(ONBOARDING.SITES_PENDING)).toBe('Sites');
  });

  it('shows the same order in the progress header', () => {
    expect(ONBOARDING_STEPS.map((step) => step.label)).toEqual([
      'Verify',
      'Personal info',
      'Company',
      'Sites',
    ]);
    expect(stepIndexForStatus(ONBOARDING.PROFILE_PENDING, true)).toBe(1);
    expect(stepIndexForStatus(ONBOARDING.COMPANY_PENDING, true)).toBe(2);
    expect(stepIndexForStatus(ONBOARDING.SITES_PENDING, true)).toBe(3);
  });

  it('does not treat a completed status as finished when required details are missing', () => {
    const incomplete = {
      profileCompleted: true,
      companyCompleted: true,
      sitesCompleted: false,
    };
    expect(isOnboardingComplete(ONBOARDING.ONBOARDING_COMPLETED, incomplete)).toBe(false);
    expect(pendingOnboardingDetails(ONBOARDING.ONBOARDING_COMPLETED, incomplete))
      .toEqual(['Factory / site details']);
  });

  it('allows the dashboard only after all required onboarding details are complete', () => {
    const complete = {
      profileCompleted: true,
      companyCompleted: true,
      sitesCompleted: true,
    };
    expect(isOnboardingComplete(ONBOARDING.ONBOARDING_COMPLETED, complete)).toBe(true);
  });

  it('keeps the pending-profile popup enabled after basic onboarding is complete', () => {
    expect(hasPendingProfileDetails({ profileDetailsCompleted: false })).toBe(true);
    expect(hasPendingProfileDetails({ profileDetailsCompleted: true })).toBe(false);
    expect(hasPendingProfileDetails(undefined)).toBe(false);
  });

  it('shows the unfinished-setup reminder only when an incomplete setup is restored', () => {
    expect(shouldShowSetupReminder('authenticated', true, 2, false)).toBe(false);
    expect(shouldShowSetupReminder('authenticated', true, 2, true)).toBe(true);
    expect(shouldShowSetupReminder('authenticated', true, 0, true)).toBe(false);
    expect(shouldShowSetupReminder('unauthenticated', true, 2, true)).toBe(false);
  });
});
