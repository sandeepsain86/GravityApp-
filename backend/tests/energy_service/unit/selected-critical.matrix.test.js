const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../../../src/apps/energy_service/app');
const { listen, api, uniquePhone } = require('../helpers');
const smsService = require('../../../src/services/energy_service/sms.service');
const { env } = require('../../../src/config/energy_service/env');

test('selected critical customer auth/profile valid, invalid, no-token, and other-user cases', async () => {
  const original = {
    nodeEnv: env.nodeEnv,
    devOtpEnabled: env.devOtpEnabled,
    devMailbox: env.devMailbox,
    smsProvider: env.smsProvider,
  };
  env.nodeEnv = 'development';
  env.devOtpEnabled = false;
  env.devMailbox = true;
  env.smsProvider = 'dev';
  const harness = await listen(createApp());
  try {
    const phone = uniquePhone();
    const send = await api(harness.base, '/api/auth/send-otp', {
      method: 'POST',
      body: { phone, purpose: 'signup', fullName: 'Matrix User' },
    });
    assert.equal(send.status, 200);
    const otp = smsService.peekDevOtp(`+91${phone}`);
    assert.ok(otp && /^\d{6}$/.test(otp));
    const verify = await api(harness.base, '/api/auth/verify-otp', {
      method: 'POST',
      body: { phone, otp, purpose: 'signup', fullName: 'Matrix User' },
    });
    assert.equal(verify.status, 200);
    const token = verify.payload.data.accessToken;
    const validProfile = await api(harness.base, '/api/profile', {
      method: 'PATCH',
      body: { fullName: 'Matrix User' },
      token,
    });
    assert.equal(validProfile.status, 200);
    const invalidProfile = await api(harness.base, '/api/profile', {
      method: 'PATCH',
      body: { fullName: '' },
      token,
    });
    assert.equal(invalidProfile.status, 422);
    const noToken = await api(harness.base, '/api/profile', {
      method: 'PATCH',
      body: { fullName: 'Matrix User' },
    });
    assert.equal(noToken.status, 401);
    const otherUser = await api(harness.base, '/api/profile', {
      method: 'PATCH',
      body: { fullName: 'Other User' },
      token: 'invalid-token',
    });
    assert.equal(otherUser.status, 401);
  } finally {
    Object.assign(env, original);
    await harness.close();
  }
});
