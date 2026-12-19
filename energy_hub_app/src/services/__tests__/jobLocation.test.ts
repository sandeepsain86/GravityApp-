import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation, { GeolocationResponse } from '@react-native-community/geolocation';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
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
  const platformDescriptor = Object.getOwnPropertyDescriptor(Platform, 'OS');

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    if (platformDescriptor) Object.defineProperty(Platform, 'OS', platformDescriptor);
  });

  it('uses coarse location when Android grants approximate location only', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
    } as Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>);
    jest.mocked(Geolocation.getCurrentPosition).mockImplementation((success) => {
      success(realDevicePosition);
    });

    await expect(captureJobLocation()).resolves.toMatchObject({ status: 'granted' });
    expect(PermissionsAndroid.requestMultiple).toHaveBeenCalledWith(
      [
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      ],
    );
    expect(Geolocation.getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: false }),
    );
  });

  it('falls back to network location when a fine-accuracy request is unavailable', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockImplementation(async (permission) => (
      permission === PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
    ));
    const getCurrentPosition = jest.mocked(Geolocation.getCurrentPosition);
    getCurrentPosition
      .mockImplementationOnce((_success, failure) => {
        failure({
          code: 2,
          message: 'GPS fix timed out',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      })
      .mockImplementationOnce((success) => {
        success(realDevicePosition);
      });

    await expect(captureJobLocation()).resolves.toMatchObject({ status: 'granted' });
    expect(getCurrentPosition).toHaveBeenNthCalledWith(
      1,
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: true }),
    );
    expect(getCurrentPosition).toHaveBeenNthCalledWith(
      2,
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: false }),
    );
  });

  it('does not request a location fix when both Android permissions are denied', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
    } as Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>);

    await expect(captureJobLocation()).resolves.toEqual({ status: 'denied', location: null });
    expect(Geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });
});
