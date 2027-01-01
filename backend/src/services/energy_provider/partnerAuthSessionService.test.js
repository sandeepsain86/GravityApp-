const test = require('node:test');
const assert = require('node:assert/strict');
const AuthSessionModel = require('../../models/energy_provider/AuthSessionModel');
const sessionService = require('./partnerAuthSessionService');

test('partner issue, refresh, and logout rotate and revoke refresh sessions', async () => {
  const originals = {
    revokeAll: AuthSessionModel.revokeAll,
    create: AuthSessionModel.create,
    findByHash: AuthSessionModel.findByHash,
    markRevoked: AuthSessionModel.markRevoked,
    markRevokedByHash: AuthSessionModel.markRevokedByHash,
  };
  let created = [];
  let revoked = [];
  let revokedHash = null;
  try {
    AuthSessionModel.revokeAll = async () => {};
    AuthSessionModel.create = async (session) => created.push(session);
    AuthSessionModel.findByHash = async () => created[0]
      ? {
        id: created[0].id,
        user_id: created[0].userId,
        role: created[0].role,
        expires_at: created[0].expiresAt,
        revoked_at: null,
      }
      : null;
    AuthSessionModel.markRevoked = async (id) => revoked.push(id);
    AuthSessionModel.markRevokedByHash = async (hash) => { revokedHash = hash; };
    const issued = await sessionService.issue({
      id: 12,
      mobile: '9000000001',
      role: 'service_partner',
    });
    assert.ok(issued.token && issued.refreshToken);
    assert.equal(created.length, 1);
    const refreshed = await sessionService.refresh(issued.refreshToken);
    assert.ok(refreshed.token && refreshed.refreshToken);
    assert.equal(revoked.length, 1);
    await sessionService.logout(refreshed.refreshToken);
    assert.ok(revokedHash);
  } finally {
    Object.assign(AuthSessionModel, originals);
  }
});
