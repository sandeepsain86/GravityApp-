const { db, nowIso } = require('../../db/energy_provider');

const TABLE = 'otp_guards';

const OtpGuardModel = {
  find: async (key, handle = db) => handle.get(
    `SELECT * FROM \`${TABLE}\` WHERE \`key\` = ?`,
    [key],
  ),
  findForUpdate: async (key, handle = db) => handle.get(
    `SELECT * FROM \`${TABLE}\` WHERE \`key\` = ?`,
    [key],
  ),
  upsert: async (key, count, resetAt, blockedUntil, handle = db) => {
    const sql = handle.driver === 'mysql'
      ? `INSERT INTO \`${TABLE}\` (\`key\`,\`count\`,\`reset_at\`,\`blocked_until\`,\`updated_at\`)
         VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE \`count\`=VALUES(\`count\`),\`reset_at\`=VALUES(\`reset_at\`),\`blocked_until\`=VALUES(\`blocked_until\`),\`updated_at\`=VALUES(\`updated_at\`)`
      : `INSERT INTO \`${TABLE}\` (\`key\`,\`count\`,\`reset_at\`,\`blocked_until\`,\`updated_at\`)
         VALUES (?,?,?,?,?) ON CONFLICT(\`key\`) DO UPDATE SET \`count\`=excluded.\`count\`,\`reset_at\`=excluded.\`reset_at\`,\`blocked_until\`=excluded.\`blocked_until\`,\`updated_at\`=excluded.\`updated_at\``;
    await handle.run(sql, [key, count, resetAt, blockedUntil, nowIso()]);
  },
};

module.exports = OtpGuardModel;
