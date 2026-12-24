const { test } = require('node:test');
const assert = require('node:assert/strict');
const userModel = require('../../../src/models/energy_service/user.model');
const otpModel = require('../../../src/models/energy_service/otp.model');
const emailService = require('../../../src/services/energy_service/email.service');
const authService = require('../../../src/services/energy_service/auth.service');
const { pool } = require('../../../src/config/energy_service/db');

test('clearing email verification writes false instead of null', async () => {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [] };
    },
  };

  await userModel.setEmailVerified('user-id', null, client);

  assert.deepEqual(calls, [{
    sql: 'UPDATE users SET email_verified = $2 WHERE id = $1',
    params: ['user-id', false],
  }]);
});

test('email verification resend sends a six-digit code', async (t) => {
  let sentCode;
  const client = {
    async query() {
      return { rows: [] };
    },
    release() {},
  };
  t.mock.method(pool, 'connect', async () => client);
  t.mock.method(userModel, 'findById', async () => ({
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    email_verified: false,
  }));
  t.mock.method(otpModel, 'invalidateActive', async () => {});
  t.mock.method(otpModel, 'create', async () => {});
  t.mock.method(emailService, 'sendVerification', async ({ token }) => {
    sentCode = token;
  });

  await authService.resendVerification('user-1');

  assert.match(sentCode, /^\d{6}$/);
});
