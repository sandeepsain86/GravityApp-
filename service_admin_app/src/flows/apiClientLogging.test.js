import { request } from '../api/client';

describe('API request logging', () => {
  const originalFetch = global.fetch;
  let log;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, data: { ok: true } }),
    });
    log = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('does not write sensitive request fields to development logs', async () => {
    await request('/api/auth/logout', {
      method: 'POST',
      auth: false,
      body: { refreshToken: 'private-session-token' },
    });

    expect(log.mock.calls.flat().join(' ')).not.toContain('private-session-token');
  });
});
