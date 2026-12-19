const { test } = require('node:test');
const assert = require('node:assert/strict');
const userModel = require('../../../src/models/energy_service/user.model');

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
