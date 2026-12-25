import { PermissionsAndroid, Platform } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import type { CameraOptions, ImageLibraryOptions } from 'react-native-image-picker';

type PickerOptions = Pick<ImageLibraryOptions, 'quality' | 'includeBase64'>;
type CameraPickerOptions = Pick<CameraOptions, 'quality' | 'includeBase64'>;

async function ensureCameraPermission(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const permission = PermissionsAndroid.PERMISSIONS.CAMERA;
  const already = await PermissionsAndroid.check(permission);
  if (already) return;
  const result = await PermissionsAndroid.request(
    permission,
    {
      title: 'Camera permission needed',
      message: 'Energy Hub needs camera access to take your profile photo.',
      buttonPositive: 'OK',
    },
  );
  if (result !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Camera permission was denied. Allow camera access to take a profile photo.');
  }
}

export const launchImageLibraryAsync = async (options: PickerOptions = {}) => {
  const result = await launchImageLibrary({
    mediaType: 'photo',
    selectionLimit: 1,
    ...options,
  });

  if (result.errorCode) {
    throw new Error(result.errorMessage || `Image picker failed: ${result.errorCode}.`);
  }

  if (!result.didCancel && !result.assets?.[0]?.uri) {
    throw new Error('The image picker did not return a readable image.');
  }

  const asset = result.assets?.[0];
  return {
    canceled: Boolean(result.didCancel),
    assets: asset?.uri
      ? [{
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.type,
        base64: asset.base64,
      }]
      : [],
  };
};

export const launchCameraAsync = async (options: CameraPickerOptions = {}) => {
  await ensureCameraPermission();

  const result = await launchCamera({
    mediaType: 'photo',
    includeBase64: true,
    quality: 0.7,
    saveToPhotos: false,
    ...options,
  });

  if (result.errorCode === 'camera_unavailable') {
    throw new Error('No camera is available on this device.');
  }
  if (result.errorCode === 'permission') {
    throw new Error('Camera permission was denied. Allow camera access to take a profile photo.');
  }
  if (result.errorCode) {
    throw new Error(result.errorMessage || `Camera failed: ${result.errorCode}.`);
  }

  if (!result.didCancel && !result.assets?.[0]?.uri) {
    throw new Error('The camera did not return a readable photo.');
  }

  const asset = result.assets?.[0];
  return {
    canceled: Boolean(result.didCancel),
    assets: asset?.uri
      ? [{
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.type,
        base64: asset.base64,
      }]
      : [],
  };
};
