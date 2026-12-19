import { saveProfileAndRefresh } from './saveProfile';

describe('saveProfileAndRefresh', () => {
  it('reports a failed profile write and does not refresh the account', async () => {
    const saveError = new Error('Profile endpoint failed');
    const saveProfile = jest.fn().mockRejectedValue(saveError);
    const refreshAccount = jest.fn();

    await expect(saveProfileAndRefresh({ saveProfile, refreshAccount })).rejects.toBe(saveError);
    expect(saveProfile).toHaveBeenCalledTimes(1);
    expect(refreshAccount).not.toHaveBeenCalled();
  });

  it('uses saved account data and marks save as successful if only refresh fails', async () => {
    const saved = { user: { id: 'u1', name: 'Test User' }, onboardingStatus: 'PROFILE_PENDING' };
    const refreshError = new Error('Account refresh failed');
    const applyAccount = jest.fn();
    const result = await saveProfileAndRefresh({
      saveProfile: jest.fn().mockResolvedValue(saved),
      refreshAccount: jest.fn().mockRejectedValue(refreshError),
      applyAccount,
    });

    expect(result).toBe(saved);
    expect(applyAccount).toHaveBeenCalledWith(saved);
    expect(refreshError.profileWasSaved).toBe(true);
  });

  it('prefers the refreshed account after a successful save', async () => {
    const saved = { user: { id: 'u1' } };
    const refreshed = { user: { id: 'u1' }, onboardingStatus: 'ONBOARDING_COMPLETED' };
    const refreshAccount = jest.fn().mockResolvedValue(refreshed);

    await expect(saveProfileAndRefresh({
      saveProfile: jest.fn().mockResolvedValue(saved),
      refreshAccount,
    })).resolves.toBe(refreshed);
    expect(refreshAccount).toHaveBeenCalledTimes(1);
  });
});
