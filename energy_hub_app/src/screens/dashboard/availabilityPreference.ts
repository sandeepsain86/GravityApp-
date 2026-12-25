import AsyncStorage from '@react-native-async-storage/async-storage';

const getManualOfflineKey = (userId: string) => `@energyhub/partner-manual-offline:${userId}`;

export const shouldAutoEnableAvailability = async (userId: string, isOnline: boolean) => {
  if (isOnline) return false;
  return (await AsyncStorage.getItem(getManualOfflineKey(userId))) !== 'true';
};

export const saveManualAvailabilityPreference = async (userId: string, isOnline: boolean) => {
  const key = getManualOfflineKey(userId);
  if (isOnline) {
    await AsyncStorage.removeItem(key);
    return;
  }
  await AsyncStorage.setItem(key, 'true');
};
