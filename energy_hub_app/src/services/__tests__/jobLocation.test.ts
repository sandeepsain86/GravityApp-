import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation, { GeolocationResponse } from '@react-native-community/geolocation';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { captureJobLocation } from '../jobLocation';

const realDevicePosition: GeolocationResponse = {
  coords: {
    latitude: 12.9716,
    longitude: 77.5946,
    altitude: 920,
    accuracy: 8,
    altitudeAccuracy: 4,
    heading: 120,
    speed: 1.5,
  },
  timestamp: Date.now(),
};

describe('job GPS capture', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('uses the device GPS coordinates in a demo build', async () => {
    const demoGlobal = globalThis as typeof globalThis & { __DEMO_BUILD__?: boolean };
    const previousDemoBuild = demoGlobal.__DEMO_BUILD__;
    const platformDescriptor = Object.getOwnPropertyDescriptor(Platform, 'OS');
    demoGlobal.__DEMO_BUILD__ = true;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    jest.mocked(Geolocation.getCurrentPosition).mockImplementation((success) => {
      success(realDevicePosition);
    });

    try {
      await expect(captureJobLocation()).resolves.toEqual({
        status: 'granted',
        location: {
          latitude: 12.9716,
          longitude: 77.5946,
          accuracyM: 8,
          headingDegrees: 120,
          speedMps: 1.5,
        },
      });
      expect(Geolocation.getCurrentPosition).toHaveBeenCalled();
    } finally {
      if (previousDemoBuild === undefined) delete demoGlobal.__DEMO_BUILD__;
      else demoGlobal.__DEMO_BUILD__ = previousDemoBuild;
      if (platformDescriptor) Object.defineProperty(Platform, 'OS', platformDescriptor);
    }
  });
});
