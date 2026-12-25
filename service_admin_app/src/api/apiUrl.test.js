import { buildApiUrl, endpointForLog } from './apiUrl';

describe('API URL helpers', () => {
  it('joins a configured origin and endpoint without duplicate slashes', () => {
    expect(buildApiUrl('https://gravityapp-oxrz.onrender.com/', '/api/auth/send-otp'))
      .toBe('https://gravityapp-oxrz.onrender.com/api/auth/send-otp');
  });

  it('omits query parameters from diagnostic endpoint labels', () => {
    expect(endpointForLog('https://gravityapp-oxrz.onrender.com/api/auth/send-otp?otp=private'))
      .toBe('https://gravityapp-oxrz.onrender.com/api/auth/send-otp');
  });
});
