import { authApi } from '../api/auth.api';
import { notificationApi } from '../api/resources';
import { setAccessToken } from '../api/client';
import { getDeviceMeta } from '../storage/preferences';
import { secureStorage } from '../storage/secureStorage';

async function withDevice(body) {
  try {
    const device = await getDeviceMeta();
    return { ...device, ...body };
  } catch (_error) {
    return body;
  }
}

async function persist(data) {
  setAccessToken(data.accessToken);
  await secureStorage.save({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
  });
  return data;
}

async function clearLocalSession() {
  setAccessToken(null);
  await secureStorage.clear();
}

export const authService = {
  async sendOtp(body) {
    return authApi.sendOtp(await withDevice(body));
  },
  async verifyOtp(body) {
    return persist(await authApi.verifyOtp(await withDevice(body)));
  },
  async logout() {
    const stored = await secureStorage.get();
    try {
      try {
        await notificationApi.deletePushToken();
      } catch (error) {
        console.error('FCM token delete failed:', error);
      }
      if (stored && stored.refreshToken) {
        await authApi.logout(stored.refreshToken);
      }
    } finally {
      await clearLocalSession();
    }
  },
  async logoutAll() {
    try {
      await notificationApi.deletePushToken();
    } catch (error) {
      console.error('FCM token delete failed:', error);
    }
    await authApi.logoutAll();
    await clearLocalSession();
  },
  updateProfile: authApi.updateProfile,
  verifyEmail: authApi.verifyEmail,
  resendVerification: authApi.resendVerification,
  adminOverview: authApi.adminOverview,
};
