import Config from 'react-native-config';

export const API_URL = __DEV__
  ? (Config.API_URL || 'http://localhost:3000')
  : Config.DEMO_BUILD === 'true'
    ? (Config.API_URL || 'https://gravityapp.onrender.com')
    : 'https://gravityapp.onrender.com';
