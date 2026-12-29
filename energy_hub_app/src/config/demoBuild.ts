import Config from 'react-native-config';

export const DEMO_OTP = '123456';

export const isDemoBuild = () => Config.DEMO_BUILD === 'true';
export const DEMO_MODE_ENABLED = __DEV__ || isDemoBuild() || Config.DEVELOPMENT_BUILD === 'true' || (
  typeof global !== 'undefined'
  && (global as typeof globalThis & { __DEMO_BUILD__?: boolean }).__DEMO_BUILD__ === true
);
