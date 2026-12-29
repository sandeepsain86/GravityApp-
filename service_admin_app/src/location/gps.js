import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';

function loadGeolocation() {
  try {
    const mod = Geolocation && (Geolocation.default || Geolocation);
    if (mod && typeof mod.getCurrentPosition === 'function') return mod;
    if (typeof Geolocation.getCurrentPosition === 'function') return Geolocation;
    return null;
  } catch (_error) {
    return null;
  }
}

function unavailable(message) {
  return {
    status: 'unavailable',
    message: message || 'Location is unavailable right now. Enter the coordinates instead.',
  };
}

async function requestAndroidPermission() {
  try {
    const fine = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'Location for this site',
        message: 'Service Admin uses your location only when you pin a site.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      },
    );
    if (fine === PermissionsAndroid.RESULTS.GRANTED) return true;
    const coarse = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      {
        title: 'Approximate location for this site',
        message: 'Service Admin can use approximate location if exact GPS is unavailable.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      },
    );
    return coarse === PermissionsAndroid.RESULTS.GRANTED;
  } catch (_error) {
    return false;
  }
}

export async function captureCurrentLocation() {
  try {
    if (Platform.OS === 'android') {
      const granted = await requestAndroidPermission();
      if (!granted) {
        return { status: 'denied' };
      }
    } else if (Platform.OS === 'ios') {
      const geoAuth = loadGeolocation();
      if (geoAuth && typeof geoAuth.requestAuthorization === 'function') {
        const allowed = await new Promise((resolve) => {
          try {
            geoAuth.setRNConfiguration?.({
              skipPermissionRequests: false,
              authorizationLevel: 'whenInUse',
              enableBackgroundLocationUpdates: false,
            });
            geoAuth.requestAuthorization(
              () => resolve(true),
              () => resolve(false),
            );
          } catch (_error) {
            resolve(true);
          }
        });
        if (!allowed) return { status: 'denied' };
      }
    }

    const geo = loadGeolocation();
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      return unavailable('GPS module is not available on this device. Enter the coordinates instead.');
    }

    return new Promise((resolve) => {
      let settled = false;
      let timeout;
      const done = (value) => {
        if (settled) return;
        settled = true;
        if (timeout) clearTimeout(timeout);
        resolve(value);
      };
      timeout = setTimeout(() => done(unavailable('GPS timed out. Add a landmark or enter coordinates.')), 40000);
      try {
        const readPosition = (highAccuracy, timeoutMs, maximumAge) => {
          geo.getCurrentPosition(
          (position) => {
            const latitude = position && position.coords ? position.coords.latitude : undefined;
            const longitude = position && position.coords ? position.coords.longitude : undefined;
            if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
              done(unavailable('Could not read GPS coordinates. Enter them manually.'));
              return;
            }
            done({ status: 'granted', latitude, longitude });
          },
          (error) => {
            if (error && error.code === 1) {
              done({ status: 'denied' });
              return;
            }
            if (highAccuracy) {
              readPosition(false, 20000, 60000);
              return;
            }
            done(unavailable());
          },
          { enableHighAccuracy: highAccuracy, timeout: timeoutMs, maximumAge },
          );
        };
        readPosition(true, 15000, 10000);
      } catch (_error) {
        done(unavailable());
      }
    });
  } catch (_error) {
    // Kabhi reject/throw nahi — SiteForm me uncaught redbox na aaye.
    return unavailable();
  }
}
