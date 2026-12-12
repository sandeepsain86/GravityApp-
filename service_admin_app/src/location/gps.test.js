import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import { captureCurrentLocation } from './gps';

jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: jest.fn(),
    watchPosition: jest.fn(() => 1),
    clearWatch: jest.fn(),
  },
}));

describe('site GPS capture', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('reads the real device GPS coordinates instead of a demo pin', async () => {
    if (Platform.OS === 'android') {
      jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    }
    Geolocation.getCurrentPosition.mockImplementation((success) => success({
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
    }));

    await expect(captureCurrentLocation()).resolves.toEqual({
      status: 'granted',
      latitude: 12.9716,
      longitude: 77.5946,
    });
    expect(Geolocation.getCurrentPosition).toHaveBeenCalled();
  });
});
