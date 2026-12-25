describe('demo build configuration', () => {
  const originalDev = global.__DEV__;

  afterEach(() => {
    global.__DEV__ = originalDev;
    jest.resetModules();
    jest.dontMock('react-native-config');
    jest.dontMock('react-native');
  });

  it('uses the configured local API and enables local OTP mode in a demo release', () => {
    global.__DEV__ = false;
    jest.doMock('react-native-config', () => ({
      __esModule: true,
      default: {
        DEMO_BUILD: 'true',
        EXPO_PUBLIC_API_URL: 'http://192.168.1.3:3000',
      },
    }));

    const { API_URL } = require('../config/apiConfig');
    const { DEMO_MODE_ENABLED } = require('../config/demoMode');
    const { config } = require('../config/env');

    expect(API_URL).toBe('http://192.168.1.3:3000');
    expect(config.apiBaseUrl).toBe('http://192.168.1.3:3000');
    expect(DEMO_MODE_ENABLED).toBe(true);
  });

  it('uses the configured live API URL for the demo APK', () => {
    global.__DEV__ = false;
    jest.doMock('react-native-config', () => ({
      __esModule: true,
      default: {
        DEMO_BUILD: 'true',
        EXPO_PUBLIC_API_URL: 'https://gravityapp-oxrz.onrender.com',
      },
    }));

    const { API_URL } = require('../config/apiConfig');

    expect(API_URL).toBe('https://gravityapp-oxrz.onrender.com');
  });

  it('keeps ordinary release builds on the live HTTPS API without demo mode', () => {
    global.__DEV__ = false;
    jest.doMock('react-native-config', () => ({
      __esModule: true,
      default: {
        DEMO_BUILD: 'false',
        EXPO_PUBLIC_API_URL: 'http://192.168.1.3:3000',
      },
    }));

    const { API_URL } = require('../config/apiConfig');
    const { DEMO_MODE_ENABLED } = require('../config/demoMode');

    expect(API_URL).toBe('https://gravityapp-oxrz.onrender.com');
    expect(DEMO_MODE_ENABLED).toBe(false);
  });

  it('uses the ADB reverse API address for Android debug builds', () => {
    global.__DEV__ = true;
    jest.doMock('react-native', () => ({
      Platform: { OS: 'android', constants: {} },
    }));
    jest.doMock('react-native-config', () => ({
      __esModule: true,
      default: {
        EXPO_PUBLIC_API_URL: 'http://192.168.1.5:3000',
        EXPO_PUBLIC_USE_ADB_REVERSE: '1',
      },
    }));

    const { config } = require('../config/env');

    expect(config.apiBaseUrl).toBe('http://127.0.0.1:3000');
  });

  it('keeps an Android debug build on the configured production HTTPS origin', () => {
    global.__DEV__ = true;
    jest.doMock('react-native', () => ({
      Platform: { OS: 'android', constants: { Model: 'Pixel 8' } },
    }));
    jest.doMock('react-native-config', () => ({
      __esModule: true,
      default: {
        EXPO_PUBLIC_API_URL: 'https://gravityapp-oxrz.onrender.com/',
        EXPO_PUBLIC_USE_ADB_REVERSE: '1',
      },
    }));

    const { config } = require('../config/env');

    expect(config.apiBaseUrl).toBe('https://gravityapp-oxrz.onrender.com');
  });
});
