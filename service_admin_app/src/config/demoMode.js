import Config from 'react-native-config';

const demoBuild = Config.DEMO_BUILD === 'true'
  || (typeof global !== 'undefined' && global.__DEMO_BUILD__ === true);

export const DEMO_MODE_ENABLED = demoBuild;
