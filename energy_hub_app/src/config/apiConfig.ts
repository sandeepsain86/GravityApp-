import Config from 'react-native-config';

const LIVE_API_URL = 'https://gravityapp.onrender.com';
// Previous live API: https://gravityapp-oxrz.onrender.com

export const API_URL = __DEV__
  ? (Config.API_URL || 'http://localhost:3000')
  : Config.DEMO_BUILD === 'true'
    ? (Config.API_URL || LIVE_API_URL)
    : LIVE_API_URL;
