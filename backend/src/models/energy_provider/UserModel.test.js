const test = require('node:test');
const assert = require('node:assert/strict');
const UserModel = require('./UserModel');

test('setOnline remains idempotent for an already-online approved partner', async () => {
  const current = {
    id: 1,
    status: 'approved',
    specialization_status: 'approved',
    is_online: 1,
  };
  const handle = {
    run: async () => ({ affectedRows: 0 }),
    get: async () => current,
  };

  assert.equal(await UserModel.setOnline(1, true, handle), current);
});

test('setOnline rejects an already-online account without current approvals', async () => {
  const current = {
    id: 2,
    status: 'approved',
    specialization_status: 'pending',
    is_online: 1,
  };
  const handle = {
    run: async () => ({ affectedRows: 0 }),
    get: async () => current,
  };

  assert.equal(await UserModel.setOnline(2, true, handle), null);
});
