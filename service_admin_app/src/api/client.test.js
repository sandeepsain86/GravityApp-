jest.mock('../config/env', () => ({
  config: { apiBaseUrl: 'https://gravityapp-oxrz.onrender.com/' },
}));
jest.mock('../config/demoMode', () => ({
  DEMO_MODE_ENABLED: false,
}));
jest.mock('../storage/preferences', () => ({
  getDeviceMeta: jest.fn(),
}));
jest.mock('../storage/secureStorage', () => ({
  secureStorage: {
    get: jest.fn(),
    clear: jest.fn(),
    save: jest.fn(),
  },
}));
jest.mock('./mockData', () => ({
  getMockForPath: jest.fn(() => null),
}));

import { request } from './client';

describe('API client diagnostics', () => {
  const originalFetch = global.fetch;
  let info;
  let warn;

  beforeEach(() => {
    global.fetch = jest.fn();
    info = jest.spyOn(console, 'info').mockImplementation(() => {});
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    info.mockRestore();
    warn.mockRestore();
  });

  it('logs only safe request metadata when fetch rejects', async () => {
    const networkError = new TypeError('Network request failed');
    global.fetch.mockRejectedValue(networkError);

    await expect(request('/api/auth/send-otp', {
      method: 'POST',
      body: { phone: '+919876543210', otp: '123456' },
      auth: false,
    })).rejects.toMatchObject({
      code: 'NETWORK',
      status: 0,
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://gravityapp-oxrz.onrender.com/api/auth/send-otp',
      expect.objectContaining({ method: 'POST' }),
    );
    const diagnostics = warn.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(diagnostics).toContain('"networkErrorType":"TypeError"');
    expect(diagnostics).toContain('"status":0');
    expect(diagnostics).not.toContain('123456');
    expect(diagnostics).not.toContain('+919876543210');
  });

  it('logs the HTTP status and server error message for rejected responses', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Enter an email address or phone number.' },
      }),
      headers: { get: () => null },
    });

    await expect(request('/api/auth/send-otp', { method: 'POST', auth: false }))
      .rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });

    const diagnostics = warn.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(diagnostics).toContain('"status":422');
    expect(diagnostics).toContain('Enter an email address or phone number.');
  });
});
