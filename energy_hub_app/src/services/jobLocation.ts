import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';

export interface JobCoordinates {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  headingDegrees?: number;
  speedMps?: number;
}

export type LocationCapture =
  | { status: 'granted'; location: JobCoordinates }
  | { status: 'denied' | 'unavailable'; location: null };

type ForegroundLocationPermission = 'fine' | 'coarse' | null;

async function requestForegroundPermission(): Promise<ForegroundLocationPermission> {
  if (Platform.OS === 'ios') {
    Geolocation.setRNConfiguration({
      skipPermissionRequests: false,
      authorizationLevel: 'whenInUse',
      enableBackgroundLocationUpdates: false,
    });
    return new Promise((resolve) => {
      Geolocation.requestAuthorization(
        () => resolve('fine'),
        () => resolve(null),
      );
    });
  }

  if (Platform.OS !== 'android') return 'fine';

  const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS;
  const [hasFineLocation, hasCoarseLocation] = await Promise.all([
    PermissionsAndroid.check(ACCESS_FINE_LOCATION),
    PermissionsAndroid.check(ACCESS_COARSE_LOCATION),
  ]);
  if (hasFineLocation) return 'fine';
  if (hasCoarseLocation) return 'coarse';

  const result = await PermissionsAndroid.requestMultiple([ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION]);
  if (result[ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED) return 'fine';
  if (result[ACCESS_COARSE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED) return 'coarse';
  return null;
}

function isValidCoordinates(location: JobCoordinates): boolean {
  return Number.isFinite(location.latitude) && location.latitude >= -90 && location.latitude <= 90 &&
    Number.isFinite(location.longitude) && location.longitude >= -180 && location.longitude <= 180;
}

function getCurrentPosition(enableHighAccuracy: boolean, maximumAge: number): Promise<LocationCapture> {
  return new Promise((resolve) => {
    Geolocation.getCurrentPosition(
      ({ coords }) => {
        const location = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyM: coords.accuracy,
          headingDegrees: coords.heading,
          speedMps: coords.speed,
        };
        resolve(isValidCoordinates(location)
          ? { status: 'granted', location }
          : { status: 'unavailable', location: null });
      },
      (error) => resolve({
        status: error.code === 1 ? 'denied' : 'unavailable',
        location: null,
      }),
      { enableHighAccuracy, timeout: 15000, maximumAge },
    );
  });
}

export async function captureJobLocation(): Promise<LocationCapture> {
  const permission = await requestForegroundPermission();
  if (!permission) return { status: 'denied', location: null };

  const location = await getCurrentPosition(permission === 'fine', 120000);
  if (location.status !== 'unavailable' || permission !== 'fine') return location;

  return getCurrentPosition(false, 300000);
}

export async function watchActiveJobLocation(
  onLocation: (location: JobCoordinates) => void,
  onError: (permissionDenied: boolean) => void,
): Promise<{ status: 'watching' | 'denied'; stop: () => void }> {
  const permission = await requestForegroundPermission();
  if (!permission) {
    return { status: 'denied', stop: () => undefined };
  }

  const watchId = Geolocation.watchPosition(
    ({ coords }) => {
      const location = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracyM: coords.accuracy,
        headingDegrees: coords.heading,
        speedMps: coords.speed,
      };
      if (isValidCoordinates(location)) onLocation(location);
    },
    (error) => onError(error.code === 1),
    {
      enableHighAccuracy: permission === 'fine',
      distanceFilter: 10,
      interval: 10000,
      fastestInterval: 5000,
      maximumAge: 5000,
    },
  );

  return {
    status: 'watching',
    stop: () => Geolocation.clearWatch(watchId),
  };
}

export async function watchPartnerAvailabilityLocation(
  onLocation: (location: JobCoordinates) => void,
  onError: (permissionDenied: boolean) => void,
): Promise<{ status: 'watching' | 'denied'; stop: () => void }> {
  const permission = await requestForegroundPermission();
  if (!permission) {
    return { status: 'denied', stop: () => undefined };
  }

  let latestLocation: JobCoordinates | null = null;
  const watchId = Geolocation.watchPosition(
    ({ coords }) => {
      const location = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracyM: coords.accuracy,
        headingDegrees: coords.heading,
        speedMps: coords.speed,
      };
      if (!isValidCoordinates(location)) return;
      latestLocation = location;
      onLocation(location);
    },
    (error) => {
      latestLocation = null;
      onError(error.code === 1);
    },
    {
      enableHighAccuracy: permission === 'fine',
      distanceFilter: 25,
      interval: 30000,
      fastestInterval: 15000,
      maximumAge: 10000,
    },
  );
  const heartbeat = setInterval(() => {
    if (latestLocation) onLocation(latestLocation);
  }, 30000);

  return {
    status: 'watching',
    stop: () => {
      clearInterval(heartbeat);
      Geolocation.clearWatch(watchId);
    },
  };
}
