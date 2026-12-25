jest.mock('./client', () => ({
  request: jest.fn(),
}));

import { request } from './client';
import { authApi } from './auth.api';

describe('authApi OTP endpoint', () => {
  beforeEach(() => request.mockReset());

  it('sends signup OTP requests to the service auth route without authentication', () => {
    const body = { phone: '+919876543210', purpose: 'signup' };

    authApi.sendOtp(body);

    expect(request).toHaveBeenCalledWith('/api/auth/send-otp', {
      method: 'POST',
      body,
      auth: false,
    });
  });
});
