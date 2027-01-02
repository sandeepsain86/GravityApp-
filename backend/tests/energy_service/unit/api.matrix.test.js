const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../../../src/apps/energy_service/app');
const { listen, api } = require('../helpers');

test('auth/profile matrix rejects missing token and invalid data', async () => {
  const harness = await listen(createApp());
  try {
    const noToken = await api(harness.base, '/api/auth/me');
    assert.equal(noToken.status, 401);
    assert.equal(noToken.payload.success, false);
    const badOtp = await api(harness.base, '/api/auth/verify-otp', {
      method: 'POST',
      body: { phone: '123', otp: 'bad', purpose: 'login' },
    });
    assert.equal(badOtp.status, 422);
    assert.equal(badOtp.payload.success, false);
    const badProfile = await api(harness.base, '/api/profile', {
      method: 'PATCH',
      body: { fullName: '' },
      token: 'invalid',
    });
    assert.equal(badProfile.status, 401);
    assert.equal(badProfile.payload.success, false);
  } finally {
    await harness.close();
  }
});
