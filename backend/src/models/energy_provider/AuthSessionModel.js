const { db, nowIso } = require('../../db/energy_provider');

const TABLE = 'auth_sessions';

const AuthSessionModel = {
  create: async (session, handle = db) => {
    await handle.run(
      `INSERT INTO \`${TABLE}\` (id,user_id,role,refresh_hash,expires_at,created_at)
       VALUES (?,?,?,?,?,?)`,
      [session.id, session.userId, session.role, session.refreshHash, session.expiresAt, nowIso()],
    );
  },
  markRevokedByHash: async (hash, handle = db) =>
    handle.run(`UPDATE \`${TABLE}\` SET \`revoked_at\` = ? WHERE \`refresh_hash\` = ?`, [nowIso(), hash]),
  findByHash: async (hash, handle = db) =>
    handle.get(`SELECT * FROM \`${TABLE}\` WHERE \`refresh_hash\` = ?`, [hash]),
  markRevoked: async (id, handle = db) =>
    handle.run(`UPDATE \`${TABLE}\` SET \`revoked_at\` = ? WHERE \`id\` = ?`, [nowIso(), id]),
  revokeAll: async (userId, handle = db) =>
    handle.run(`UPDATE \`${TABLE}\` SET \`revoked_at\` = ? WHERE \`user_id\` = ? AND \`revoked_at\` IS NULL`, [nowIso(), userId]),
};

module.exports = AuthSessionModel;
