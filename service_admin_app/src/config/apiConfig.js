import Config from 'react-native-config';

const demoBuild = Config.DEMO_BUILD === 'true';
const LIVE_API_URL = 'https://gravityapp.onrender.com';
// Previous live API: https://gravityapp-oxrz.onrender.com

export const API_URL = __DEV__
  ? (Config.EXPO_PUBLIC_API_URL || 'http://localhost:3000')
  : demoBuild
    ? (Config.EXPO_PUBLIC_API_URL || LIVE_API_URL)
    : LIVE_API_URL;

