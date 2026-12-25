import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { saveManualAvailabilityPreference, shouldAutoEnableAvailability } from '../availabilityPreference';

describe('partner availability preference', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('auto-enables an offline partner until they manually opt out', async () => {
    expect(await shouldAutoEnableAvailability('partner-1', false)).toBe(true);

    await saveManualAvailabilityPreference('partner-1', false);

    expect(await shouldAutoEnableAvailability('partner-1', false)).toBe(false);
    expect(await shouldAutoEnableAvailability('partner-2', false)).toBe(true);
  });

  it('clears the opt-out after the partner manually goes online', async () => {
    await saveManualAvailabilityPreference('partner-1', false);
    await saveManualAvailabilityPreference('partner-1', true);

    expect(await shouldAutoEnableAvailability('partner-1', false)).toBe(true);
  });

  it('does not auto-toggle a partner who is already online', async () => {
    expect(await shouldAutoEnableAvailability('partner-1', true)).toBe(false);
  });
});
