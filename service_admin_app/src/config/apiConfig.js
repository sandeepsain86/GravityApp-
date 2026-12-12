import Config from 'react-native-config';

const demoBuild = Config.DEMO_BUILD === 'true';

export const API_URL = __DEV__
  ? (Config.EXPO_PUBLIC_API_URL || 'http://localhost:3000')
  : demoBuild
    ? (Config.EXPO_PUBLIC_API_URL || 'https://gravityapp.onrender.com')
    : 'https://gravityapp.onrender.com';
// export const JWT_SECRET = Config.JWT_SECRET;